import { Meteor } from 'meteor/meteor';
import { ReactiveVar } from 'meteor/reactive-var';
import { Template } from 'meteor/templating';
import { TAPi18n } from '/imports/i18n';
const { categories, modes } = require('/models/lib/transferPolicy');

Template.transferPermissions.onCreated(function () {
  this.rules = new ReactiveVar([]);
  this.error = new ReactiveVar('');
  Meteor.call('transferPermissions', (error, rows) => {
    if (error) this.error.set(TAPi18n.__('error'));
    else this.rules.set(rows);
  });
});
Template.transferPermissions.helpers({
  rules: () => Template.instance().rules.get(),
  error: () => Template.instance().error.get(),
});
Template.transferPermission.onCreated(function () {
  this.mode = new ReactiveVar(this.data.mode);
  this.status = new ReactiveVar('');
});
Template.transferPermission.helpers({
  title() { return categories[this.key].map(key => TAPi18n.__(key)).join(' · '); },
  modes() {
    return Object.entries(modes).map(([value, key]) => ({
      value, label: TAPi18n.__(key), selected: value === this.mode,
    }));
  },
  named: () => Template.instance().mode.get() === 'users',
  status: () => Template.instance().status.get(),
});
Template.transferPermission.events({
  'change select'(e, t) { t.mode.set(e.target.value); },
  'input form'(e, t) { t.status.set(''); },
  'submit form'(e, t) {
    e.preventDefault();
    const fields = e.currentTarget.elements;
    Meteor.call('saveTransferPermission', t.data.key, fields.mode.value, fields.users?.value || '', error => {
      t.status.set(TAPi18n.__(error ? 'error' : 'feature-saved'));
    });
  },
});

// A marker starts a group of sibling rows. Hide them in place: the original
// template owns the controls, unsaved values, event handlers and Save buttons.
const all = 'problems-filter-all';
Template.adminSections.onCreated(function () {
  this.active = new ReactiveVar(all);
  this.keys = new ReactiveVar([]);
});
Template.adminSections.onRendered(function () {
  const tabs = this.find('.admin-section-tabs');
  const list = tabs.parentElement;
  const apply = () => {
    const keys = [all];
    const active = this.active.get();
    let group;
    for (const item of list.children) {
      if (item === tabs) continue;
      if (item.dataset.section) {
        group = item.dataset.section;
        if (!keys.includes(group)) keys.push(group);
      }
      const show = active === all || group === active || item.dataset.also === active;
      item.classList.toggle('admin-section-hidden', !show);
    }
    if (keys.join() !== this.keys.get().join()) this.keys.set(keys);
    if (!keys.includes(active)) this.active.set(all);
  };
  this.autorun(apply);
  this.observer = new MutationObserver(apply);
  this.observer.observe(list, { childList: true });
});
Template.adminSections.onDestroyed(function () { this.observer?.disconnect(); });
Template.adminSections.helpers({
  sections() {
    const t = Template.instance();
    return t.keys.get().map(key => ({ key, active: String(t.active.get() === key) }));
  },
});
Template.adminSections.events({
  'click button'(event, t) {
    event.preventDefault();
    t.active.set(event.currentTarget.dataset.tab);
  },
});
