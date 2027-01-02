'use strict';

// One visible page with one page of overscan on either side. Move by
// whole pages so a wheel tick does not create another DDP subscription.
const PAGE = 10;
const WINDOW = 3 * PAGE;
const ROW_ESTIMATE = 80;

function windowStart(first, total) {
  const page = Math.floor(first / PAGE);
  return Math.max(0, Math.min((page - 1) * PAGE, total - WINDOW));
}

function validOffset(offset) {
  return Number.isSafeInteger(offset) && offset >= 0 && offset <= 0x7fffffff;
}

// A fast scrollbar drag can jump past every rendered row. Inside the
// window use real geometry (titles, covers and badges vary in height).
function firstVisible(rows, top, start, estimate) {
  if (!rows.length) return start;
  const first = rows[0].getBoundingClientRect();
  if (top < first.top) return start + Math.floor((top - first.top) / estimate);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].getBoundingClientRect().bottom > top) return start + i;
  }
  const last = rows[rows.length - 1].getBoundingClientRect();
  return start + rows.length + Math.floor((top - last.bottom) / estimate);
}

module.exports = { PAGE, WINDOW, ROW_ESTIMATE, windowStart, validOffset, firstVisible };
