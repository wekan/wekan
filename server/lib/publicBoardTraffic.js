// Count board subscriptions, not unique visitors or CPU consumed by a board.
// Keep a bounded, process-local minute of activity without writes or a timer.
const traffic = new Map();

function recordPublicBoard(board, now = Date.now()) {
  if (board.permission !== 'public') return;
  if (!traffic.has(board._id) && traffic.size >= 500) traffic.delete(traffic.keys().next().value);
  let sample = traffic.get(board._id);
  if (!sample || now - sample.start >= 60000) {
    sample = { start: now, count: 0 };
    traffic.set(board._id, sample);
  }
  sample.count++;
}

function recentBoards(now = Date.now()) {
  return [...traffic].filter(([, sample]) => now - sample.start < 60000)
    .sort((a, b) => b[1].count - a[1].count).slice(0, 5)
    .map(([id, sample]) => id + ' × ' + sample.count).join(', ');
}

module.exports = { recordPublicBoard, recentBoards };
