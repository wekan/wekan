// Sandboxed website previews and their descendants have opaque origins.
// The browser serializes these as "null", even if the URL is on our host.
// Filter at capture time, including messages queued before a frame closed.
// Do not inspect untrusted payloads or depend on the popup still being open.
function blockOpaqueWindowMessage(event) {
  if (event.origin === 'null' && event.source !== window) {
    event.stopImmediatePropagation();
  }
}

window.addEventListener('message', blockOpaqueWindowMessage, true);
window.addEventListener('messageerror', blockOpaqueWindowMessage, true);
