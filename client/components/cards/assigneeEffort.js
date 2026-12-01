import './assigneeEffort.jade';
import { Meteor } from 'meteor/meteor';
import { ReactiveVar } from 'meteor/reactive-var';
import { Session } from 'meteor/session';
import { TAPi18n } from '/imports/i18n';
import Boards from '/models/boards';
import Cards from '/models/cards';
const { memberCan } = require('/models/lib/boardRoleCapabilities');
const {
  assigneeEffortSettings, activeAssigneeEffort, assigneeEffortTotals, assigneeEffortFromHours,
} = require('/models/lib/assigneeEffort');

const boardAdmin = (board, userId) => (board?.members || []).some(member =>
  member.userId === userId && member.isActive !== false && member.isAdmin === true,
);
function boardSettings() {
  const boardId = Session.get('currentBoard');
  return boardId && Boards.findOne(boardId);
}

async function save(template, method, ...args) {
  template.error.set('');
  template.busy.set(true);
  try {
    await Meteor.callAsync(method, ...args);
  } catch (error) {
    template.error.set(error.reason || error.message);
  } finally {
    template.busy.set(false);
  }
}

for (const template of [Template.assigneeEffortBoardSettings, Template.assigneeEffortEditor]) {
  template.onCreated(function () {
    this.error = new ReactiveVar('');
    this.busy = new ReactiveVar(false);
  });
  template.helpers({
    error: () => Template.instance().error.get(),
    busy: () => Template.instance().busy.get(),
  });
}

Template.assigneeEffortBoardSettings.helpers({
  allowed: () => boardAdmin(boardSettings(), Meteor.userId()),
  settings: () => assigneeEffortSettings(boardSettings()?.assigneeEffortSettings),
});

Template.assigneeEffortBoardSettings.events({
  'submit .js-assignee-effort-settings'(event, template) {
    event.preventDefault();
    const board = boardSettings();
    if (!board) return;
    const { enabled, unit, writers } = event.currentTarget.elements;
    return save(template, 'assigneeEffort.settings', board._id, {
      enabled: enabled.checked, unit: unit.value, writers: writers.value,
    });
  },
});

Template.assigneeEffortEditor.helpers({
  effort() {
    const card = Cards.findOne(this.cardId);
    if (!card || card.archived || card.deletedAt) return null;
    const board = Boards.findOne(card.boardId);
    const settings = assigneeEffortSettings(board?.assigneeEffortSettings);
    if (!settings.enabled || !card.assignees?.length) return null;
    const rows = activeAssigneeEffort(card);
    const byId = new Map(rows.map(row => [row.userId, row]));
    const totals = assigneeEffortTotals(rows);
    const display = hours => assigneeEffortFromHours(hours, settings.unit);
    const userId = Meteor.userId();
    const allowed = board?.members?.some(member => member.userId === userId && member.isActive === true) &&
      memberCan(board, userId, 'write');
    return {
      unit: TAPi18n.__(settings.unit),
      estimated: display(totals.estimatedHours),
      remaining: display(totals.remainingHours),
      rows: [...new Set(card.assignees)].map(id => {
        const row = byId.get(id);
        const editable = allowed && (settings.writers === 'members' ||
          (settings.writers === 'self' ? id === userId : boardAdmin(board, userId)));
        return {
          id, editable, readOnly: !editable,
          name: Meteor.users.findOne(id)?.username || id,
          estimated: row ? display(row.estimatedHours) : '',
          remaining: row ? display(row.remainingHours) : '',
          hasValues: !!row,
        };
      }),
    };
  },
});

Template.assigneeEffortEditor.events({
  'submit .js-assignee-effort-row'(event, template) {
    event.preventDefault();
    const card = Cards.findOne(template.data.cardId);
    if (!card) return;
    const form = event.currentTarget;
    const clear = event.originalEvent?.submitter?.value === 'clear' || event.submitter?.value === 'clear';
    const values = clear ? null : {
      estimated: form.elements.estimated.valueAsNumber,
      remaining: form.elements.remaining.valueAsNumber,
    };
    return save(template, 'assigneeEffort.set', card.boardId, card._id, form.dataset.assigneeId, values);
  },
});
