import { pageInfo } from '/models/lib/tablePage';

export function reportResult(tmpl) {
  return (error, result) => {
    if (error) return;
    tmpl.rows.set(result?.rows || []);
    tmpl.total.set(result?.total || 0);
  };
}

export function searchReport(event, tmpl) {
  if (event.keyCode === 13 && !event.shiftKey) {
    event.preventDefault();
    event.stopPropagation();
    tmpl.search.set(event.currentTarget.value || '');
    tmpl.page.set(1);
    tmpl.load();
  }
}

export function nextReportPage(perPage) {
  return (event, tmpl) => {
    event.preventDefault();
    const info = pageInfo(tmpl.total.get(), tmpl.page.get(), perPage);
    if (info.hasNext) {
      tmpl.page.set(tmpl.page.get() + 1);
      tmpl.load();
    }
  };
}
