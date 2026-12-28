## Sign locally on macOS

Choose **Releases → Release → Sign macOS DMG, bundle ZIP or binary locally**
or run `./build.sh sign-mac FILE [NOTARY_PROFILE]` from the checkout.
Use a trusted `WeKan-VERSION-mac-arm64.dmg` or `WeKan-VERSION-mac-amd64.dmg`,
a ZIP containing the bundle directory, or a Mach-O executable. Disk images
are rebuilt from WeKan.app and the Finder layout. Other custom files are
omitted. A new copy and SHA-256 checksum go in `.tools/mac-signed/`.

The login keychain must contain one matching Developer ID Application
identity. Set `APPLE_TEAM_ID` to select a team. Leave the profile blank
to sign only. To notarize, first save credentials interactively with
`xcrun notarytool store-credentials WEKAN-NOTARY`, then pass
`WEKAN-NOTARY` as the second argument. This submits to Apple and waits
for acceptance. Only DMGs support stapling. No GitHub job or upload runs.
