import { Meteor } from 'meteor/meteor';
import { ReactiveVar } from 'meteor/reactive-var';
import { Template } from 'meteor/templating';
import { TAPi18n } from '/imports/i18n';
import { Utils } from '/client/lib/utils';
import { Filter } from '/client/lib/filter';
import { calendarRange } from '/models/lib/problemSchedule';

function name(target) {
  const keys = { problems: 'problems', board: 'calendar', multi: 'board-view-multiboard-cal', due: 'board-view-calendar-mode' };
  return [TAPi18n.__(keys[target.scope]), target.boardId].filter(Boolean).join(' · ');
}

function targetOf(data) {
  const { scope } = data;
  return { scope, boardId: ['board', 'due'].includes(scope) ? Utils.getCurrentBoard()?._id : '' };
}

// The visible month, not the adjacent dates FullCalendar draws for padding.
function selection(data) {
  if (data.scope === 'problems') return { ...calendarRange(data.anchor, data.view), ids: null };
  if (data.scope === 'due') return data.selection();
  const id = data.scope === 'multi' ? 'multiboard-calendar-view' : 'calendar-view';
  const calendar = document.getElementById(id)._wekanCalendar;
  const { currentStart: start, currentEnd: end } = calendar.view;
  const ids = Filter.isActive() ? [...new Set(calendar.getEvents().map(event => event.extendedProps.cardId || event.id))] : null;
  return { start, end, ids };
}

Template.calendarDelivery.onCreated(function () {
  this.busy = new ReactiveVar(false);
  this.error = new ReactiveVar('');
  this.open = new ReactiveVar(false);
  this.credentials = new ReactiveVar(null);
  this.subscriptions = new ReactiveVar([]);
  this.run = async work => {
    this.error.set('');
    this.busy.set(true);
    try { await work(); }
    catch (error) {
      this.error.set(error.reason || TAPi18n.__(error.error === 'not-authorized' ? 'error-notAuthorized' : 'error'));
    } finally { this.busy.set(false); }
  };
  this.reload = async () => this.subscriptions.set(await Meteor.callAsync('calendarSubscriptions'));
});

Template.calendarDelivery.helpers({
  scopeName() { return name(targetOf(this)); },
  expanded: () => String(Template.instance().open.get()),
  open: () => Template.instance().open.get(),
  credentials: () => Template.instance().credentials.get(),
  subscriptions() {
    return Template.instance().subscriptions.get().map(feed => ({
      ...feed, name: name(feed), date: feed.created.toLocaleString(),
      access: feed.basic ? 'HTTP Basic' : 'URL',
      ips: feed.addresses.join(', ') || TAPi18n.__('problems-filter-all'),
    }));
  },
  busy: () => Template.instance().busy.get(),
  error: () => Template.instance().error.get(),
});

Template.calendarDelivery.events({
  'click .js-calendar-download'(event, t) {
    t.run(async () => {
      const format = t.find('.js-calendar-format').value;
      const { start, end, ids } = selection(t.data);
      const content = await Meteor.callAsync('calendarDownload', targetOf(t.data), start, end, format, ids);
      const bytes = Uint8Array.from(atob(content), c => c.charCodeAt(0));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([bytes]));
      link.download = 'wekan-' + t.data.scope + '-' + start.toISOString().slice(0, 10) + '.' + format;
      link.click();
      Meteor.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    });
  },
  'click .js-calendar-feed'(event, t) {
    t.open.set(!t.open.get());
    t.credentials.set(null);
    if (t.open.get()) t.run(t.reload);
  },
  'click .js-create-feed'(event, t) {
    t.run(async () => {
      t.credentials.set(await Meteor.callAsync('createCalendarSubscription', targetOf(t.data),
        t.find('.js-calendar-ips').value, t.find('.js-calendar-auth').value === 'basic'));
      await t.reload();
    });
  },
  'click .js-revoke-feed'(event, t) {
    t.run(async () => {
      await Meteor.callAsync('revokeCalendarSubscription', event.currentTarget.dataset.id);
      t.credentials.set(null);
      await t.reload();
    });
  },
  'click input[readonly]'(event) { event.currentTarget.select(); },
});
