import contextlib
import importlib.util
import io
import json
import pathlib
import sqlite3
import tempfile
import unittest
from unittest.mock import patch, MagicMock

spec = importlib.util.spec_from_file_location('collector', pathlib.Path(__file__).resolve().parents[1] / 'scripts/log-collector.py')
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)


class CollectorLogTests(unittest.TestCase):
    def run_reader(self, kind, raw):
        with tempfile.TemporaryDirectory() as root:
            spool = root + '/queue.sqlite3'
            process = MagicMock()
            process.stdout = io.StringIO(raw)
            process.poll.return_value = 0
            process.returncode = 0
            with patch('sys.argv', ['collector', '--url', 'http://localhost:3000', '--spool', spool, *kind]), \
                 patch.dict(collector.os.environ, {'LOG_ANALYZER_TOKEN': 'la_' + 'a' * 64}), \
                 patch.object(collector.os, 'umask'), patch.object(collector.threading, 'Thread'), \
                 patch.object(collector.subprocess, 'Popen', return_value=process) as popen, \
                 patch.object(collector.time, 'sleep', side_effect=KeyboardInterrupt), \
                 contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(KeyboardInterrupt):
                    collector.main()
                command = popen.call_args.args[0]
            with sqlite3.connect(spool) as db:
                lines = [row[0] for row in db.execute('SELECT line FROM queue')]
                cursor = db.execute("SELECT value FROM state WHERE key = 'cursor'").fetchone()[0]
            return command, lines, cursor

    def test_docker_reads_error_and_context_and_redacts(self):
        command, lines, cursor = self.run_reader(['--container', 'test-container'],
            '2026-01-01T00:00:00Z request started\n2026-01-01T00:00:01Z ERROR token=private-value user@example.com\n')
        self.assertEqual(command[:4], ['docker', 'logs', '--follow', '--timestamps'])
        self.assertEqual(command[-1], 'test-container')
        self.assertEqual(len(lines), 2)
        self.assertNotIn('private-value', '\n'.join(lines))
        self.assertNotIn('user@example.com', '\n'.join(lines))
        self.assertEqual(cursor, '2026-01-01T00:00:01Z')

    def test_journal_priority_and_cursor(self):
        raw = json.dumps({'MESSAGE': 'service stopped unexpectedly', 'PRIORITY': '3', '__CURSOR': 'cursor-1'}) + '\n'
        command, lines, cursor = self.run_reader(['--journal'], raw)
        self.assertEqual(command[:4], ['journalctl', '--follow', '--output=json', '--no-pager'])
        self.assertEqual(lines, ['service stopped unexpectedly'])
        self.assertEqual(cursor, 'cursor-1')

    def test_redirection_is_rejected(self):
        self.assertIsNone(collector.RejectRedirects().redirect_request(None, None, 302, '', {}, 'https://example.com'))

    def test_redaction_handles_headers_structured_secrets_and_ipv6(self):
        samples = [
            ('{"password":"test-only secret with spaces"}', 'test-only secret with spaces'),
            ('Cookie: sid=test-only-session', 'test-only-session'),
            ('Authorization: Bearer test-only-token', 'test-only-token'),
            ('ERROR postgresql://test:test-only-password@db.example.invalid/logs', 'test-only-password'),
            ('ERROR 2001:db8::1', '2001:db8::1'),
        ]
        for value, secret in samples:
            safe = collector.redact(value)
            self.assertNotIn(secret, safe)
            self.assertEqual(collector.redact(safe), safe)
        self.assertEqual(collector.redact('2026-12-07T12:34:56Z ERROR refused'), '2026-12-07T12:34:56Z ERROR refused')

    def test_remote_plain_http_is_rejected(self):
        with patch('sys.argv', ['collector', '--url', 'http://logs.example.com', '--journal']), \
             patch.dict(collector.os.environ, {'LOG_ANALYZER_TOKEN': 'la_' + 'a' * 64}), \
             contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as result:
                collector.main()
            self.assertEqual(result.exception.code, 2)
