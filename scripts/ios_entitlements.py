#!/usr/bin/env python3
"""Export the main target's configured entitlements for unsigned IPA signing tools."""
import argparse
import json
import os
import pathlib
import plistlib
import sys
import zipfile

IPA_PATH = 'Payload/NodeDock.app/SayoSign-entitlements.plist'


def load_entitlements(settings_path):
    with open(settings_path, encoding='utf-8') as handle:
        settings = json.load(handle)
    matches = [entry for entry in settings if entry.get('target') == 'NodeDock']
    if len(matches) != 1:
        raise ValueError('Expected exactly one NodeDock target in Xcode build settings')
    build = matches[0]['buildSettings']
    entitlements_path = build.get('CODE_SIGN_ENTITLEMENTS')
    root = build.get('SRCROOT')
    if not entitlements_path or '$(' in entitlements_path or '${' in entitlements_path:
        raise ValueError('NodeDock CODE_SIGN_ENTITLEMENTS is missing or unresolved')
    if not os.path.isabs(entitlements_path):
        if not root:
            raise ValueError('NodeDock SRCROOT is missing')
        entitlements_path = os.path.join(root, entitlements_path)
    with open(entitlements_path, 'rb') as handle:
        value = plistlib.load(handle)
    if not isinstance(value, dict):
        raise ValueError('NodeDock entitlements must be a plist dictionary')
    return value


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['export', 'verify'])
    parser.add_argument('settings', help='xcodebuild -showBuildSettings -json output')
    parser.add_argument('destination', help='output plist for export, or IPA for verify')
    parser.add_argument('--app-config', help='Expo app.json, used to verify associated domains')
    args = parser.parse_args()
    expected = load_entitlements(args.settings)
    if args.app_config:
        with open(args.app_config, encoding='utf-8') as handle:
            app_config = json.load(handle)
        domains = app_config['expo']['ios'].get('associatedDomains', [])
        actual_domains = expected.get('com.apple.developer.associated-domains', [])
        if not isinstance(domains, list) or not isinstance(actual_domains, list):
            raise ValueError('Associated domains must be arrays')
        if not all(domain in actual_domains for domain in domains):
            raise ValueError('Configured associated domains are missing from main entitlements')
    if args.action == 'export':
        output = pathlib.Path(args.destination)
        output.parent.mkdir(parents=True, exist_ok=True)
        with output.open('wb') as handle:
            plistlib.dump(expected, handle, fmt=plistlib.FMT_XML, sort_keys=False)
        print(f'Exported main target entitlements to {output}')
    else:
        with zipfile.ZipFile(args.destination) as archive:
            entries = [item for item in archive.infolist() if item.filename == IPA_PATH]
            if len(entries) != 1:
                raise ValueError(f'Expected exactly one {IPA_PATH} in IPA')
            actual = plistlib.loads(archive.read(entries[0]))
        if actual != expected:
            raise ValueError('IPA entitlements do not match the configured main target')
        print(f'Verified {IPA_PATH} in {args.destination}')


if __name__ == '__main__':
    try:
        main()
    except (KeyError, OSError, ValueError, plistlib.InvalidFileException, zipfile.BadZipFile) as exc:
        print(f'Entitlements error: {exc}', file=sys.stderr)
        sys.exit(1)
