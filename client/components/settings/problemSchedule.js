import { Meteor } from 'meteor/meteor';
import { ReactiveVar } from 'meteor/reactive-var';
import { Template } from 'meteor/templating';
import { TAPi18n } from '/imports/i18n';
const { DAY, isoDay, calendarRange } = require('/models/lib/problemSchedule');

const translate = key => TAPi18n.__(key);
const jobName = labels => labels.map(translate).join(' · ');
const timestamp = date => date ? date.toISOString().slice(0, 16).replace('T', ' ') : '—';
const format = (date, options) => {
  const language = TAPi18n.getLanguage().replace(/_/g, '-');
  try {
    return date.toLocaleDateString(language, { ...options, timeZone: 'UTC', calendar: 'gregory' });
  } catch (_) {
    return date.toLocaleDateString('en', { ...options, timeZone: 'UTC' });
  }
};
const weekday = (n, width) => format(new Date(Date.UTC(2023, 0, 1 + n)), { weekday: width });

function initPanel(instance, method, args) {
  instance.dataResult = new ReactiveVar(null);
  instance.busy = new ReactiveVar(false);
  instance.error = new ReactiveVar('');
  let request = 0;
  instance.load = () => {
    const current = ++request;
    instance.busy.set(true);
    instance.error.set('');
    Meteor.call(method, ...args(), (error, result) => {
      if (current !== request || instance.view.isDestroyed) return;
      instance.busy.set(false);
      if (error) instance.error.set(error.reason || translate('error'));
      else instance.dataResult.set(result);
    });
  };
  instance.load();
}
const panelHelpers = {
  error: () => Template.instance().error.get(),
  busy: () => Template.instance().busy.get(),
};
Template.problemMaintenance.onCreated(function () {
  initPanel(this, 'maintenanceStatus', () => []);
});
Template.problemMaintenance.helpers({
  ...panelHelpers,
  jobs: () => Template.instance().dataResult.get(),
});
Template.problemMaintenance.events({
  'click .js-reload'(event, instance) { instance.load(); },
});

Template.problemJob.onCreated(function () {
  this.frequency = new ReactiveVar('');
  this.message = new ReactiveVar('');
  this.busy = new ReactiveVar(false);
  this.saved = new ReactiveVar(null);
  this.autorun(() => {
    const row = Template.currentData();
    this.saved.set(row);
    this.frequency.set(row.schedule.frequency);
  });
});
Template.problemJob.helpers({
  currentJob: () => Template.instance().saved.get(),
  name() { return jobName(this.labels); },
  frequencies() {
    return ['daily', 'weekly', 'monthly'].map(value => ({
      value, label: translate('backup-frequency-' + value), selected: value === this.schedule.frequency,
    }));
  },
  weekdays() {
    return Array.from({ length: 7 }, (_, value) => ({
      value, label: weekday(value, 'long'), selected: value === this.schedule.weekday,
    }));
  },
  weekly: () => Template.instance().frequency.get() === 'weekly',
  monthly: () => Template.instance().frequency.get() === 'monthly',
  busy: () => Template.instance().busy.get(),
  message: () => Template.instance().message.get(),
  lastTime() { return timestamp(this.last?.at); },
  nextTime() { return timestamp(this.next); },
});
Template.problemJob.events({
  'change select[name=frequency]'(event, instance) { instance.frequency.set(event.target.value); },
  'input form'(event, instance) { instance.message.set(''); },
  'submit form'(event, instance) {
    event.preventDefault();
    const fields = event.currentTarget.elements;
    const schedule = {
      enabled: fields.enabled.checked, time: fields.time.value, frequency: fields.frequency.value,
      weekday: Number(fields.weekday?.value ?? this.schedule.weekday),
      monthday: Number(fields.monthday?.value ?? this.schedule.monthday),
    };
    instance.busy.set(true);
    Meteor.call('saveMaintenance', this._id, schedule, (err, rows) => {
      if (instance.view.isDestroyed) return;
      instance.busy.set(false);
      instance.message.set(err ? err.reason || translate('error') : translate('feature-saved'));
      if (!err) instance.saved.set(rows.find(row => row._id === this._id));
    });
  },
});

