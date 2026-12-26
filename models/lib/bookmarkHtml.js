// Parse in a detached template. The file never enters the live document.
function readBookmarks(html, origin, document) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const entries = [];
  const parents = new Map();
  let total = 0;
  for (const element of template.content.querySelectorAll('dl, dl a[href]')) {
    if (element.localName === 'dl') {
      const parent = parents.get(element.parentElement?.closest('dl')) ?? -1;
      const heading = element.previousElementSibling;
      if (heading?.localName === 'h3' && heading.textContent.trim()) {
        parents.set(element, entries.length);
        entries.push({ parent, title: heading.textContent.trim().slice(0, 120), url: '' });
      } else {
        parents.set(element, parent);
      }
      continue;
    }
    total++;
    const raw = element.getAttribute('href').trim();
    if (!/^https?:\/\//i.test(raw) && !raw.startsWith('/')) continue;
    let parsed;
    try {
      parsed = new URL(raw, origin);
    } catch {
      continue;
    }
    if (parsed.username || parsed.password || parsed.href.length > 2048) continue;
    const url = parsed.origin === origin && !element.hasAttribute('data-wekan-website')
      ? parsed.pathname + parsed.search + parsed.hash : parsed.href;
    const title = element.textContent.trim() || parsed.hostname;
    entries.push({ parent: parents.get(element.closest('dl')), title: title.slice(0, 120), url });
  }
  return { entries, total };
}

module.exports = { readBookmarks };
