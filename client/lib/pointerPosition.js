// Read the horizontal page coordinate from either a jQuery mouse event
// or a native touch event (touchstart/move expose `touches`, touchend
// exposes `changedTouches`).
export function getEventPageX(e) {
  const oe = e.originalEvent || e;
  if (oe.touches && oe.touches.length) return oe.touches[0].pageX;
  if (oe.changedTouches && oe.changedTouches.length)
    return oe.changedTouches[0].pageX;
  return e.pageX;
}
