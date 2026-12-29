import json
import pathlib
import plistlib
import subprocess
import sys
import tempfile
import unittest
import zipfile

SCRIPT = pathlib.Path(__file__).with_name('ios_entitlements.py')
IPA_PATH = 'Payload/NodeDock.app/SayoSign-entitlements.plist'


class IosEntitlementsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name)
        self.values = {
            'com.apple.developer.associated-domains': ['applinks:go.yforward7.top'],
            'com.apple.security.application-groups': ['group.example'],
            'aps-environment': 'development',
        }
        (self.root / 'NodeDock').mkdir()
        with (self.root / 'NodeDock/main.entitlements').open('wb') as handle:
            plistlib.dump(self.values, handle, fmt=plistlib.FMT_BINARY)
        self.settings = self.root / 'settings.json'
        self.settings.write_text(json.dumps([
            {'target': 'Widget', 'buildSettings': {'CODE_SIGN_ENTITLEMENTS': 'widget.plist'}},
            {'target': 'NodeDock', 'buildSettings': {
                'SRCROOT': str(self.root),
                'CODE_SIGN_ENTITLEMENTS': 'NodeDock/main.entitlements',
            }},
        ]), encoding='utf-8')
        self.config = self.root / 'app.json'
        self.config.write_text(json.dumps({'expo': {'ios': {'associatedDomains': [
            'applinks:go.yforward7.top',
        ]}}}), encoding='utf-8')
        self.output = self.root / 'SayoSign-entitlements.plist'
        self.ipa = self.root / 'app.ipa'

    def run_script(self, action, destination, expected=0):
        result = subprocess.run([
            sys.executable, str(SCRIPT), action, str(self.settings), str(destination),
            '--app-config', str(self.config),
        ], capture_output=True, text=True, check=False)
        self.assertEqual(result.returncode, expected, result.stderr)
        return result

    def test_exports_xml_from_main_target_and_verifies_ipa(self):
        self.run_script('export', self.output)
        self.assertTrue(self.output.read_bytes().startswith(b'<?xml'))
        self.assertEqual(plistlib.loads(self.output.read_bytes()), self.values)
        with zipfile.ZipFile(self.ipa, 'w') as archive:
            archive.write(self.output, IPA_PATH)
        self.run_script('verify', self.ipa)

    def test_fails_when_packaged_plist_is_missing_or_wrong(self):
        with zipfile.ZipFile(self.ipa, 'w') as archive:
            archive.writestr('Payload/NodeDock.app/Info.plist', b'')
        self.run_script('verify', self.ipa, 1)
        with zipfile.ZipFile(self.ipa, 'w') as archive:
            archive.writestr(IPA_PATH, plistlib.dumps({'other': True}))
        self.run_script('verify', self.ipa, 1)

    def test_fails_if_xcode_entitlements_do_not_match_configured_domains(self):
        self.config.write_text(json.dumps({'expo': {'ios': {'associatedDomains': [
            'applinks:other.example',
        ]}}}), encoding='utf-8')
        self.run_script('export', self.output, 1)

    def test_fails_for_unresolved_or_ambiguous_target_settings(self):
        self.settings.write_text(json.dumps([{'target': 'NodeDock', 'buildSettings': {
            'SRCROOT': str(self.root), 'CODE_SIGN_ENTITLEMENTS': '$(SOME_PATH)',
        }}]), encoding='utf-8')
        self.run_script('export', self.output, 1)
        self.settings.write_text(json.dumps([{'target': 'NodeDock'}, {'target': 'NodeDock'}]), encoding='utf-8')
        self.run_script('export', self.output, 1)


if __name__ == '__main__':
    unittest.main()
