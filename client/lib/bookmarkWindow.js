import { Tracker } from 'meteor/tracker';
import { ReactiveVar } from 'meteor/reactive-var';
import { ReactiveCache } from '/imports/reactiveCache';

export function registerBookmarkSearch(template) {
  template.onCreated(function () { this.search = new ReactiveVar(''); });
  template.helpers({ bookmarkSearch() { return Template.instance().search.get(); } });
  template.events({
    'keydown .js-table-page-search'(event, tpl) {
      if (event.keyCode !== 13 || event.shiftKey) return;
      event.preventDefault();
      tpl.search.set(event.currentTarget.value.trim());
    },
    'input .js-table-page-search'(event, tpl) {
      if (!event.currentTarget.value) tpl.search.set('');
    },
  });
}

// Keep just one visible slice. Serialize requests so fast scrolling cannot
// queue up a copy of every intervening page on the client or the server.
export function registerBookmarkWindow(template, load, tiles = false) {
  const height = tiles ? 122 : 42;
  template.onCreated(function () {
    this.selectedId = new ReactiveVar(null);
    this.term = '';
    this.page = new ReactiveVar({ rows: [], total: 0, offset: 0 });
    this.expanded = new Set();
    this.failed = new ReactiveVar(false);
  });

  if (!tiles) template.events({
    'click .bookmark-selectable'(event, tpl) {
      if (event.target.closest('a, button:not(.js-select-bookmark), .favorite-link-handle')) return;
      tpl.selectedId.set(this.id);
    },
  });

  template.onRendered(function () {
    const box = this.find('.js-bookmark-viewport');
    const popup = this.data?.menu && box.closest('.pop-over');
    const page = box.closest('.starred-items-page');
    const scroller = popup ? box.closest('.content-wrapper') : page ? page.closest('#content') : box;
    const search = (popup || page)?.querySelector('.bookmark-search');
    let busy = false, requested, last;
    this.refresh = async (scroll = false) => {
      if (this.view.isDestroyed) return;
      // The page and popup scroll with the other starred groups. Only the
      // tiles have their own scrollbar. Exclude the sticky search from the slice.
      const pinned = search?.offsetHeight || 0;
      const y = scroller !== box ? scroller.getBoundingClientRect().top + pinned - box.getBoundingClientRect().top : box.scrollTop;
      const columns = popup ? Math.max(1, Math.floor(box.clientWidth / 280))
        : tiles ? Math.max(1, Math.min(10, Math.floor((box.clientWidth + 8) / 208))) : 1;
      const visible = Math.max(0, scroller.clientHeight - pinned + Math.min(y, 0));
      const range = {
        columns,
        offset: Math.floor(Math.max(0, y) / height) * columns,
        limit: columns * (Math.ceil(visible / height) + 1),
      };
      if (scroll === true && last && range.offset === last.offset &&
          range.limit === last.limit && range.columns === last.columns) return;
      last = requested = range;
      if (busy) return;
      busy = true;
      try {
        while (requested && !this.view.isDestroyed) {
          const { offset, limit, columns } = requested;
          requested = null;
          const result = await load(offset, Math.min(100, limit), this);
          // Wide displays can fit more than one bounded server response.
          while (!requested && !this.view.isDestroyed && result.rows.length < limit &&
              offset + result.rows.length < result.total) {
            const next = await load(offset + result.rows.length, Math.min(100, limit - result.rows.length), this);
            if (!next.rows.length) break;
            result.rows.push(...next.rows);
          }
          if (this.view.isDestroyed || requested) continue;
          this.failed.set(false);
          this.page.set({ ...result, columns, offset: Math.min(offset, result.total) });
        }
      } catch (error) {
        this.failed.set(true);
      } finally {
        busy = false;
      }
    };
    // Changing the popup size from its observer callback would invalidate
    // the same layout pass. Coalesce changes and measure on the next frame.
    this.observer = new ResizeObserver(() => {
      if (this.layoutFrame) return;
      this.layoutFrame = requestAnimationFrame(() => {
        this.layoutFrame = null;
        if (popup && popup.dataset.popup === 'starredBoardsPopup' && !popup.dataset.userResized &&
            !popup.dataset.userMoved && scroller.scrollHeight > scroller.clientHeight + 1) {
          popup.classList.add('favorites-full');
        }
        this.refresh();
      });
    });
    this.observer.observe(box);
    if (scroller !== box) this.observer.observe(scroller);
    if (search) this.observer.observe(search);
    if (popup) this.observer.observe(box.closest('.content'));
    const onScroll = () => this.refresh(true);
    scroller.addEventListener('scroll', onScroll, { passive: true });
    this.detach = () => scroller.removeEventListener('scroll', onScroll);
    this.autorun(() => {
      const term = Template.currentData()?.search || '';
      if (term !== this.term) {
        this.selectedId.set(null);
        this.term = term;
        scroller.scrollTop = 0;
      }
      ReactiveCache.getCurrentUser()?.profile?.bookmarkLibrary?.revision;
      Tracker.nonreactive(this.refresh);
    });
  });

  template.onDestroyed(function () {
    this.observer?.disconnect();
    if (this.layoutFrame) cancelAnimationFrame(this.layoutFrame);
    this.detach?.();
  });

  template.helpers({
    rows() {
      const tpl = Template.instance();
      const selected = tpl.selectedId.get();
      return tpl.page.get().rows.map(row => ({ ...row, _id: row.id, selected: row.id === selected }));
    },
    topSpace() {
      const { offset, columns = 1 } = Template.instance().page.get();
      return Math.floor(offset / columns) * height;
    },
    gridColumns() { return Template.instance().page.get().columns || 1; },
    bottomSpace() {
      const { total, offset, rows, columns = 1 } = Template.instance().page.get();
      return Math.ceil(Math.max(0, total - offset - rows.length) / columns) * height;
    },
    noMatches() {
      const tpl = Template.instance();
      return tpl.term && !tpl.failed.get() && !tpl.page.get().total;
    },
    hasRows() { return Template.instance().page.get().total > 0; },
    menuRow() { return Template.instance().data.menu; },
    failed() { return Template.instance().failed.get(); },
  });
}

export function loadPageStars(offset, limit, tpl) {
  return Meteor.callAsync('pageStarWindow', offset, limit, tpl.term);
}
