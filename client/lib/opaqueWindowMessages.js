// A preview can navigate or create nested frames with different origins.
// WindowProxy.parent is readable across origins. Follow the source to the
// direct child, without inspecting the payload or trusting a site's URL.
function blockFrameMessage(event) {
  let source = event.source;
  if (source === window) return;
  if (event.origin !== 'null') {
    while (source && !source.closed) {
      const parent = source.parent;
      if (parent === source) {
        // An embedded WeKan may have sibling previews under the same top.
        if (source !== event.source && source === window.top) break;
        return;
      }
      if (parent === window) {
        const previews = document.querySelectorAll('iframe.favorite-website');
        if (![...previews].some(frame => frame.contentWindow === source)) return;
        break;
      }
      source = parent;
    }
  }
  // Also reject opaque and detached sources, including queued messages.
  event.stopImmediatePropagation();
}

window.addEventListener('message', blockFrameMessage, true);
window.addEventListener('messageerror', blockFrameMessage, true);
