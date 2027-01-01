// #3194: Calendar Mode (see calendarModeView.jade, models/lib/calendarMode.js).
import { ReactiveVar } from 'meteor/reactive-var';
import { FlowRouter } from 'meteor/ostrio:flow-router-extra';
import { TAPi18n } from '/imports/i18n';
import { ReactiveCache } from '/imports/reactiveCache';
import { Utils } from '/client/lib/utils';
import { Filter } from '/client/lib/filter';
const { calendarModeDays, shiftAnchor, cardsByDueDay, RANGES } = require('/models/lib/calendarMode');

const { yearTable } = require('/models/lib/calendarYear');

// The range a viewer chose is remembered in this browser only.
const RANGE_KEY = 'calendarModeRange';
const storedRange = () => {
  try { const range = window.localStorage.getItem(RANGE_KEY); return RANGES.includes(range) ? range : 'month'; } catch (e) { return 'month'; }
};

const firstDayOfWeek = () => {
  const user = ReactiveCache.getCurrentUser();
  const day = user && typeof user.getStartDayOfWeek === 'function' ? user.getStartDayOfWeek() : 1;
  return Number.isInteger(day) && day >= 0 && day <= 6 ? day : 1;
};

Template.calendarModeView.onCreated(function () {
  this.setRange = range => {
    if (!RANGES.includes(range)) return;
    this.range.set(range);
    try { window.localStorage.setItem(RANGE_KEY, range); } catch (e) { /* per-browser convenience only */ }
  };
  this.dueCards = () => {
    const board = Utils.getCurrentBoard();
    if (!board) return new Map();
    const { start, end } = this.days();
    const filter = Filter.isActive() ? Filter._getMongoSelector() : undefined;
    const cards = board.cardsDueInBetween(start, end, filter);
    const listSort = {};
    ReactiveCache.getLists({ boardId: board._id }).forEach(list => { listSort[list._id] = list.sort; });
    return cardsByDueDay(typeof cards.fetch === 'function' ? cards.fetch() : cards, listSort);
  };
  this.anchor = new ReactiveVar(new Date());
  this.range = new ReactiveVar(storedRange());
  this.days = () => calendarModeDays({ anchor: this.anchor.get(), range: this.range.get(), firstDay: firstDayOfWeek() });
});

Template.calendarModeView.helpers({
  exportSelection() {
    const tpl = Template.instance();
    return () => {
      let { start, end } = tpl.days();
      const anchor = tpl.anchor.get();
      if (tpl.range.get() === 'month') {
        start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
        end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1);
      }
      const ids = Filter.isActive() ? [...tpl.dueCards().values()].flat().map(card => card._id) : null;
      return { start, end, ids };
    };
  },
  isRange(range) {
    return Template.instance().range.get() === range;
  },
  rangeTitle() {
    const tpl = Template.instance();
    const anchor = tpl.anchor.get();
    const locale = TAPi18n.getLanguage();
    if (tpl.range.get() === 'day') return anchor.toLocaleDateString();
    if (tpl.range.get() === 'year') return String(anchor.getFullYear());
    try {
      if (tpl.range.get() === 'week') {
        const { weeks } = tpl.days();
        const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
        return `${fmt.format(weeks[0][0].date)} - ${fmt.format(weeks[0][6].date)}`;
      }
      return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(anchor);
    } catch (e) {
      return anchor.toDateString();
    }
  },
  weekdayNames() {
    const { weeks } = Template.instance().days();
    const locale = TAPi18n.getLanguage();
    return weeks[0].map(day => {
      try { return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(day.date); } catch (e) { return ''; }
    });
  },
  weeks() {
    return Template.instance().days().weeks;
  },
  // The cards due on this day, in the board's order. Read once per render
  // from the board's due cards in the shown range, with the board Filter.
  cardsOn(key) {
    const tpl = Template.instance();
    return tpl.dueCards().get(key) || [];
  },
  yearOptions() {
    const tpl = Template.instance();
    return {
      ...tpl.days(), days: tpl.dueCards(), locale: TAPi18n.getLanguage(), monthLabel: TAPi18n.__('month'),
      open(range, key) {
        tpl.anchor.set(new Date(key + 'T12:00:00'));
        tpl.setRange(range);
      },
    };
  },
  cardUrl() {
    const board = Utils.getCurrentBoard();
    return board ? FlowRouter.path('card', { boardId: board._id, slug: board.slug, cardId: this._id }) : '#';
  },
  cardLabels() {
    const board = Utils.getCurrentBoard();
    const labels = (board && board.labels) || [];
    return (this.labelIds || []).map(id => labels.find(label => label._id === id)).filter(Boolean);
  },
});

Template.calendarModeView.events({
  'click .js-calendar-mode-today'(event, tpl) { tpl.anchor.set(new Date()); },
  'click .js-calendar-mode-prev'(event, tpl) { tpl.anchor.set(shiftAnchor(tpl.anchor.get(), tpl.range.get(), -1)); },
  'click .js-calendar-mode-next'(event, tpl) { tpl.anchor.set(shiftAnchor(tpl.anchor.get(), tpl.range.get(), 1)); },
  'click .js-calendar-mode-range'(event, tpl) {
    const range = event.currentTarget.dataset.range;
    tpl.setRange(range);
  },
  // A card opens in this tab, beside the calendar, as on the Calendar view.
  'click .js-calendar-mode-card'(event) {
    event.preventDefault();
    FlowRouter.go(event.currentTarget.getAttribute('href'));
  },
});

Template.calendarModeYear.onRendered(function () {
  const container = this.find('.calendar-mode-year');
  this.autorun(() => container.replaceChildren(yearTable(Template.currentData())));
});
