'use strict';

// These are fallback labels. Release filenames and product names are shown
// verbatim in every locale so they can be copied into a support request.
const PACKAGINGS = ['bundle.zip', 'Snap', 'Docker', 'Sandstorm'];
const CONTAINER_MARKERS = ['/.dockerenv', '/run/.containerenv'];

// A repack (Bun AOT, AppImage, etc.) identifies its outer asset. Ordinary
// standalone ZIPs already have the version and target in the update manifest.
function releaseAsset(read) {
  try {
    const name = read('wekan-asset.txt').trim();
    if (/^WeKan-\d+(?:\.\d+){1,2}-[a-z0-9_-]+\.(zip|dmg|AppImage|flatpak)$/i.test(name)) return name;
  } catch { /* Older bundles have no asset file. */ }
  try {
    const { version, target } = JSON.parse(read('launcher-release.json'));
    if (/^\d+(?:\.\d+){1,2}$/.test(version) && typeof target === 'string' && /^[a-z0-9-]+$/.test(target)) {
      return `wekan-${version}-${target}.zip`;
    }
  } catch { /* A missing or unreadable manifest should not break the pane. */ }
  return 'bundle.zip';
}

function detectPackaging({ env = {}, isSandstorm = false, fileExists = () => false,
  readBundleFile, version = '' } = {}) {
  const value = key => typeof env[key] === 'string' ? env[key].trim() : '';
  const exists = file => {
    try { return fileExists(file); } catch { return false; }
  };
  const explicit = value('WEKAN_PACKAGING');
  if (explicit && explicit !== 'Docker') return explicit;

  // package.json pads two-part release numbers with a trailing zero.
  const release = version.replace(/^(\d+\.\d+)\.0$/, '$1');
  if (isSandstorm) {
    const suffix = value('DDP_TRANSPORT') === 'bun' ? '-aot' : '';
    return release ? `wekan-${release}-sandstorm${suffix}.spk` : 'Sandstorm';
  }
  if (value('SNAP') || value('SNAP_NAME')) return 'Snap';
  if (release && value('WEKAN_VFS_ARCHIVE') && value('WEKAN_VFS_ROOT')) return `WeKan-${release}-win64.exe`;

  // Never send environment values, paths or credentials to the browser.
  // Orchestrators may run the image without either Docker marker.
  const platforms = [];
  if (value('KUBERNETES_SERVICE_HOST') || exists('/var/run/secrets/kubernetes.io/serviceaccount/namespace')) {
    platforms.push('Kubernetes');
    if (value('OPENSHIFT_BUILD_NAME') || value('OPENSHIFT_DEPLOYMENT_NAME')) platforms.push('OpenShift');
  }
  if (value('ECS_CONTAINER_METADATA_URI_V4') || value('ECS_CONTAINER_METADATA_URI')) platforms.push('Amazon ECS');
  if (value('NOMAD_ALLOC_ID') && value('NOMAD_JOB_NAME')) platforms.push('Nomad');
  if (value('container') === 'podman') platforms.push('Podman');
  if (explicit || value('WEKAN_DOCKER') === '1' || platforms.length || CONTAINER_MARKERS.some(exists)) {
    if (value('WEKAN_UNIVENTION') === '1' || exists('/etc/univention/base.conf')) platforms.unshift('Univention UCS');
    return platforms.length ? `Docker (${platforms.join(', ')})` : 'Docker';
  }
  return readBundleFile ? releaseAsset(readBundleFile) : 'bundle.zip';
}

module.exports = { PACKAGINGS, CONTAINER_MARKERS, detectPackaging };
