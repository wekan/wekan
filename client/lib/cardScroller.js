import { ReactiveVar } from 'meteor/reactive-var';
import { Tracker } from 'meteor/tracker';
import { Random } from 'meteor/random';
import { WINDOW, ROW_ESTIMATE, firstVisible, windowStart } from '/models/lib/cardViewport';

// Store positions only (never card documents) for recently unmounted lists.
const positions = new Map();

export class CardScroller {
  constructor() {
    this.offset = new ReactiveVar(0);
    this.before = new ReactiveVar(0);
    this.after = new ReactiveVar(0);
    this.schedule = () => {
      if (!this.frame && this.node) this.frame = requestAnimationFrame(() => {
        this.frame = null;
        this.measure();
      });
    };
  }

  mount(node) {
    this.node = node;
    node.addEventListener('scroll', this.schedule, { passive: true });
    this.schedule();
  }

  destroy() {
    if (!this.node) return;
    if (this.key) {
      positions.delete(this.key);
      positions.set(this.key, { offset: this.start, top: this.node.scrollTop });
      if (positions.size > 64) positions.delete(positions.keys().next().value);
    }
    this.node.removeEventListener('scroll', this.schedule);
    cancelAnimationFrame(this.frame);
    this.node = null;
  }

  request(key, total) {
    if (this.key !== key) {
      const saved = this.key ? null : positions.get(key);
      this.key = key;
      this.restore = saved?.top || 0;
      this.offset.set(saved?.offset || 0);
      this.requested = undefined;
      this.previous = null;
      this.anchor = null;
    }
    this.total = total;
    const offset = this.offset.get();
    const start = total == null ? offset : Math.min(offset, Math.max(0, total - WINDOW));
    if (start !== offset) this.offset.set(start);
    if (this.requested !== start) {
      this.requested = start;
      this.id = Random.id();
    }
    return { offset: start, windowId: this.id };
  }

  render(ids, keepPrevious) {
    this.pending = !ids;
    // Keep the overlapping rows mounted while DDP fetches the next page.
    // Reusing the prior subscription here lets Tracker release it in the
    // same flush in which the new membership arrives.
    if (!ids && this.previous && Math.abs(this.start - this.requested) < WINDOW) {
      keepPrevious(this.start, this.previous.id);
      return this.previous.ids;
    }
    this.previous = ids && { id: this.id, ids };
    this.start = this.requested;
    this.before.set(this.start * ROW_ESTIMATE);
    this.after.set(Math.max(0, (this.total || 0) - this.start - (ids?.length || 0)) * ROW_ESTIMATE);
    if (!ids) return [];
    Tracker.afterFlush(() => {
      const node = this.node;
      if (!node || this.pending) return;
      node.style.overflowAnchor = 'none';
      if (this.restore != null) {
        node.scrollTop = this.restore;
        this.restore = null;
      } else if (this.anchor && node.scrollTop === this.anchor.scroll) {
        const row = this.rows().find(el => el.dataset.cardId === this.anchor.id);
        if (row) node.scrollTop += row.getBoundingClientRect().top - this.anchor.top;
      }
      this.anchor = null;
      this.schedule();
    });
    return ids;
  }

  rows() {
    return Array.from(this.node.querySelectorAll('.js-minicards > .js-minicard'));
  }

  measure() {
    if (this.pending || !this.node || !(this.total > WINDOW)) return;
    const rows = this.rows();
    if (!rows.length) return;
    const top = this.node.getBoundingClientRect().top;
    const first = firstVisible(rows, top, this.start, ROW_ESTIMATE);
    const next = windowStart(first, this.total);
    if (next === this.start) return;
    const row = rows[first - this.start];
    this.anchor = row && {
      id: row.dataset.cardId, top: row.getBoundingClientRect().top, scroll: this.node.scrollTop,
    };
    this.offset.set(next);
  }
}