const streams = {
  import: 'import', export: 'export',
  security: 'securityReportTitle', cpu: 'cpuReportTitle', speed: 'speedReportTitle',
  ram: 'memory-usage', disk: 'sandstorm-disk-usage', database: 'databaseReportTitle',
  maintenance: 'cron-jobs', backup: 'backup', integrity: 'integrityReportTitle',
  mail: 'mailReportTitle', tests: 'testsReportTitle', api: 'apiReportTitle',
};
function chip(stream, count) {
  const label = streams[stream] ? translate(streams[stream]) : stream;
  return { color: 'pc-' + stream, label, text: label + ' × ' + count };
}

Template.problemCalendar.onCreated(function () {
  this.anchor = new ReactiveVar(isoDay(new Date()));
  this.mode = new ReactiveVar('month');
  this.offset = new ReactiveVar(0);
  this.open = (anchor, view, offset = 0) => {
    this.anchor.set(anchor);
    this.mode.set(view);
    this.offset.set(offset);
    this.load();
  };
  initPanel(this, 'problemsCalendar', () => [this.anchor.get(), this.mode.get(), this.offset.get()]);
});

function grids(instance) {
  const view = instance.mode.get();
  const { start, end } = calendarRange(instance.anchor.get(), view);
  const days = instance.dataResult.get()?.days || {};
  const year = view === 'year';
  const today = isoDay(new Date());
  const result = [];
  for (let ms = +start; ms < +end; ms += DAY) {
    const date = new Date(ms);
    const key = isoDay(date);
    if (!result.length || (year && date.getUTCDate() === 1)) {
      result.push({
        date: key, monthName: year && format(date, { month: 'long' }),
        headers: Array.from({ length: 7 }, (_, i) => weekday(i + 1, year ? 'narrow' : 'short')),
        cells: Array((date.getUTCDay() + 6) % 7).fill({}),
      });
    }
    const chips = Object.entries(days[key] || {}).map(([stream, count]) => chip(stream, count));
    const title = [key, ...chips.map(c => c.text)].join(' · ');
    result[result.length - 1].cells.push({
      date: key, number: date.getUTCDate(), title, chips, current: key === today ? 'date' : 'false',
    });
  }
  return result;
}

Template.problemCalendar.helpers({
  ...panelHelpers,
  anchor: () => Template.instance().anchor.get(),
  view: () => Template.instance().mode.get(),
  day: () => Template.instance().mode.get() === 'day',
  previous: () => Template.instance().offset.get() > 0,
  more: () => Template.instance().dataResult.get()?.more,
  grids: () => grids(Template.instance()),
  legend: () => Object.keys(streams).map(key => chip(key)),
  events() {
    return (Template.instance().dataResult.get()?.events || []).map(event => ({
      ...event, ...chip(event.stream, event.count), job: jobName(event.labels),
      time: event.at.toISOString().slice(11, 19), statusLabel: event.status && translate(event.status),
    }));
  },
  views() {
    const mode = Template.instance().mode.get();
    return ['day', 'week', 'month', 'year'].map(value => ({
      value, label: translate(value === 'year' ? 'gantt-view-year' : value), active: String(value === mode),
    }));
  },
  period() {
    const t = Template.instance();
    const view = t.mode.get();
    const { start, end } = calendarRange(t.anchor.get(), view);
    if (view === 'week') return isoDay(start) + ' – ' + isoDay(new Date(+end - DAY));
    if (view === 'day') return isoDay(start);
    return format(start, view === 'year' ? { year: 'numeric' } : { month: 'long', year: 'numeric' });
  },
});

Template.problemCalendar.events({
  'click .js-view'(e, t) { t.open(t.anchor.get(), e.currentTarget.dataset.view); },
  'click .js-today'(e, t) { t.open(isoDay(new Date()), t.mode.get()); },
  'click .js-reload'(e, t) { t.load(); },
  'change .js-date'(e, t) { if (e.target.value) t.open(e.target.value, t.mode.get()); },
  'click .js-day'(e, t) { t.open(e.currentTarget.dataset.date, 'day'); },
  'click .js-month'(e, t) { t.open(e.currentTarget.dataset.date, 'month'); },
  'click .js-step'(e, t) {
    const view = t.mode.get();
    t.open(isoDay(calendarRange(t.anchor.get(), view, Number(e.currentTarget.dataset.step)).start), view);
  },
  'click .js-page'(e, t) {
    t.open(t.anchor.get(), 'day', t.offset.get() + 100 * Number(e.currentTarget.dataset.step));
  },
});
