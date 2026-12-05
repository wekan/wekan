const MAX_BYTES = 2 * 1024 * 1024;
const MAX_POINTS = 50_000;
const TURN = 2 * Math.PI;

export function dxfThumbnailPaths(input) {
  if (input.length > MAX_BYTES || input.includes(0)) throw new Error('Unsupported DXF');
  const lines = input.toString('utf8').replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  if (lines.length % 2 !== 0) throw new Error('Incomplete DXF group');
  const paths = [];
  let points = 0;
  let section = false;
  let polyline;
  let ended = false;

  function add(path) {
    if (path.length < 2) return;
    points += path.length;
    if (points > MAX_POINTS || path.some(([x, y]) =>
      !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e15 || Math.abs(y) > 1e15)) {
      throw new Error('DXF geometry exceeds thumbnail limits');
    }
    paths.push(path);
  }

  function arc(x, y, ux, uy, vx, vy, start, sweep) {
    const steps = Math.max(2, Math.ceil(Math.abs(sweep) * 64 / TURN));
    return Array.from({ length: steps + 1 }, (_, index) => {
      const t = start + sweep * index / steps;
      return [x + ux * Math.cos(t) + vx * Math.sin(t), y + uy * Math.cos(t) + vy * Math.sin(t)];
    });
  }

  function drawPolyline(vertices, closed) {
    if (vertices.length < 2) return;
    const count = closed ? vertices.length : vertices.length - 1;
    for (let i = 0; i < count; i += 1) {
      const [x, y, bulge] = vertices[i];
      const [nx, ny] = vertices[(i + 1) % vertices.length];
      if (!Number.isFinite(bulge)) throw new Error('Invalid DXF bulge');
      if (Math.abs(bulge) < 1e-8 || (nx === x && ny === y)) {
        add([[x, y], [nx, ny]]);
        continue;
      }
      const offset = (1 / bulge - bulge) / 4;
      const cx = (x + nx) / 2 - (ny - y) * offset;
      const cy = (y + ny) / 2 + (nx - x) * offset;
      add(arc(cx, cy, x - cx, y - cy, cy - y, x - cx, 0, 4 * Math.atan(bulge)));
    }
  }

  for (let i = 0; i < lines.length;) {
    if (lines[i].trim() === '999') {
      i += 2;
      continue;
    }
    if (lines[i].trim() !== '0') throw new Error('Invalid DXF record');
    const entity = lines[i + 1].trim();
    i += 2;
    const groups = new Map();
    const vertices = [];
    let vertex;
    const fits = [];
    let fit;
    while (i < lines.length && lines[i].trim() !== '0') {
      const code = lines[i].trim();
      const value = lines[i + 1].trim();
      if (!/^\d+$/.test(code)) throw new Error('Invalid DXF group code');
      if (!groups.has(code)) groups.set(code, value);
      if (section && (entity === 'SPLINE' || entity === 'LWPOLYLINE')) {
        if (code === '10') vertices.push(vertex = [Number(value), NaN, 0]);
        if (code === '20' && vertex) vertex[1] = Number(value);
        if (code === '42' && vertex) vertex[2] = Number(value);
        if (entity === 'SPLINE' && code === '11') fits.push(fit = [Number(value), NaN]);
        if (entity === 'SPLINE' && code === '21' && fit) fit[1] = Number(value);
      }
      i += 2;
    }

    if (entity === 'SECTION') section = groups.get('2') === 'ENTITIES';
    if (entity === 'EOF') { ended = true; break; }
    if (!section) continue;
    const n = (code, fallback = NaN) => groups.has(code) ? Number(groups.get(code)) : fallback;
    const flags = n('70', 0);
    if (entity === 'ENDSEC') section = false;
    if (entity === 'POLYLINE') polyline = { vertices: [], flags, paper: n('67', 0) };
    if (entity === 'VERTEX' && polyline) polyline.vertices.push([n('10'), n('20'), n('42', 0)]);
    if (entity === 'SEQEND' && polyline) {
      if (!polyline.paper && !(polyline.flags & 120)) drawPolyline(polyline.vertices, polyline.flags & 1);
      polyline = undefined;
    }
    if (n('67', 0) || (groups.has('410') && groups.get('410').toUpperCase() !== 'MODEL')) continue;
    const x = n('10');
    const y = n('20');
    if (entity === 'LINE') add([[x, y], [n('11'), n('21')]]);
    if (entity === 'LWPOLYLINE') drawPolyline(vertices, flags & 1);
    if (entity === 'SPLINE') add(fits.length >= 2 ? fits : vertices.map(([vx, vy]) => [vx, vy]));
    if (entity === 'CIRCLE' || entity === 'ARC' || entity === 'ELLIPSE') {
      const ellipse = entity === 'ELLIPSE';
      const ux = ellipse ? n('11') : n('40');
      const uy = ellipse ? n('21') : 0;
      const ratio = ellipse ? n('40') : 1;
      const units = ellipse ? 1 : Math.PI / 180;
      const start = entity === 'CIRCLE' ? 0 : (ellipse ? n('41', 0) : n('50')) * units;
      const end = entity === 'CIRCLE' ? TURN : (ellipse ? n('42', TURN) : n('51')) * units;
      const delta = end - start;
      const sweep = ((delta % TURN) + TURN) % TURN || TURN;
      if (!Number.isFinite(delta) || ratio <= 0 || (!ellipse && ux <= 0)) throw new Error('Invalid DXF curve');
      add(arc(x, y, ux, uy, -uy * ratio, ux * ratio, start, sweep));
    }
  }
  if (!ended || section || !paths.length) throw new Error('DXF has no readable model geometry');
  return paths;
}
