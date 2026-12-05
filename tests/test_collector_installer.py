import importlib.util
import os
import pathlib
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('collector', pathlib.Path(__file__).resolve().parents[1] / 'scripts/log-collector.py')
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)


class CollectorInstallerTests(unittest.TestCase):
    def test_install_and_existing_service_protection(self):
        with tempfile.TemporaryDirectory() as root:
            paths = {'CONFIG_DIR': root + '/config', 'INSTALL_DIR': root + '/install',
                     'DATA_DIR': root + '/data', 'SERVICE_FILE': root + '/collector.service'}
            args = SimpleNamespace(journal=True, container=None, url='https://example.com', ca_file=None,
                                   spool='log-analyzer-spool.sqlite3')
            account = SimpleNamespace(pw_uid=os.getuid(), pw_gid=os.getgid())
            calls = []
            original_isdir = os.path.isdir
            with patch.multiple(collector, **paths), patch.dict(os.environ, {'SUDO_USER': 'testuser'}), \
                 patch.object(collector.os, 'geteuid', return_value=0), \
                 patch.object(collector.os.path, 'isdir', side_effect=lambda p: True if p == '/run/systemd/system' else original_isdir(p)), \
                 patch.object(collector.shutil, 'which', return_value='/usr/bin/systemctl'), \
                 patch.object(collector.pwd, 'getpwnam', return_value=account), \
                 patch.object(collector.grp, 'getgrnam', return_value=object()), \
                 patch.object(collector.subprocess, 'run', side_effect=lambda command, check: calls.append(command)):
                collector.install_service(args, 'la_' + 'a' * 64)
                unit = pathlib.Path(collector.SERVICE_FILE).read_text()
                self.assertIn('SupplementaryGroups=systemd-journal', unit)
                self.assertIn('--journal', unit)
                self.assertNotIn('la_' + 'a' * 64, unit)
                self.assertEqual(os.stat(collector.CONFIG_DIR + '/collector.env').st_mode & 0o777, 0o600)
                self.assertEqual(os.stat(collector.INSTALL_DIR).st_mode & 0o777, 0o755)
                self.assertEqual(calls[-1], ['systemctl', 'is-active', '--quiet', collector.SERVICE_NAME])
                with self.assertRaisesRegex(ValueError, 'already exist'):
                    collector.install_service(args, 'la_' + 'a' * 64)

    def test_systemd_escaping(self):
        self.assertEqual(collector.systemd_quote('a%"b'), '"a%%\\"b"')
        with self.assertRaises(ValueError):
            collector.systemd_quote('bad\nvalue')


if __name__ == '__main__':
    unittest.main()
