import { ReactiveCache } from '/imports/reactiveCache';
import { buildHeader, buildRows } from '/models/lib/tablePage';
import { Meteor } from 'meteor/meteor';
import { ReactiveVar } from 'meteor/reactive-var';
import { Template } from 'meteor/templating';
import { formatDateForDisplay } from '/client/lib/dateDisplay';
import { TAPi18n } from '/imports/i18n';
import { adminPath } from '/models/lib/adminUrls';

const archiveUrl = id => '/admin-download/problem-logs/' + encodeURIComponent(id);

Template.problemZip.helpers({
  archiveUrl() { return archiveUrl(this._id); },
});

Template.problemZip.events({
  async 'click .js-problem-zip'(event) {
    event.preventDefault();
    const link = event.currentTarget;
    if (link.hasAttribute('aria-busy')) return;
    link.setAttribute('aria-busy', 'true');
    try {
      const sensitive = ['board', 'changes'].includes(this.kind);
      if (sensitive && !window.confirm(TAPi18n.__('problem-download-confirm'))) return;
      const grant = await Meteor.callAsync('problemDownloadGrant', this._id, sensitive);
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = archiveUrl(this._id);
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'grant';
      input.value = grant;
      form.append(input);
      document.body.append(form);
      form.submit();
      form.remove();
    } catch (_) {
      window.alert(TAPi18n.__('server-error'));
    } finally {
      link.removeAttribute('aria-busy');
    }
  },
});

Template.problemRuns.onCreated(function () {
  this.status = new ReactiveVar({});
  this.pending = new ReactiveVar(true);
  this.error = new ReactiveVar('');
  this.lastRun = new ReactiveVar(null);
  this.refresh = () => {
    Meteor.clearTimeout(this.timer);
    const sequence = ++this.sequence;
    Meteor.call('problemReportStatus', (error, status) => {
      if (this.view.isDestroyed || sequence !== this.sequence) return;
      this.pending.set(false);
      if (error) this.error.set(TAPi18n.__('server-error'));
      else {
        const previous = this.status.get().current;
        this.status.set(status);
        if (previous?.state === 'running' && status.current?.state !== 'running') {
          this.lastRun.set(previous._id);
          this.find('.problem-runs')?.dispatchEvent(new CustomEvent('reportsfinished', { bubbles: true }));
        }
        this.error.set(status.current?.state === 'failed' ? TAPi18n.__('problems-filter-failed') : '');
      }
      this.timer = Meteor.setTimeout(this.refresh, status?.current?.state === 'running' ? 500 : 15000);
    });
  };
  this.sequence = 0;
  this.refresh();
});
Template.problemRuns.onDestroyed(function () { Meteor.clearTimeout(this.timer); });
Template.problemRuns.helpers({
  logsUrl: () => adminPath('problems', 'all-logs'),
  busy() {
    const t = Template.instance();
    return t.pending.get() || t.status.get().current?.state === 'running';
  },
  error: () => Template.instance().error.get(),
  runs() {
    const t = Template.instance();
    const { current, checkReport, repairReport } = t.status.get();
    const show = current?.state === 'running' || (current?.state === 'ready' && t.lastRun.get() === current._id);
    return [
      { kind: 'check', label: 'problem-last-check', button: 'problem-check-all', latest: checkReport },
      { kind: 'repair', label: 'problem-last-repair', button: 'problem-fix-all', latest: repairReport, repair: true },
    ].map(row => ({ ...row, time: formatDateForDisplay(row.latest?.at),
      progress: show && current.kind === row.kind && current }));
  },
});

Template.problemRuns.events({
  'click .js-start-report'(event, t) {
    const kind = event.currentTarget.dataset.kind;
    if (t.pending.get() || t.status.get().current?.state === 'running') return;
    const include = t.find('.js-include-removals');
    const confirmed = kind === 'repair' && include.checked;
    if (confirmed && !window.confirm(TAPi18n.__('problem-confirm-removal'))) return;
    include.checked = false;
    t.pending.set(true);
    t.error.set('');
    t.sequence++;
    Meteor.clearTimeout(t.timer);
    Meteor.apply('startProblemReport', [kind, confirmed], { noRetry: true }, (error, current) => {
      if (t.view.isDestroyed) return;
      if (error) {
        t.pending.set(false);
        t.error.set(TAPi18n.__(error.error === 'already-running' ? 'running' : 'server-error'));
        t.timer = Meteor.setTimeout(t.refresh, 3000);
        return;
      }
      t.status.set({ ...t.status.get(), current });
      t.refresh();
    });
  },
});

const { addressReportColumns } = require('/models/lib/addressReportColumns');
const historyColumns = [
  { labelKey: 'username', value: row => row.username },
  { labelKey: 'event-datetime', value: row => formatDateForDisplay(row.at) },
  ...addressReportColumns({ map: true }),
];

function message(code) {
  if (code === 'ENOSPC' || code === 'EDQUOT') return TAPi18n.__('problem-no-space') + ' (' + code + ')';
  return code || TAPi18n.__('server-error');
}

