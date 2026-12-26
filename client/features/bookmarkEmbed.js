// Build only known embed URLs, on demand in the optional bookmark module.
// Never fetch page metadata, accept HTML or change the saved address.
function youtubeEmbed(url, path) {
  const params = url.searchParams;
  let id;
  switch (url.hostname) {
    case 'youtu.be':
    case 'www.youtu.be':
      id = path.slice(1);
      break;
    case 'youtube.com':
    case 'www.youtube.com':
    case 'm.youtube.com':
    case 'music.youtube.com':
      if (path === '/playlist' && /^[\w-]+$/.test(params.get('list') || '')) {
        return 'https://www.youtube-nocookie.com/embed/videoseries?list=' + params.get('list');
      }
      id = path === '/watch' ? params.get('v') : path.match(/^\/(?:shorts|live|embed)\/([^/]+)$/)?.[1];
      break;
    case 'youtube-nocookie.com':
    case 'www.youtube-nocookie.com':
      id = path.match(/^\/embed\/([^/]+)$/)?.[1];
      break;
    default:
      return null;
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const embed = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
  const time = params.get('start') || params.get('t') ||
    new URLSearchParams(url.hash.slice(1)).get('t') || '';
  const parts = time.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (parts) {
    const seconds = Number(parts[1] || 0) * 3600 + Number(parts[2] || 0) * 60 + Number(parts[3] || 0);
    if (Number.isSafeInteger(seconds) && seconds > 0) embed.searchParams.set('start', seconds);
  }
  const list = params.get('list');
  if (list && /^[\w-]+$/.test(list)) embed.searchParams.set('list', list);
  return embed.href;
}


function openStreetMap(url) {
  const match = url.hash.match(/^#map=(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)(?:&|$)/);
  if (!match) return null;
  const [zoom, lat, lon] = match.slice(1).map(Number);
  if (zoom > 22 || Math.abs(lat) > 85.05 || Math.abs(lon) > 180) return null;
  // Approximate the visible region of the popup, accounting for Mercator scale.
  const dx = 360 * 450 / (256 * 2 ** zoom);
  const dy = dx * Math.cos(lat * Math.PI / 180) * 2 / 3;
  const bounds = [Math.max(-180, lon - dx), Math.max(-85.05, lat - dy),
    Math.min(180, lon + dx), Math.min(85.05, lat + dy)];
  const embed = new URL('https://www.openstreetmap.org/export/embed.html');
  embed.searchParams.set('bbox', bounds.map(n => n.toFixed(7)).join(','));
  const marker = ['mlat', 'mlon'].map(k => url.searchParams.get(k));
  if (marker.every(v => /^-?\d+(?:\.\d+)?$/.test(v)) &&
      Math.abs(marker[0]) <= 90 && Math.abs(marker[1]) <= 180) {
    embed.searchParams.set('marker', marker.join(','));
  }
  return embed.href;
}

function googleDocument(url, path) {
  const form = path.match(/^\/forms\/d\/(?:e\/)?[\w-]+\/viewform$/);
  if (form) {
    url.searchParams.set('embedded', 'true');
    return url.href;
  }
  if (!/^\/(?:document|presentation|spreadsheets)\/d\/[\w-]+\/(?:edit|view)$/.test(path)) return null;
  url.pathname = path.replace(/\/(edit|view)$/, '/preview');
  return url.href;
}

// Each rule matches a whole path on a specific service. Captures contain
// only identifier characters, never arbitrary query strings or hostnames.
const rules = new Map([
  ['vimeo.com', [/^\/(?:channels\/[\w-]+\/)?(\d+)(?:\/([a-f\d]+))?$/i,
    ([, id, hash], url) => {
      const h = hash || url.searchParams.get('h');
      return 'https://player.vimeo.com/video/' + id + (h && /^[a-f\d]+$/i.test(h) ? '?h=' + h : '');
    }]],
  ['dailymotion.com', [/^\/video\/([a-zA-Z0-9]+)(?:_[\w-]+)?$/, 'https://www.dailymotion.com/embed/video/$1']],
  ['dai.ly', [/^\/([a-zA-Z0-9]+)$/, 'https://www.dailymotion.com/embed/video/$1']],
  ['loom.com', [/^\/share\/([\w-]+)$/, 'https://www.loom.com/embed/$1']],
  ['ted.com', [/^\/talks\/([\w-]+)$/, 'https://embed.ted.com/talks/$1']],
  ['tiktok.com', [/^\/@[\w.-]+\/video\/(\d+)$/, 'https://www.tiktok.com/player/v1/$1']],
  ['archive.org', [/^\/details\/([\w-][\w.-]*)$/, 'https://archive.org/embed/$1']],
  ['codepen.io', [/^\/([\w-]+)\/pen\/([\w-]+)$/, 'https://codepen.io/$1/embed/$2']],
  ['jsfiddle.net', [/^\/(?!.*\/embedded$)((?:[\w-]+\/)?[\w-]+(?:\/\d+)?)$/, 'https://jsfiddle.net/$1/embedded/']],
  ['canva.com', [/^\/design\/([\w-]+\/[\w-]+)\/view$/, 'https://www.canva.com/design/$1/view?embed']],
  ['figma.com', [/^\/(file|design|board|proto)\/([\w-]+)(?:\/[^/]+)?$/,
    ([, kind, key], url) => {
      const embed = new URL('https://embed.figma.com/' + (kind === 'file' ? 'design' : kind) + '/' + key);
      embed.searchParams.set('embed-host', 'wekan');
      const node = url.searchParams.get('node-id');
      if (node) embed.searchParams.set('node-id', node);
      return embed.href;
    }]],
]);

function bookmarkEmbed(address, parent) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      url.port || url.origin === parent?.origin) return null;
  const path = url.pathname.replace(/\/$/, '');
  const host = url.hostname.replace(/^www\./, '');
  const rule = rules.get(host);
  if (rule) {
    const [pattern, target] = rule;
    const match = path.match(pattern);
    if (!match) return null;
    return typeof target === 'function' ? target(match, url) : path.replace(pattern, target);
  }
  // PeerTube is federated. Keep the instance host and require its UUID path.
  const peerTube = path.match(/^\/videos\/watch\/([a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i);
  if (peerTube) return url.origin + '/videos/embed/' + peerTube[1];
  if (host === 'openstreetmap.org' && !path) return openStreetMap(url);
  if (host === 'docs.google.com') return googleDocument(url, path);
  if (host === 'drive.google.com' && /^\/file\/d\/[\w-]+\/view$/.test(path)) {
    url.pathname = path.replace(/\/view$/, '/preview');
    return url.href;
  }
  if (host === 'google.com' && path === '/maps') {
    const q = url.searchParams.get('q') || url.searchParams.get('query');
    if (q) return 'https://www.google.com/maps?output=embed&q=' + encodeURIComponent(q);
  }
  if (parent?.hostname && (host === 'twitch.tv' || host === 'clips.twitch.tv')) {
    const suffix = '&parent=' + encodeURIComponent(parent.hostname) + '&autoplay=false';
    const video = path.match(/^\/videos\/(\d+)$/);
    if (video && host === 'twitch.tv') return 'https://player.twitch.tv/?video=v' + video[1] + suffix;
    const clip = host === 'clips.twitch.tv' ? path.match(/^\/([\w-]+)$/) : path.match(/^\/\w+\/clip\/([\w-]+)$/);
    if (clip && clip[1] !== 'embed') return 'https://clips.twitch.tv/embed?clip=' + clip[1] + suffix;
  }
  return youtubeEmbed(url, path);
}

module.exports = { bookmarkEmbed };
