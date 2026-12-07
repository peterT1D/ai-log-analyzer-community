#!/usr/bin/env python3
"""Forward selected Docker or systemd journal logs to Log Analyzer."""
import argparse
import collections
import datetime
import getpass
import grp
import json
import ipaddress
import os
import pwd
import re
import signal
import shutil
import ssl
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from urllib.parse import urlsplit

PATTERN = re.compile(r'\b(error|fatal|panic|critical|exception|traceback|segfault|failed|failure|timeout|refused)\b|\b5\d\d\b', re.I)
SECRET = re.compile(r'(?i)(password|passwd|api[_-]?key|secret|token|authorization)["\']?\s*[:=]\s*["\']?(?:bearer\s+)?[^\s,;"\']+')
EMAIL = re.compile(r'\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b', re.I)
IP = re.compile(r'\b(?:\d{1,3}\.){3}\d{1,3}\b')
LONG_NUMBER = re.compile(r'\b\d{10,}\b')
JWT = re.compile(r'\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\b')
SSN = re.compile(r'\b\d{3}-\d{2}-\d{4}\b')
SERVICE_NAME = 'log-analyzer-collector.service'
SERVICE_FILE = '/etc/systemd/system/' + SERVICE_NAME
CONFIG_DIR = '/etc/log-analyzer-collector'
INSTALL_DIR = '/usr/local/lib/log-analyzer-collector'
DATA_DIR = '/var/lib/log-analyzer-collector'


def redact(line):
    # Match the server's default policy. The server independently rechecks it.
    line = re.sub(r'-----BEGIN (?:[A-Z ]*PRIVATE KEY)-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)', '[PRIVATE KEY]', line)
    line = re.sub(r"\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|amqps?)://[^\s\"'<>]+", '[DATABASE URL]', line, flags=re.I)
    line = re.sub(r'\b(?:authorization|proxy-authorization|cookie|set-cookie)\s*:\s*[^\r\n]+', '[CREDENTIAL HEADER]', line, flags=re.I)
    line = re.sub(r"([\"']?(?:password|passwd|pwd|aws_secret_access_key|aws_access_key_id|private_key|webhook_url|webhook_secret|smtp_password|connection_string|api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|secret|client[_-]?secret|authorization|cookie|session(?:[_-]?id)?|token)[\"']?\s*[:=]\s*)(?!\[REDACTED\])(?:\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'|[^\s,;&}\]]+)", r'\1[REDACTED]', line, flags=re.I)
    line = JWT.sub('[JWT]', line)
    line = re.sub(r'\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|la_[a-f0-9]{64})\b', '[API KEY]', line)
    line = EMAIL.sub('[EMAIL]', line)
    line = SSN.sub('[PERSONAL ID]', line)
    line = re.sub(r'\b\d{10,16}\b', '[PERSONAL NUMBER]', line)
    def network(match):
        value = match.group(0)
        try:
            address = ipaddress.ip_address(value)
            return '[IPV6]' if address.version == 6 else '[IP]'
        except ValueError:
            return value
    line = IP.sub(network, line)
    line = re.sub(r'[a-f0-9]*:[a-f0-9:.]*:[a-f0-9:.]+', network, line, flags=re.I)
    return line[:3500]