Template.problemLogs.onCreated(function () {
  this.table = new ReactiveVar(null);
  this.history = new ReactiveVar(null);
  this.selected = new ReactiveVar(null);
  this.operation = new ReactiveVar(null);
  this.error = new ReactiveVar('');
  let sequence = 0, historySequence = 0;
  this.load = (page, search) => {
    const request = ++sequence;
    Meteor.call('problemReportPage', page, search, (error, result) => {
      if (this.view.isDestroyed || sequence !== request) return;
      if (error) return this.error.set(message(error.error));
      this.table.set({ ...result, rowTemplate: 'problemLogRow', searchTerm: search,
        rowCount: result.docs.length, emptyKey: 'no-results',
        docs: result.docs.map(doc => ({
          ...doc, ready: doc.state === 'ready', time: formatDateForDisplay(doc.at || doc.startedAt),
          boardBackup: doc.kind === 'board', changeBackup: doc.kind === 'changes',
          canRemove: doc.count && !doc.removed, failureText: message(doc.reason),
          sensitive: ['board', 'changes'].includes(doc.kind),
        })),
        header: [{ labelKey: 'export-card-attachment-filename', width: '36%' },
          { labelKey: 'event-datetime', width: '18%' }, { labelKey: 'admin', width: '16%' },
          { labelKey: 'actions', width: '30%' }] });
    });
  };
  this.loadHistory = (page, search) => {
    const request = ++historySequence;
    Meteor.call('problemDownloads', this.selected.get()._id, page, search, (error, result) => {
      if (this.view.isDestroyed || request !== historySequence) return;
      if (error) return this.error.set(message(error.error));
      this.history.set({ ...result, searchTerm: search, rowCount: result.docs.length, emptyKey: 'no-results',
        header: buildHeader(historyColumns), rows: buildRows(result.docs, historyColumns) });
    });
  };
  this.poll = () => Meteor.call('problemReportStatus', (error, status) => {
    if (this.view.isDestroyed) return;
    if (error) {
      this.operation.set(null);
      this.error.set(message(error.error));
      return;
    }
    const job = status.current;
    if (job?.state === 'running') {
      this.operation.set(job);
      this.timer = Meteor.setTimeout(this.poll, 750);
    } else {
      this.operation.set(null);
      if (job?.state === 'failed') this.error.set(message(job.reason));
      this.load(1, '');
    }
  });
  this.start = (action, id) => {
    if (this.operation.get()) return;
    this.operation.set({ done: 0, total: 1 });
    this.error.set('');
    Meteor.apply('boardArchiveAction', [action, id, true], { noRetry: true }, (error, result) => {
      if (this.view.isDestroyed) return;
      if (error) {
        this.operation.set(null);
        this.error.set(message(error.error));
        return;
      }
      this.operation.set(result);
      this.poll();
    });
  };
  this.load(1, '');
  if (Meteor.user()?.isAdmin) this.poll();
});
Template.problemLogs.onDestroyed(function () { Meteor.clearTimeout(this.timer); });
Template.problemLogs.helpers({
  table: () => Template.instance().table.get(),
  history: () => Template.instance().history.get(),
  selectedFile: () => Template.instance().selected.get()?.filename,
  operation: () => Template.instance().operation.get(),
  busy: () => !!Template.instance().operation.get(),
  allowPurge: () => ReactiveCache.getCurrentSetting()?.enablePermanentDelete === true,
  error: () => Template.instance().error.get(),
});
Template.problemLogs.events({
  'submit .problem-board-form'(event, t) {
    event.preventDefault();
    const id = t.find('.js-archive-board-id').value.trim();
    if (id && window.confirm(TAPi18n.__('problem-backup-board') + ' · ' + id + '?')) t.start('backup', id);
  },
  'click .js-archive-action'(event, t) {
    const action = event.currentTarget.dataset.action;
    const label = action === 'remove' ? 'problem-remove-copies' :
      action === 'recover' ? 'restore' : 'problem-restore-confirm';
    if (window.confirm([TAPi18n.__(label), this.filename, this.boardId, this.count,
      event.currentTarget.textContent].filter(Boolean).join('\n'))) t.start(action, this._id);
  },
  'click .js-purge-reports'(event, t) {
    if (t.operation.get() || !window.confirm(TAPi18n.__('delete-all') + ' · ' + TAPi18n.__('problem-all-logs') + ' (.zip)?')) return;
    t.operation.set({ done: 0, total: 1 });
    Meteor.apply('purgeProblemArchives', [true], { noRetry: true }, error => {
      if (t.view.isDestroyed) return;
      t.operation.set(null);
      t.error.set(error ? message(error.error) : '');
      t.load(1, '');
    });
  },
  'click .js-view-downloads'(event, t) {
    t.selected.set(this);
    t.history.set(null);
    t.loadHistory(1, '');
    t.find('.problem-downloads').showModal();
  },
  'click .js-close-downloads'(event, t) { t.find('.problem-downloads').close(); },
  'keydown .js-table-page-search'(event, t) {
    event.stopPropagation();
    const load = event.currentTarget.closest('dialog') ? t.loadHistory : t.load;
    if (event.key === 'Enter') load(1, event.currentTarget.value.slice(0, 120));
  },
  'click .js-table-page-prev, click .js-table-page-next'(event, t) {
    event.stopPropagation();
    const history = event.currentTarget.closest('dialog');
    const table = (history ? t.history : t.table).get();
    const prev = event.currentTarget.classList.contains('js-table-page-prev');
    if (prev ? table.hasPrev : table.hasNext) (history ? t.loadHistory : t.load)(table.page + (prev ? -1 : 1), table.searchTerm);
  },
});
