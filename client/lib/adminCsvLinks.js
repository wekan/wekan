import { TAPi18n } from '/imports/i18n';
import { Accounts } from 'meteor/accounts-base';

export function adminCsvLinks(datasets) {
  return datasets.map(({ name, labelKey }) => ({
    name,
    labelKey,
    url: `/api/admin/export/${name}.csv`,
  }));
}

// All admin report templates use the same path. Only send credentials to
// this origin and never follow a redirect with the download request.
document.addEventListener('click', async event => {
  const link = event.target.closest?.('a[href^="/api/admin/export/"]');
  if (!link || !/^\/api\/admin\/export\/[a-z-]+\.csv$/.test(link.getAttribute('href'))) return;
  event.preventDefault();
  if (link.hasAttribute('aria-busy')) return;
  link.setAttribute('aria-busy', 'true');
  try {
    const token = Accounts._storedLoginToken();
    if (!token) throw new Error('not-authorized');
    const response = await fetch(link.getAttribute('href'), {
      mode: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('export-failed');
    const download = document.createElement('a');
    download.download = `wekan-${link.pathname.split('/').pop().slice(0, -4)}-${new Date().toISOString().slice(0, 10)}.csv`;
    download.href = URL.createObjectURL(await response.blob());
    try {
      document.body.appendChild(download);
      download.click();
    } finally {
      download.remove();
      setTimeout(() => URL.revokeObjectURL(download.href), 60000);
    }
  } catch {
    window.alert(TAPi18n.__('monitoring-export-failed'));
  } finally {
    link.removeAttribute('aria-busy');
  }
});