def connect(path):
    db = sqlite3.connect(path, timeout=30)
    db.execute('PRAGMA journal_mode=WAL')
    db.execute('CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, line TEXT NOT NULL, batch TEXT)')
    db.execute('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
    db.commit()
    return db


class RejectRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def systemd_quote(value):
    if '\n' in value or '\r' in value or '\x00' in value:
        raise ValueError('Service arguments cannot contain newlines or null bytes')
    return '"' + value.replace('\\', '\\\\').replace('"', '\\"').replace('%', '%%') + '"'


def install_service(args, token):
    if os.geteuid() != 0:
        raise ValueError('Run the installer with sudo')
    if not shutil.which('systemctl') or not os.path.isdir('/run/systemd/system'):
        raise ValueError('This installer requires a Linux host running systemd')
    if args.spool != 'log-analyzer-spool.sqlite3':
        raise ValueError('The service installer manages its own spool path; omit --spool')
    if os.path.lexists(SERVICE_FILE) or os.path.lexists(CONFIG_DIR) or os.path.lexists(INSTALL_DIR) or os.path.lexists(DATA_DIR):
        raise ValueError('A collector service or its files already exist; inspect them before changing the installation')
    service_user = os.environ.get('SUDO_USER')
    if not service_user or service_user == 'root':
        raise ValueError('Run the install command with sudo from a non-root account')
    account = pwd.getpwnam(service_user)
    if args.journal:
        try:
            grp.getgrnam('systemd-journal')
        except KeyError:
            raise ValueError('The systemd-journal group is missing') from None
    if args.container and not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}', args.container):
        raise ValueError('Invalid Docker container name or ID')

    # Keep the executable and configuration owned by root; the service user may
    # write only its queue. Existing installations are never overwritten.
    os.mkdir(CONFIG_DIR, 0o700)
    os.mkdir(INSTALL_DIR, 0o755)
    os.chmod(INSTALL_DIR, 0o755)
    os.mkdir(DATA_DIR, 0o700)
    os.chown(DATA_DIR, account.pw_uid, account.pw_gid)
    script = os.path.join(INSTALL_DIR, 'log-collector.py')
    shutil.copyfile(os.path.realpath(__file__), script)
    os.chmod(script, 0o644)
    config_file = os.path.join(CONFIG_DIR, 'collector.env')
    with os.fdopen(os.open(config_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as config:
        config.write('LOG_ANALYZER_TOKEN=' + token + '\n')
    command = ['/usr/bin/python3', script, '--url', args.url, '--spool', os.path.join(DATA_DIR, 'spool.sqlite3')]
    command += ['--journal'] if args.journal else ['--container', args.container]
    if args.ca_file:
        ca_file = os.path.join(INSTALL_DIR, 'ca.pem')
        shutil.copyfile(args.ca_file, ca_file)
        os.chmod(ca_file, 0o644)
        command += ['--ca-file', ca_file]
    journal_group = 'SupplementaryGroups=systemd-journal\n' if args.journal else ''
    unit = (f'[Unit]\nDescription=Log Analyzer collector\nWants=network-online.target\nAfter=network-online.target\n\n'
            f'[Service]\nType=simple\nUser={account.pw_uid}\n{journal_group}'
            f'WorkingDirectory={DATA_DIR}\nEnvironmentFile={config_file}\n'
            f'ExecStart={" ".join(systemd_quote(part) for part in command)}\nRestart=always\nRestartSec=10\n\n'
            '[Install]\nWantedBy=multi-user.target\n')
    with open(SERVICE_FILE, 'x') as service:
        service.write(unit)
    subprocess.run(['systemctl', 'daemon-reload'], check=True)
    subprocess.run(['systemctl', 'enable', '--now', SERVICE_NAME], check=True)
    subprocess.run(['systemctl', 'is-active', '--quiet', SERVICE_NAME], check=True)
    print('Collector service started and enabled at boot. It may take a few seconds to connect.')
    print('Check logs: sudo journalctl -u log-analyzer-collector -f')


def sender(path, endpoint, token, tls_context):
    db = connect(path)
    opener = urllib.request.build_opener(RejectRedirects(), urllib.request.HTTPSHandler(context=tls_context))
    while True:
        try:
            db.execute('BEGIN IMMEDIATE')
            batch = db.execute('SELECT batch FROM queue WHERE batch IS NOT NULL ORDER BY id LIMIT 1').fetchone()
            if batch:
                batch_id = batch[0]
            else:
                batch_id = str(uuid.uuid4())
                db.execute('UPDATE queue SET batch = ? WHERE id IN (SELECT id FROM queue WHERE batch IS NULL ORDER BY id LIMIT 2)', (batch_id,))
            rows = db.execute('SELECT id, line FROM queue WHERE batch = ? ORDER BY id', (batch_id,)).fetchall()
            db.commit()
            if not rows:
                time.sleep(3)
                continue
            data = json.dumps({'batchId': batch_id, 'lines': [row[1] for row in rows]}).encode()
            req = urllib.request.Request(endpoint, data=data, headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'}, method='POST')
            with opener.open(req, timeout=20) as response:
                if response.status != 202:
                    raise RuntimeError('Unexpected response: ' + str(response.status))
            db.execute('DELETE FROM queue WHERE batch = ?', (batch_id,))
            db.commit()
            print(f'Delivered {len(rows)} log line(s) to Log Analyzer', flush=True)
        except Exception:
            db.rollback()
            # Keep rejected batches, including 401 and 400, for operator action.
            print('Delivery failed; retaining batch. Check connectivity, credentials and server status.', file=sys.stderr, flush=True)
            time.sleep(15)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', required=True, help='Log Analyzer base URL')
    kind = parser.add_mutually_exclusive_group(required=True)
    kind.add_argument('--container', help='Docker container name or ID')
    kind.add_argument('--journal', action='store_true', help='Read the systemd journal')
    parser.add_argument('--spool', default='log-analyzer-spool.sqlite3', help='Private persistent SQLite spool path')
    parser.add_argument('--ca-file', help='CA certificate bundle for a private HTTPS server')
    parser.add_argument('--install-service', action='store_true', help='Install and start the collector as a systemd service (run with sudo)')
    args = parser.parse_args()
    token = os.environ.get('LOG_ANALYZER_TOKEN', '')
    if args.install_service:
        token = getpass.getpass('Source key: ')
    if not re.fullmatch(r'la_[a-f0-9]{64}', token):
        parser.error('Invalid source key' if args.install_service else 'Set LOG_ANALYZER_TOKEN to the source key')
    try:
        url = urlsplit(args.url)
        hostname, port = url.hostname, url.port
    except ValueError:
        parser.error('Invalid server URL')
    if not hostname or url.username is not None or url.password is not None or url.query or url.fragment or port == 0:
        parser.error('Enter a server URL without credentials, a query, or a fragment')
    if url.scheme != 'https' and not (url.scheme == 'http' and hostname in ('localhost', '127.0.0.1', '::1')):
        parser.error('An HTTPS URL is required (HTTP is allowed only for localhost testing)')
    try:
        tls_context = ssl.create_default_context(cafile=args.ca_file)
        tls_context.minimum_version = ssl.TLSVersion.TLSv1_2
    except (OSError, ssl.SSLError) as exc:
        parser.error(f'Unable to load CA certificates: {exc}')
    os.umask(0o077)
    if args.install_service:
        try:
            install_service(args, token)
        except subprocess.CalledProcessError as exc:
            parser.exit(1, f'Installation failed: {exc}. Check sudo systemctl status log-analyzer-collector; installation files were retained.\n')
        except (ValueError, KeyError, OSError) as exc:
            parser.exit(1, f'Installation failed: {exc}\n')
        return
    db = connect(args.spool)
    threading.Thread(target=sender, args=(args.spool, args.url.rstrip('/') + '/api/monitor/ingest', token, tls_context), daemon=True).start()
    context = collections.deque(maxlen=2)
    while True:
        row = db.execute("SELECT value FROM state WHERE key = 'cursor'").fetchone()
        cursor = row[0] if row else None
        if args.container:
            since = cursor or datetime.datetime.now(datetime.timezone.utc).isoformat()
            command = ['docker', 'logs', '--follow', '--timestamps', '--since', since, args.container]
        else:
            command = ['journalctl', '--follow', '--output=json', '--no-pager']
            command += ['--after-cursor', cursor] if cursor else ['--lines=0']
        print('Starting log reader', flush=True)
        try:
            # Docker includes application logs on stderr. Journal diagnostics must
            # remain visible instead of being mistaken for JSON log entries.
            stderr = None if args.journal else subprocess.STDOUT
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=stderr, text=True, errors='replace', bufsize=1)
            try:
                for raw in process.stdout:
                    if args.journal:
                        try:
                            entry = json.loads(raw)
                            cursor = entry['__CURSOR']
                            message = entry.get('MESSAGE', '')
                            if not isinstance(message, str): message = '[binary journal message]'
                        except (ValueError, KeyError):
                            continue
                    else:
                        cursor, separator, message = raw.rstrip('\n').partition(' ')
                        if not separator or not re.match(r'^\d{4}-\d\d-\d\dT', cursor):
                            print('Docker log reader diagnostic received; check the container locally.', file=sys.stderr, flush=True)
                            continue
                    safe = redact(message.replace('\n', ' '))
                    # Bound disk usage by pausing the reader; Docker/journal retention controls recovery.
                    while db.execute('SELECT COUNT(*) FROM queue').fetchone()[0] >= 10000:
                        time.sleep(5)
                    if PATTERN.search(message) or (args.journal and str(entry.get('PRIORITY', '7')) in ('0', '1', '2', '3')):
                        db.executemany('INSERT INTO queue (line) VALUES (?)', [(line,) for line in list(context) + [safe]])
                        context.clear()
                    else:
                        context.append(safe)
                    db.execute("INSERT INTO state (key, value) VALUES ('cursor', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (cursor,))
                    db.commit()
                process.wait()
                print(f'Log reader exited (code {process.returncode}); retrying', file=sys.stderr, flush=True)
            finally:
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()
                process.stdout.close()
        except (OSError, sqlite3.Error) as exc:
            print('Log reader failed:', str(exc), file=sys.stderr, flush=True)
            time.sleep(5)
        time.sleep(5)


if __name__ == '__main__':
    def stop_collector(_signum, _frame):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop_collector)
    try:
        main()
    except KeyboardInterrupt:
        print('\nCollector stopped. Unsent logs remain in the local queue.', flush=True)
