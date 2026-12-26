import { Tracker } from 'meteor/tracker';
import { ReactiveVar } from 'meteor/reactive-var';
import { ReactiveCache } from '/imports/reactiveCache';

// Keep just one visible slice. Serialize requests so fast scrolling cannot
// queue up a copy of every intervening page on the client or the server.
export function registerBookmarkWindow(template, load, tiles = false) {
  const height = tiles ? 122 : 42;
  template.onCreated(function () {
    this.term = '';
    this.page = new ReactiveVar({ rows: [], total: 0, offset: 0 });
    this.expanded = new Set();
    this.failed = new ReactiveVar(false);
  });

  template.onRendered(function () {
    const box = this.find('.js-bookmark-viewport');
    let busy = false, requested;
    this.refresh = async () => {
      const columns = tiles ? Math.max(1, Math.min(10, Math.floor((box.clientWidth + 8) / 208))) : 1;
      requested = {
        columns,
        offset: Math.floor(Math.max(0, box.scrollTop) / height) * columns,
        limit: columns * Math.min(Math.floor(100 / columns), Math.ceil(box.clientHeight / height) + 1),
      };
      if (busy) return;
      busy = true;
      try {
        while (requested && !this.view.isDestroyed) {
          const { offset, limit, columns } = requested;
          requested = null;
          const result = await load(offset, limit, this);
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
    this.observer = new ResizeObserver(this.refresh);
    this.observer.observe(box);
    box.addEventListener('scroll', this.refresh, { passive: true });
    this.autorun(() => {
      const term = Template.currentData()?.search || '';
      if (term !== this.term) {
        this.term = term;
        box.scrollTop = 0;
      }
      ReactiveCache.getCurrentUser()?.profile?.bookmarkLibrary?.revision;
      Tracker.nonreactive(this.refresh);
    });
  });

  template.onDestroyed(function () {
    this.observer?.disconnect();
  });

  template.helpers({
    rows() { return Template.instance().page.get().rows.map(row => ({ ...row, _id: row.id })); },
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
