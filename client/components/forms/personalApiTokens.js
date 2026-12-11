import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import { ReactiveVar } from 'meteor/reactive-var';
import { buildHeader, buildRows } from '/models/lib/tablePage';
import './personalApiTokens.jade';

const { addressReportColumns } = require('/models/lib/addressReportColumns');
const formatTime = date => date ? new Date(date).toLocaleString() : '';
const PER_PAGE = 50;

function reportError(instance, error) {
  instance.error.set(error.reason || error.message);
}

async function refresh(instance, isAdmin, offset = 0) {
  instance.error.set('');
  try {
    instance.state.set(await Meteor.callAsync(isAdmin ? 'personalApiTokens.admin' : 'personalApiTokens.list',
      ...(isAdmin ? [offset] : [])));
    instance.offset.set(offset);
  } catch (error) { reportError(instance, error); }
}

for (const name of ['personalApiTokensPopup', 'personalApiTokensAdmin']) {
  const tpl = Template[name];
  tpl.onCreated(function () {
    this.state = new ReactiveVar(null);
    this.error = new ReactiveVar('');
    this.offset = new ReactiveVar(0);
    this.secret = new ReactiveVar('');
    refresh(this, name === 'personalApiTokensAdmin');
  });
  tpl.helpers({
    tokenPolicy() { return Template.instance().state.get()?.policy; },
    tokenError() { return Template.instance().error.get(); },
    tokenRows() {
      return (Template.instance().state.get()?.tokens || []).map(row => ({
        ...row,
        expiresText: formatTime(row.expiresAt),
        lastUsedText: formatTime(row.lastUsed),
        scopeKey: row.scope === 'read' ? 'read-only' : 'personal-api-token-write',
      }));
    },
  });
}

Template.personalApiTokensPopup.helpers({
  secret() { return Template.instance().secret.get(); },
  expiryDefault() {
    const date = new Date(Date.now() + 86400000);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  },
});

Template.personalApiTokensPopup.events({
  async 'submit .js-create-personal-api-token'(event, instance) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    instance.error.set('');
    instance.secret.set('');
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      instance.secret.set(await Meteor.callAsync('personalApiTokens.create', {
        name: input.get('name'),
        expiresAt: new Date(input.get('expiresAt')),
        scope: input.get('scope'),
        boards: input.get('boards').split(/[\s,]+/).filter(Boolean),
      }));
      form.reset();
      await refresh(instance, false);
    } catch (error) { reportError(instance, error); }
    finally { button.disabled = false; }
  },
  async 'click .js-revoke-personal-api-token'(event, instance) {
    try {
      await Meteor.callAsync('personalApiTokens.revoke', event.currentTarget.dataset.id);
      instance.secret.set('');
      await refresh(instance, false);
    } catch (error) { reportError(instance, error); }
  },
});

const usageColumns = [
  { labelKey: 'username', value: row => row.username },
  { labelKey: 'name', value: row => row.tokenName },
  ...addressReportColumns({ map: true }),
  { labelKey: 'board-id', value: row => row.boardId },
  { labelKey: 'action', value: row => row.action },
  { labelKey: 'status', value: row => row.status },
  { labelKey: 'api-calls', value: row => row.count },
  { labelKey: 'api-first-called', value: row => formatTime(row.startedAt) },
  { labelKey: 'api-last-called', value: row => formatTime(row.endedAt) },
];

Template.personalApiTokensAdmin.helpers({
  usageTable() {
    const instance = Template.instance();
    const state = instance.state.get();
    const rows = state?.usage || [];
    return { header: buildHeader(usageColumns), rows: buildRows(rows, usageColumns),
      rowCount: rows.length, hideControls: true, emptyKey: 'api-no-calls' };
  },
  hasPreviousTokenPage() { return Template.instance().offset.get() > 0; },
  hasNextTokenPage() {
    const state = Template.instance().state.get();
    return state?.usage.length === PER_PAGE || state?.tokens.length === PER_PAGE;
  },
});

Template.personalApiTokensAdmin.events({
  async 'submit .js-personal-api-token-policy'(event, instance) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    try {
      await Meteor.callAsync('personalApiTokens.configure', input.has('enabled'),
        Number(input.get('maxDays')), input.has('allowCardAssignments'));
      await refresh(instance, true, instance.offset.get());
    } catch (error) { reportError(instance, error); }
  },
  'click .js-refresh-personal-api-token-report'(event, instance) {
    refresh(instance, true, instance.offset.get());
  },
  'click .js-personal-api-token-page'(event, instance) {
    refresh(instance, true, Math.max(0, instance.offset.get() + Number(event.currentTarget.dataset.direction) * PER_PAGE));
  },
  async 'click .js-personal-api-token-csv'(event, instance) {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const parts = ['User ID,Username,Token,IPv4,IPv6,Country,Latitude,Longitude,Board ID,Action,HTTP status,Count,Started UTC,Ended UTC\r\n'];
      let after = null;
      do {
        const batch = await Meteor.callAsync('personalApiTokens.exportUsage', after);
        parts.push(batch.csv);
        after = batch.next;
      } while (after);
      const url = URL.createObjectURL(new Blob(parts, { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'personal-api-token-usage.csv';
      link.click();
      Meteor.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { reportError(instance, error); }
    finally { button.disabled = false; }
  },
});
