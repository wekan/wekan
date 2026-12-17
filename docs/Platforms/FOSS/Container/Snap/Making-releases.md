## Compare a recovered Snap with its release ZIP

Use Python 3.9 or later and `unsquashfs` from squashfs-tools with support
for the Snap's compression format. From the repository root, supply the
source ZIP and one or both packages for the same version and architecture.

```sh
python3 releases/verify-snap-bundle.py \
  .tools/recovery/v13.67-ports/wekan-13.67-armhf.zip \
  .tools/recovery/v13.67-snaps/wekan_13.67_armhf.snap \
  .tools/recovery/v13.67-snaps/wekan-ondra_13.67_armhf.snap
```

The check reads the packages without installing them. It checks the
declared version, architecture, strict confinement and desktop launchers,
then compares the files copied from the ZIP according to the Snap layout.
For a ppc64el Snap, use the ppc64le ZIP.

Verify checksums independently. The comparison allows additional Snap
files and does not test startup. Install each candidate under strict
confinement on its target platform and check health, sign-in and restart
before publication.

## Triggering git import process manually

https://code.launchpad.net/~wekan-team/wekan/+git/wekan

## When ready, uploaded to store. Check and release.

Once you snap is uploaded you should see it here:

https://dashboard.snapcraft.io/dev/snaps/7867