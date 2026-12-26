'use strict';

// CSS pixels in the horizontal plane. The four walls stand at ±800.
const LIMIT = 510;
const VECTORS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const clamp = n => Math.max(-LIMIT, Math.min(LIMIT, n));
function step(p, key) {
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    return { ...p, turn: p.turn + (key === 'ArrowRight' ? 1 : -1) };
  }
  const [dx, dz] = VECTORS[side(p.turn)];
  const distance = key === 'ArrowUp' ? 85 : key === 'ArrowDown' ? -85 : 0;
  return { ...p, x: clamp(p.x + dx * distance), z: clamp(p.z + dz * distance) };
}
function side(turn) { return ((turn % 4) + 4) % 4; }

// Only the workspace landing has a second exit on the left.
function doorway(p, landing = false) {
  const [dx, dz] = VECTORS[side(p.turn)];
  const across = -dz * p.x + dx * p.z;
  if (dx * p.x + dz * p.z < 340 || Math.abs(across) < 340) return null;
  if (across > 0) return 'right';
  return landing ? 'left' : null;
}

function building(profile, boards, remaining) {
  const floors = [];
  const byId = new Map();
  function visit(tree, depth) {
    for (const w of tree || []) {
      if (!w?.id || byId.has(w.id)) continue;
      const floor = { id: w.id, title: w.name, depth, rooms: [] };
      byId.set(w.id, floor);
      floors.push(floor);
      visit(w.children, depth + 1);
    }
  }
  visit(profile?.boardWorkspacesTree, 0);
  const lobby = { id: '', title: remaining, depth: 0, rooms: [] };
  for (const board of boards) {
    const floor = byId.get(profile?.boardWorkspaceAssignments?.[board._id]) || lobby;
    floor.rooms.push({ id: board._id, title: board.title });
  }
  if (lobby.rooms.length || !floors.length) floors.push(lobby);
  // Keep the All Boards order on screen and count up from the bottom row.
  floors.forEach((floor, index) => { floor.number = floors.length - index; });
  return floors;
}

function wallChoices(views, saved = []) {
  const options = views.filter(v => v.view !== 'board-view-3d');
  const defaults = ['swimlanes', 'cal', 'gantt', 'chat'].map(v => 'board-view-' + v);
  const available = key => options.some(o => o.view === key);
  if (!available('board-view-chat')) defaults[3] = 'board-view-table';
  const used = new Set();
  return defaults.map((key, index) => {
    const view = available(saved[index]) ? saved[index] : available(key) ? key :
      options.find(o => !used.has(o.view) && !defaults.includes(o.view))?.view || options[0]?.view;
    used.add(view);
    return { index, view, options: options.map(o => ({ ...o, selected: o.view === view })) };
  });
}
module.exports = { step, side, doorway, building, wallChoices, LIMIT };
