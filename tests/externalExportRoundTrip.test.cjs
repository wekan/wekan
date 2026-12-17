'use strict';

// Export to other tools round-trips through WeKan's own importers
// (models/lib/externalExportFormatters.js -> externalParsers.js /
// jiraIssueExtras.js). Run: node tests/externalExportRoundTrip.test.cjs
//
// The formatters used to emit title, description, due date and labels only,
// while the importers read comments, checklists, parents, people, several
// dates and custom fields - so a board exported to Kanboard, Deck,
// OpenProject, Asana, Zenkit or Jira and imported back lost all of that.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const collected = {
  board: { title: 'Plant', labels: [{ _id: 'l1', name: 'urgent', color: 'red' }] },
  lists: [{ _id: 'L1', title: 'Doing' }, { _id: 'L2', title: 'Done' }],
  swimlanes: [{ _id: 'S1', title: 'Default' }],
  jiraEstimateMapping: null,
  items: [
    { cardId: 'P', listId: 'L1', title: 'Parent', description: 'Top', listTitle: 'Doing', swimlaneTitle: 'Default',
      labelIds: [], labels: [] },
    { cardId: 'C', listId: 'L2', title: 'Child', description: 'Do it', listTitle: 'Done', swimlaneTitle: 'Default',
      dueAt: '2026-10-10T00:00:00.000Z', startAt: '2026-10-01T00:00:00.000Z', endAt: '2026-10-09T00:00:00.000Z',
      createdAt: '2026-09-01T00:00:00.000Z', labelIds: ['l1'], labels: ['urgent'],
      owner: 'alice', assignees: ['bob'], creator: 'carol', requestedBy: 'Dave',
      parentCardId: 'P',
      comments: [{ text: 'Looks good', author: 'bob', date: '2026-09-02T00:00:00.000Z' }],
      checklists: [{ title: 'Steps', items: [{ title: 'Check valve', done: true }, { title: 'Test pump', done: false }] }],
      customFields: { Pressure: 42, Room: 'B12' } },
  ],
};

async function main() {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const parsers = await import('../models/lib/externalParsers.js');
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const child = tasks => tasks.find(t => t.title === 'Child');
  const parentRef = tasks => tasks.find(t => t.title === 'Parent').ref;

  {
    const { jiraExportDateType, openProjectExportDateType } = await import('../models/lib/exportFields.js');
    const { planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
    const time = '2028-02-29T23:15:30.123Z';
    const jira = formatters.jira({ ...collected, items: [{ ...collected.items[0],
      customFields: { Moment: time },
      customFieldTypes: { Moment: jiraExportDateType({ openProjectScalarType: 'DateTime' }) },
    }] });
    const issue = jiraIssueExtras(jira.issues[0], jira);
    assert.equal(issue.custom_fields.Moment, time);
    assert.equal(planJiraCustomFields([issue], jira).fields.find(f => f.name === 'Moment').settings.jiraDateTime, true);
    const project = formatters.openproject({ ...collected, items: [{ ...collected.items[0],
      customFields: { Day: '2028-02-29T00:00:00.000Z', Moment: time },
      customFieldTypes: { Day: openProjectExportDateType({ jiraDateOnly: true }),
        Moment: openProjectExportDateType({ jiraDateTime: true }) },
    }] });
    const task = parsers.parseOpenProject(project).tasks[0];
    assert.equal(task.custom_fields.Day, '2028-02-29');
    assert.equal(task.custom_field_types.Day, 'openProjectDate');
    assert.equal(task.custom_fields.Moment, time);
    assert.equal(task.custom_field_types.Moment, 'DateTime');
  }

  {
    const { jiraExportFieldType, openProjectExportTextType } = await import('../models/lib/exportFields.js');
    const link = { type: 'text', settings: { openProjectLink: true } };
    const url = 'https://example.test/review?a=1&b=2#notes';
    assert.equal(jiraExportFieldType(link), 'jiraUrl');
    const mixed = [url, url.padEnd(256, 'a'), null];
    const board = formatters.jira({ ...collected, items: mixed.map((value, i) => ({
      ...collected.items[0], cardId: String(i + 1), customFields: { Review: value },
      customFieldTypes: { Review: 'openProjectLink' },
    })) });
    assert.deepEqual(board.issues.map(issue => jiraIssueExtras(issue, board).custom_fields.Review), mixed);
    for (const value of [url, url.padEnd(255, 'a'), url.padEnd(256, 'a'), null]) {
      const jira = formatters.jira({ ...collected, items: [{ ...collected.items[0],
        customFields: { Review: value }, customFieldTypes: { Review: 'openProjectLink' },
      }] });
      const issue = jiraIssueExtras(jira.issues[0], jira);
      assert.equal(issue.custom_fields.Review, value);
      assert.equal(issue.custom_field_types.Review, value?.length > 255 ? 'jiraSingleLine' : 'jiraUrl');
    }
    const field = { type: 'text', settings: { jiraUrl: true } };
    const project = formatters.openproject({ ...collected, items: [{ ...collected.items[0],
      customFields: { Review: url }, customFieldTypes: { Review: openProjectExportTextType(field) },
    }] });
    const task = parsers.parseOpenProject(project).tasks[0];
    assert.equal(task.custom_fields.Review, url);
    assert.equal(task.custom_field_types.Review, 'openProjectLink');
  }

  {
    const { jiraExportFieldType, openProjectExportTextType } = await import('../models/lib/exportFields.js');
    const rich = { type: 'text', settings: { openProjectFormattable: true } };
    const plain = { type: 'text', settings: { openProjectScalarType: 'String' } };
    assert.equal(jiraExportFieldType({ type: 'text', settings: {
      openProjectFormattable: true, openProjectCommentKey: 'customComment7',
    } }), undefined);
    for (const value of ['**Ready**\n\nSecond paragraph', '', null]) {
      const customFields = { Notes: value, Summary: 'One line' };
      const jira = formatters.jira({ ...collected, items: [{ ...collected.items[0], customFields,
        customFieldTypes: { Notes: jiraExportFieldType(rich), Summary: jiraExportFieldType(plain) },
      }] });
      const issue = jiraIssueExtras(jira.issues[0], { ...jira, markdown: true });
      assert.equal(issue.custom_fields.Notes, value ?? '');
      assert.equal(issue.custom_field_types.Notes, 'jiraRichText');
      assert.equal(issue.custom_field_types.Summary, 'jiraSingleLine');
      const project = formatters.openproject({ ...collected, items: [{ ...collected.items[0], customFields,
        customFieldTypes: {
          Notes: openProjectExportTextType({ type: 'text', settings: { jiraRichText: true } }),
          Summary: openProjectExportTextType({ type: 'text', settings: { jiraSingleLine: true } }),
        },
      }] });
      const task = parsers.parseOpenProject(project).tasks[0];
      assert.equal(task.custom_fields.Notes, value);
      assert.equal(task.custom_field_types.Notes, 'openProjectFormattable');
      assert.equal(task.custom_field_types.Summary, 'String');
    }
  }

  {
    const { jiraJsonFieldNames, openProjectJsonFieldNames, openProjectExportNumberType } = await import('../models/lib/exportFields.js');
    const name = 'Jira environment';
    const custom = { _id: 'a', name, type: 'text', settings: { jiraRichText: true } };
    const native = { _id: 'z', name, type: 'text' };
    const taken = { _id: 'b', name: name + ' (2)', type: 'text' };
    for (const definitions of [[custom, taken], [native, taken, custom]]) {
      const names = jiraJsonFieldNames(definitions);
      assert.deepEqual(jiraJsonFieldNames(definitions.slice().reverse()), names);
      assert.equal(names.get('a'), name + ' (3)');
      const customFields = { [names.get('a')]: '**Custom**' };
      if (names.has('z')) customFields[names.get('z')] = 'Staging';
      const file = formatters.jira({ ...collected, items: [{ ...collected.items[0], customFields,
        customFieldTypes: { [names.get('a')]: 'jiraRichText' },
      }] });
      const issue = file.issues[0];
      assert.equal(issue.fields.environment, names.has('z') ? 'Staging' : undefined);
      const restored = jiraIssueExtras(issue, { ...file, markdown: true });
      assert.equal(restored.custom_fields[names.get('a')], '**Custom**');
      assert.equal(restored.custom_field_types[names.get('a')], 'jiraRichText');
    }
    const duration = 'OpenProject scheduled duration';
    const names = openProjectJsonFieldNames([{ ...custom, name: duration }, { ...native, name: duration }]);
    assert.equal(names.get('z'), duration);
    const file = formatters.openproject({ ...collected, items: [{ ...collected.items[0],
      customFields: { [names.get('a')]: '**Custom**', [names.get('z')]: 'P2D' },
      customFieldTypes: { [names.get('a')]: 'openProjectFormattable' },
    }] });
    assert.equal(file._embedded.elements[0].duration, 'P2D');
    assert.equal(parsers.parseOpenProject(file).tasks[0].custom_fields[names.get('a')], '**Custom**');
    const hours = 'Estimated time (hours)';
    for (const settings of [{ jiraTimeField: 'original' }, { jiraEstimateFieldId: 'customfield_10' }]) {
      const estimates = formatters.openproject({ ...collected, items: [2.5, 0, null].map((value, i) => ({
        title: 'Estimate', cardId: String(i + 1), customFields: { [hours]: value },
        customFieldTypes: { [hours]: openProjectExportNumberType(settings) },
      })) });
      assert.ok(estimates._embedded.elements.every(row => !Object.hasOwn(row, 'estimatedTime')));
      const tasks = parsers.parseOpenProject(estimates).tasks;
      assert.deepEqual(tasks.map(task => Object.values(task.custom_fields)), [[2.5], [0], [null]]);
      assert.ok(tasks.every(task => Object.values(task.custom_field_types)[0] === 'Float'));
    }
  }

  // Kanboard.
  {
    const t = child(parsers.parseKanboard(formatters.kanboard(collected)).tasks);
    assert.deepEqual([t.column_name, t.date_started, t.date_end, t.date_creation, t.owner_username, t.requested_by],
      ['Done', '2026-10-01T00:00:00.000Z', '2026-10-09T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 'alice', 'carol']);
    assert.deepEqual(t.checklists[0].items, [{ title: 'Check valve', done: true }, { title: 'Test pump', done: false }]);
    assert.deepEqual(t.comments, [{ text: 'Looks good', author: 'bob', date: '2026-09-02T00:00:00.000Z' }]);
    assert.ok(t.tags.includes('urgent'));
  }
  // Nextcloud Deck.
  {
    const t = child(parsers.parseNextcloudDeck(formatters.deck(collected)).tasks);
    assert.deepEqual([t.date_end, t.date_creation, t.owner_username, t.assignees, t.requested_by],
      ['2026-10-09T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 'alice', ['bob'], 'carol']);
    assert.deepEqual(t.comments, [{ text: 'Looks good', author: 'bob', date: '2026-09-02T00:00:00.000Z' }]);
  }
  // OpenProject.
  {
    const parsed = parsers.parseOpenProject(formatters.openproject(collected));
    const t = child(parsed.tasks);
    assert.equal(t.parent_ref, parentRef(parsed.tasks), 'the parent link survives');
    assert.deepEqual([t.date_started, t.date_creation, t.owner_username, t.assignees, t.requested_by],
      ['2026-10-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 'alice', ['bob'], 'carol']);
    assert.deepEqual(t.custom_fields, { Pressure: 42, Room: 'B12', 'OpenProject author name': 'carol', 'OpenProject source creation time': '2026-09-01T00:00:00.000Z', 'OpenProject work package status': 'Done' });
    assert.ok(t.tags.some(tag => tag.name === 'urgent' && tag.color === 'red'));
    assert.equal(t.date_end, collected.items[1].endAt);
    assert.deepEqual(t.checklists, collected.items[1].checklists);
    assert.deepEqual(t.comments, [{ text: 'Looks good', author: 'bob', date: '2026-09-02T00:00:00.000Z' }]);
  }
  {
    const input = {
      ...collected,
      board: { ...collected.board, labels: [...collected.board.labels,
        { _id: 'native', name: 'OpenProject label: External', color: '#A0BEFF' }] },
      items: [{ ...collected.items[0], labelIds: ['native'],
        labels: ['urgent', 'OpenProject label: External', 'urgent'],
        blocked: true, blockedReason: 'Waiting for review', recurrence: 'weekly', color: '#A0BEFF' }],
    };
    const output = formatters.openproject(input);
    assert.deepEqual(output._embedded.elements[0]._links.labels, [{ title: 'External' }]);
    assert.deepEqual(parsers.parseOpenProject(output).tasks[0].tags, [
      { name: 'OpenProject label: External', color: '#a0beff' }, 'urgent',
    ]);
    assert.deepEqual(parsers.parseOpenProject(output, ['dates']).tasks[0].tags, []);
    assert.deepEqual(parsers.parseOpenProject(output, ['labels'], { forSync: true }).tasks[0].tags,
      ['OpenProject label: External']);
    const [imported] = parsers.parseOpenProject(output).tasks;
    const [synced] = parsers.parseOpenProject(output, [], { forSync: true }).tasks;
    assert.equal(imported.blocked_reason, 'Waiting for review');
    assert.equal(imported.recurrence, 'weekly');
    assert.equal(imported.color, '#a0beff');
    assert.equal(synced.color, undefined);
    output._embedded.elements[0].wekanCardColor = 'unknown';
    assert.equal(parsers.parseOpenProject(output).tasks[0].color, undefined);
    assert.equal(synced.recurrence, undefined);
    assert.equal(parsers.parseOpenProject(output, ['labels']).tasks[0].recurrence, undefined);
    output._embedded.elements[0].wekanRecurrence = 'yearly';
    assert.equal(parsers.parseOpenProject(output).tasks[0].recurrence, undefined);
    assert.equal(synced.blocked, undefined);
    assert.equal(synced.blocked_reason, undefined);
  }
  {
    const input = {
      ...collected,
      board: { ...collected.board, allowsListPolicies: true, allowsSplitLists: false, personWipLimit: 3, commitmentListId: 'L1' },
      lists: [
        { _id: 'L2', title: 'Done', wipLimit: { value: 4, enabled: false, soft: true } },
        { title: 'Empty list', color: '#a0beff', cardsUseListColor: true, policy: 'Review first', split: true, wipLimit: { value: 7, enabled: true, soft: false } },
        { _id: 'L1', title: 'Doing' },
      ],
      swimlanes: [{ title: 'Engineering', color: 'green' }, { title: 'Empty lane', color: '#A0BEFF' }, { title: 'Operations' }],
      items: collected.items.map((item, index) => ({
        ...item, swimlaneTitle: index === 0 ? 'Engineering' : 'Operations', cardKind: index === 0 ? 'invalid' : 'task', splitDone: index === 1,
      })),
    };
    const output = formatters.openproject(input);
    const parsed = parsers.parseOpenProject(output);
    assert.deepEqual(parsed.columns.map(list => list.title), ['Done', 'Empty list', 'Doing']);
    assert.deepEqual(parsed.columns.map(list => list.wipLimit), input.lists.map(list => list.wipLimit));
    assert.deepEqual(parsed.columns[1], input.lists[1]);
    assert.equal(parsed.board.allowsListPolicies, true);
    assert.equal(parsed.board.allowsSplitLists, false);
    assert.equal(parsed.board.personWipLimit, 3);
    assert.equal(parsed.board.commitmentList, 'Doing');
    assert.equal(child(parsed.tasks).splitDone, true);
    assert.deepEqual(parsed.tasks.map(task => task.cardKind), [undefined, 'task']);
    assert.deepEqual(scopedExternalDocument(output).cards.map(card => card.cardKind), [undefined, 'task']);
    assert.deepEqual(parsed.tasks.map(task => task.column_name), ['Doing', 'Done']);
    assert.deepEqual(parsed.swimlanes.map(lane => lane.name), ['Engineering', 'Empty lane', 'Operations']);
    assert.deepEqual(parsed.swimlanes.map(lane => lane.color), ['green', '#a0beff', undefined]);
    assert.deepEqual(parsed.tasks.map(task => task.swimlane_name), ['Engineering', 'Operations']);
    assert.deepEqual(child(parsers.parseOpenProject(output, ['checklists']).tasks).checklists, input.items[1].checklists);
    assert.equal(child(parsers.parseOpenProject(output, ['labels']).tasks).checklists, undefined);
    assert.equal(child(parsers.parseOpenProject(output, [], { forSync: true }).tasks).checklists, undefined);
    const checklists = [{ title: 'Steps', items: [{ title: 'Verify', done: true, due: '2026-10-10T00:00:00.000Z', assignee: 'alice' }] }];
    const detailed = formatters.openproject({ ...input, items: [{ ...input.items[1], checklists }] });
    const [full] = parsers.parseOpenProject(detailed).tasks;
    const [selected] = parsers.parseOpenProject(detailed, ['checklists', 'dates']).tasks;
    assert.deepEqual(full.checklists, checklists);
    assert.deepEqual(selected.checklists[0].items, [{ title: 'Verify', done: true, due: '2026-10-10T00:00:00.000Z' }]);
    const { importedChecklists } = await import('../models/lib/importedTaskPlan.js');
    assert.deepEqual(importedChecklists(full.checklists, { alice: 'member-id' })[0].items, [{
      title: 'Verify', isFinished: true, dueAt: new Date('2026-10-10T00:00:00.000Z'), assigneeId: 'member-id', sort: 0,
    }]);
    const scoped = formatters.openproject({ ...input, scoped: true, items: [input.items[1]] });
    assert.equal(scoped.wekanLists, undefined);
    assert.equal(scoped.wekanListLimits, undefined);
    assert.equal(scoped.wekanListColors, undefined);
    assert.equal(scoped.wekanPersonWipLimit, undefined);
    assert.equal(scoped.wekanCommitmentList, undefined);
    assert.deepEqual(parsers.parseOpenProject(scoped).columns, [{ title: 'Done' }]);
    assert.equal(scoped.wekanSwimlanes, undefined);
    assert.deepEqual(parsers.parseOpenProject(scoped).swimlanes, [{ name: 'Operations' }]);
    const emptyList = formatters.openproject({
      ...input, scoped: true, items: [], scopedList: input.lists[1],
    });
    assert.deepEqual(parsers.parseOpenProject(emptyList).columns, [input.lists[1]]);
    assert.equal(emptyList.wekanSwimlanes, undefined);
    const emptyLane = formatters.openproject({
      ...input, scoped: true, items: [], scopedSwimlane: input.swimlanes[1],
    });
    assert.deepEqual(parsers.parseOpenProject(emptyLane).swimlanes, [{ name: 'Empty lane', color: '#a0beff' }]);
    assert.equal(emptyLane.wekanLists, undefined);
    const synced = parsers.parseOpenProject(output, [], { forSync: true });
    assert.deepEqual(synced.columns.map(list => list.title), ['Doing', 'Done']);
    assert.deepEqual(synced.swimlanes, [{ name: 'Default' }]);
    assert.equal(child(synced.tasks).splitDone, undefined);
    assert.equal(child(synced.tasks).cardKind, undefined);
    assert.equal(synced.board.personWipLimit, undefined);
    assert.equal(synced.board.commitmentList, undefined);
  }
  {
    const receivedAt = '2028-01-02T03:04:05.000Z';
    const reminderAt = '2028-02-02T03:04:05.000Z';
    const output = formatters.openproject({
      ...collected, items: [{ ...collected.items[0], receivedAt, reminderAt }],
    });
    const [task] = parsers.parseOpenProject(output, ['dates']).tasks;
    assert.equal(task.date_received, receivedAt);
    assert.equal(task.date_reminder, reminderAt);
    assert.equal(parsers.parseOpenProject(output, ['labels']).tasks[0].date_reminder, undefined);
    assert.equal(parsers.parseOpenProject(output, [], { forSync: true }).tasks[0].date_received, undefined);
    output._embedded.elements[0].wekanReminderAt = '2028-02-31T03:04:05.000Z';
    assert.equal(parsers.parseOpenProject(output).tasks[0].date_reminder, undefined);
  }
  {
    const input = {
      ...collected, items: [],
      openProjectBoardLabels: [{ name: 'Unused', color: '#A0BEFF' }, { name: 'Review', color: 'green' }],
      board: { ...collected.board, color: 'clearblue', customThemeColors: ['#a0beff', '#112233'] },
      portableAnnouncement: { body: 'Review at noon', enabled: false, updatedAt: '2028-01-02T03:04:05.000Z' },
    };
    const output = formatters.openproject(input);
    assert.deepEqual(parsers.parseOpenProject(output).boardLabels,
      [{ name: 'Unused', color: '#a0beff' }, { name: 'Review', color: 'green' }]);
    assert.equal(parsers.parseOpenProject(output, ['dates']).boardLabels, undefined);
    assert.equal(parsers.parseOpenProject(output, [], { forSync: true }).boardLabels, undefined);
    assert.equal(formatters.openproject({ ...input, scoped: true }).wekanBoardLabels, undefined);
    assert.deepEqual(parsers.parseOpenProject(output).board, {
      name: 'Plant', color: 'clearblue', customThemeColors: ['#a0beff', '#112233'],
      announcement: input.portableAnnouncement,
    });
    assert.equal(formatters.openproject({ ...input, scoped: true }).wekanBoardTheme, undefined);
    assert.equal(parsers.parseOpenProject(output, [], { forSync: true }).board.color, undefined);
    assert.equal(formatters.openproject({ ...input, scoped: true }).wekanAnnouncement, undefined);
    assert.equal(parsers.parseOpenProject(output, ['dates']).board.announcement, undefined);
    assert.equal(parsers.parseOpenProject(output, [], { forSync: true }).board.announcement, undefined);
    output.wekanAnnouncement = { body: 'a'.repeat(2001), enabled: true };
    assert.equal(parsers.parseOpenProject(output).board.announcement, undefined);
    output.wekanBoardTheme.customColors = ['#a0beff', 'invalid'];
    assert.equal(parsers.parseOpenProject(output).board.customThemeColors, undefined);
    output.wekanBoardTheme.color = 'invalid';
    assert.equal(parsers.parseOpenProject(output).board.color, undefined);
  }
  {
    const input = {
      ...collected, items: [{ ...collected.items[0], comments: [
        { id: 'reply', parentId: 'original', text: 'Reply' },
        { id: 'original', text: 'Original', reactions: [{ emoji: '👍', authors: ['alice'] }] },
      ] }],
    };
    const output = formatters.openproject(input);
    const { importedComment, threadImportedComments } = await import('../models/lib/importedTaskPlan.js');
    const [task] = parsers.parseOpenProject(output).tasks;
    assert.deepEqual(threadImportedComments(task.comments.map(note => importedComment(note))).map(note => [note.text, note.parentIndex]),
      [['Original', undefined], ['Reply', 0]]);
    assert.ok(parsers.parseOpenProject(output, [], { forSync: true }).tasks[0].comments.every(note => !note.reply_to));
    assert.deepEqual(importedComment(task.comments[0], { alice: 'member-id' }).reactions,
      [{ reactionCodepoint: '&#128077;', userIds: ['member-id'] }]);
    assert.equal(parsers.parseOpenProject(output, ['comments']).tasks[0].comments[0].reactions, undefined);
    assert.equal(parsers.parseOpenProject(output, [], { forSync: true }).tasks[0].comments[0].reactions, undefined);
  }
  {
    const output = formatters.openproject({
      ...collected, portableDropdownCatalogs: [{ name: 'Team', type: 'dropdown', options: ['Future', 'Active'] }],
      items: [{ ...collected.items[0], customFields: { Team: 'Active' }, customFieldTypes: { Team: 'dropdown' } }],
    });
    const parsed = parsers.parseOpenProject(output);
    const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
    const plan = planImportedCustomFields(parsed.tasks, parsed.portableDropdownCatalogs);
    assert.deepEqual(plan.fields.find(field => field.name === 'Team').settings.dropdownItems,
      [{ _id: '1', name: 'Future' }, { _id: '2', name: 'Active' }]);
    assert.deepEqual(importedCustomFieldValues(parsed.tasks[0], plan.fields).find(field => field.name === 'Team'),
      { name: 'Team', value: '2' });
    assert.equal(parsers.parseOpenProject(output, ['dates']).portableDropdownCatalogs, undefined);
    assert.equal(parsers.parseOpenProject(output, [], { forSync: true }).portableDropdownCatalogs, undefined);
  }
  {
    const linked = { title: 'Linked', href: '/api/v3/custom_options/10' };
    const { exportDropdownOptions, openProjectSelectedOptions } = await import('../models/lib/exportFields.js');
    const local = { _id: 'a', name: 'Local' };
    const remote = { _id: 'b', name: linked.title, openProjectHref: linked.href };
    const index = dropdownItems => exportDropdownOptions({ settings: { dropdownItems } });
    const options = index([local, remote]);
    const select = ids => openProjectSelectedOptions(options, 'dropdownMultiSelect', ids);
    assert.equal(index([local, { ...remote, _id: 'a' }]), undefined);
    for (const invalid of [['b', 'deleted'], ['a', 'a'], 'a', null]) assert.equal(select(invalid), undefined);
    assert.equal(openProjectSelectedOptions(options, 'dropdown', 'deleted'), undefined);
    assert.deepEqual(openProjectSelectedOptions(options, 'dropdown', ''), []);
    assert.deepEqual(select([]), []);
    const selected = select(['b', 'a']);
    assert.deepEqual(selected, [remote, local]);
    const catalog = [{ name: 'Team', type: 'dropdownMultiSelect', options: [
      'Local', linked, { title: 'Other', href: '/api/v3/custom_options/11' },
    ] }];
    const output = formatters.openproject({
      ...collected, portableDropdownCatalogs: catalog,
      items: [{ ...collected.items[0], customFields: { Team: selected.map(item => item.name) },
        customFieldTypes: { Team: 'dropdownMultiSelect' },
        openProjectChoiceLinks: { Team: selected.map(item => ({ title: item.name, href: item.openProjectHref })) } }],
    });
    const parsed = parsers.parseOpenProject(output);
    const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
    const plan = planImportedCustomFields(parsed.tasks, parsed.portableDropdownCatalogs, { allowLinkedCatalogs: true });
    assert.deepEqual(plan.fields.find(field => field.name === 'Team').settings.dropdownItems, [
      { _id: '1', name: 'Local' },
      { _id: '2', name: 'Linked', openProjectHref: '/api/v3/custom_options/10' },
      { _id: '3', name: 'Other', openProjectHref: '/api/v3/custom_options/11' },
    ]);
    assert.deepEqual(importedCustomFieldValues(parsed.tasks[0], plan.fields).find(field => field.name === 'Team'),
      { name: 'Team', value: ['2', '1'] });
  }
  {
    for (const estimate of [0, 5, 2.5, '5']) {
      const input = { ...collected, items: [{ ...collected.items[0], customFields: { 'Story points': estimate } }] };
      const output = formatters.openproject(input);
      const [workPackage] = output._embedded.elements;
      if (Number.isInteger(estimate)) {
        assert.equal(workPackage.storyPoints, estimate);
        assert.equal(parsers.parseOpenProject(output).tasks[0].custom_fields['Story points'], estimate);
      } else {
        assert.equal(Object.hasOwn(workPackage, 'storyPoints'), false);
        assert.equal(workPackage.customField1, estimate);
      }
    }
  }
  // GitLab (#2698).
  {
    const t = child(parsers.parseGitlab(formatters.gitlab(collected)).tasks);
    assert.deepEqual([t.column_name, t.date_end, t.date_creation, t.owner_username, t.assignees, t.requested_by],
      ['Closed', '2026-10-09T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 'alice', ['bob'], 'carol']);
    assert.deepEqual(t.comments, [{ text: 'Looks good', author: 'bob', authorName: undefined, date: '2026-09-02T00:00:00.000Z' }]);
    assert.equal(t.description, 'Do it', 'no source line is invented on a round trip');
    assert.ok(t.tags.includes('urgent'));
  }
  // Asana.
  {
    const parsed = parsers.parseAsana(formatters.asana(collected));
    const t = child(parsed.tasks);
    assert.equal(t.parent_ref, parentRef(parsed.tasks));
    assert.deepEqual([t.date_started, t.date_end, t.date_creation, t.owner_username],
      ['2026-10-01T00:00:00.000Z', '2026-10-09T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 'alice']);
    assert.deepEqual(t.custom_fields, { Pressure: 42, Room: 'B12' });
    assert.deepEqual(t.checklists[0].items, [{ title: 'Check valve', done: true }, { title: 'Test pump', done: false }]);
    assert.deepEqual(t.comments, [{ text: 'Looks good', author: 'bob', date: '2026-09-02T00:00:00.000Z' }]);
  }
  // Zenkit (adapter shape): and no key of ours is reported as unrecognized.
  {
    const parsed = parsers.parseZenkit(formatters.zenkit(collected));
    const t = child(parsed.tasks);
    assert.deepEqual(parsed.unsupported, []);
    assert.equal(t.parent_ref, parentRef(parsed.tasks));
    assert.deepEqual([t.date_started, t.date_creation, t.owner_username, t.assignees],
      ['2026-10-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z', 'alice', ['bob']]);
    assert.deepEqual(t.custom_fields, { Pressure: 42, Room: 'B12' });
    assert.deepEqual(t.checklists, [{ title: 'Steps', items: [{ title: 'Check valve', done: true }, { title: 'Test pump', done: false }] }]);
    assert.deepEqual(t.comments.map(c => c.text), ['Looks good']);
  }
  // Jira.
  {
    const input = {
      ...collected,
      board: { ...collected.board, commitmentListId: 'L1', personWipLimit: 3, color: 'clearblue', customThemeColors: ['#a0beff', '#112233'] },
      portableAnnouncement: { body: 'Review at noon', enabled: true },
      lists: [{ title: 'Done' }, { title: 'Empty list', color: 'green', cardsUseListColor: true, wipLimit: { value: 5, enabled: false, soft: true }, policy: 'Review first', split: true }, { _id: 'L1', title: 'Doing' }],
      jiraListCategories: [{ title: 'Empty list', category: 'todo' }, { title: 'Doing', category: 'doing' }],
      jiraLabelColors: [{ name: 'urgent', color: '#A0BEFF' }, { name: 'ignored', color: 'unknown' }],
      swimlanes: [{ title: 'Engineering' }, { title: 'Empty lane', color: '#A0BEFF' }, { title: 'Operations' }],
      items: collected.items.map((item, index) => ({ ...item, swimlaneTitle: index === 0 ? 'Engineering' : 'Operations' })),
    };
    const exported = formatters.jira(input);
    assert.deepEqual(exported.wekanSwimlanes, ['Engineering', 'Empty lane', 'Operations']);
    assert.deepEqual(exported.wekanLists, ['Done', 'Empty list', 'Doing']);
    assert.equal(exported.wekanCommitmentList, 'Doing');
    assert.equal(exported.wekanPersonWipLimit, 3);
    const { importedBoardAppearance } = await import('../models/lib/importedTaskPlan.js');
    assert.deepEqual(importedBoardAppearance(exported, true), {
      color: 'clearblue', customThemeColors: ['#a0beff', '#112233'], announcement: input.portableAnnouncement,
    });
    assert.equal(importedBoardAppearance(exported, false).announcement, undefined);
    const scopedFlow = formatters.jira({ ...input, scoped: true });
    assert.equal(scopedFlow.wekanCommitmentList, undefined);
    assert.equal(scopedFlow.wekanPersonWipLimit, undefined);
    assert.equal(scopedFlow.wekanBoardTheme, undefined);
    assert.equal(scopedFlow.wekanAnnouncement, undefined);
    const ambiguous = formatters.jira({ ...input, lists: [...input.lists, { _id: 'L3', title: 'Doing' }] });
    assert.equal(ambiguous.wekanCommitmentList, undefined);
    const { jiraPortableLabelColors } = await import('../models/lib/jiraIssueExtras.js');
    assert.deepEqual([...jiraPortableLabelColors(exported)], [['urgent', '#a0beff']]);
    assert.deepEqual([...jiraPortableLabelColors({ ...exported, wekanTextFormat: undefined })], []);
    const titled = formatters.jira({
      ...input, items: [{ ...input.items[0], customFields: { 'Jira source status': 'Review' } }],
    });
    assert.equal(titled.issues[0].fields.status.name, 'Review');
    assert.equal(parsers.parseJira(titled).tasks[0].column_name, 'Doing');
    assert.equal(parsers.parseJira(titled, { forSync: true }).tasks[0].column_name, 'Review');
    assert.equal(formatters.jira({ ...input, scoped: true }).wekanLists, undefined);
    const { jiraScrumListCategories } = await import('../models/lib/jiraScrumMetadata.js');
    const mixed = ['new', 'done', 'new'].map(key => ({
      wekanListName: 'Doing', fields: { status: { name: key, statusCategory: { key } } },
    }));
    assert.equal(jiraScrumListCategories(mixed, true).has('Doing'), false);
    assert.deepEqual([...jiraScrumListCategories(mixed, true, exported.wekanListCategories)],
      [['Empty list', 'todo'], ['Doing', 'doing']]);
    assert.deepEqual([...jiraScrumListCategories([mixed[0]], true, [{ title: 'Doing', category: null }])], []);
    assert.equal(formatters.jira({ ...input, scoped: true }).wekanListCategories, undefined);
    const emptyScope = formatters.jira({
      ...input, scoped: true, items: [], scopedList: input.lists[1], scopedSwimlane: input.swimlanes[1],
      jiraListCategories: [{ title: 'Empty list', category: 'todo' }],
    });
    assert.deepEqual(emptyScope.issues, []);
    assert.deepEqual(emptyScope.wekanLists, ['Empty list']);
    assert.deepEqual(emptyScope.wekanSwimlanes, ['Empty lane']);
    assert.deepEqual(emptyScope.wekanListColors, [{ title: 'Empty list', color: 'green', cardsUseListColor: true }]);
    const { importedListFlow } = await import('../models/lib/importedTaskPlan.js');
    assert.deepEqual(importedListFlow(emptyScope.wekanListFlow).get('Empty list'), { split: true, policy: 'Review first' });
    const { importedListLimits } = await import('../models/lib/importedTaskPlan.js');
    assert.deepEqual(importedListLimits(emptyScope.wekanListLimits).get('Empty list').wipLimit, {
      value: 5, enabled: false, soft: true,
    });
    assert.equal(formatters.jira({ ...input, scoped: true }).wekanListLimits, undefined);
    const { importedContainerColors } = await import('../models/lib/importedTaskPlan.js');
    assert.deepEqual([...importedContainerColors(emptyScope.wekanSwimlaneColors, [])], [['Empty lane', { color: '#a0beff' }]]);
    assert.equal(formatters.jira({ ...input, scoped: true }).wekanListColors, undefined);
    assert.deepEqual(emptyScope.wekanListCategories, [{ title: 'Empty list', category: 'todo' }]);
    assert.deepEqual(parsers.parseJira(exported).tasks.map(task => task.swimlane_name), ['Engineering', 'Operations']);
    assert.deepEqual(parsers.parseJira(exported).tasks.map(task => task.title), ['Parent', 'Child']);
    const dropdownExport = formatters.jira({ ...input,
      portableDropdownCatalogs: [{ name: 'Team', type: 'dropdown', options: ['Future', 'Active'] }],
      items: [{ ...input.items[0], customFields: { Team: 'Active' }, customFieldTypes: { Team: 'dropdown' } }],
    });
    const { planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
    const dropdownTask = jiraIssueExtras(dropdownExport.issues[0], dropdownExport);
    const planned = planJiraCustomFields([dropdownTask], dropdownExport);
    assert.deepEqual(planned.fields.find(field => field.name === 'Team').settings.dropdownItems,
      [{ _id: '1', name: 'Future' }, { _id: '2', name: 'Active' }]);
    const unusedCatalog = planJiraCustomFields([], dropdownExport);
    assert.equal(unusedCatalog.fields[0].name, 'Team');
    const { importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
    assert.deepEqual(importedCustomFieldValues(dropdownTask, planned.fields).find(field => field.name === 'Team'),
      { name: 'Team', value: '2' });
    const linked = formatters.jira({ ...input, items: [
      { ...input.items[0], dependencies: [{ cardId: 'C', type: 'fixes' }] },
      { ...input.items[1], dependencies: [{ cardId: 'P', type: 'is-fixed-by' }, { cardId: 'outside', type: 'fixes' }] },
    ] });
    const { jiraIssueDependency } = await import('../models/lib/jiraIssueDependencies.js');
    assert.deepEqual(linked.issues.map(issue => issue.fields.issuelinks.map(link => jiraIssueDependency(link))), [
      [{ ref: linked.issues[1].key, type: 'fixes' }],
      [{ ref: linked.issues[0].key, type: 'is-fixed-by' }],
    ]);
    const reexported = formatters.jira({
      ...input, items: input.items.map((item, index) => ({ ...item, title: parsers.parseJira(exported).tasks[index].title })),
    });
    assert.deepEqual(parsers.parseJira(reexported).tasks.map(task => task.title), ['Parent', 'Child']);
    assert.equal(parsers.parseJira({ issues: [{ key: 'DEMO-1', fields: { summary: 'Native title' } }] }).tasks[0].title,
      '[DEMO-1] Native title');
    assert.deepEqual(parsers.parseJira(exported, { forSync: true }).tasks.map(task => task.swimlane_name), ['Default', 'Default']);
    assert.equal(formatters.jira({ ...input, scoped: true }).wekanSwimlanes, undefined);
    const issue = exported.issues.find(i => i.fields.summary === 'Child');
    const parentKey = exported.issues.find(i => i.fields.summary === 'Parent').key;
    const extras = jiraIssueExtras(issue, { names: exported.names, importedKeys: new Set(exported.issues.map(i => i.key)) });
    assert.equal(extras.parentKey, parentKey);
    assert.deepEqual(extras.custom_fields, {
      Pressure: 42, Room: 'B12', 'Jira source creation time': '2026-09-01T00:00:00.000Z', 'Jira source status': 'Done',
      'Jira resolution timestamp': collected.items[1].endAt,
    });
    assert.deepEqual(extras.checklists[0].items, [{ title: 'Check valve', done: true }, { title: 'Test pump', done: false }]);
    const checklists = [...collected.items[1].checklists, {
      title: 'Closeout', items: [{ title: 'Sign off', done: false, due: '2028-01-02T03:04:05.000Z', assignee: 'reviewer' }],
    }];
    const portable = formatters.jira({ ...collected, items: [{
      ...collected.items[1], checklists, color: '#A0BEFF', blocked: true, blockedReason: 'Waiting for review',
      dueComplete: false, splitDone: true, cardKind: 'story',
      receivedAt: '2028-01-03T03:04:05.000Z', reminderAt: '2028-02-31T03:04:05.000Z', recurrence: 'weekly',
    }] });
    const [withChecklists] = portable.issues;
    assert.equal(withChecklists.fields.subtasks.length, 3);
    assert.equal(withChecklists.fields.resolutiondate, collected.items[1].endAt);
    const appearance = jiraIssueExtras(withChecklists, { markdown: true });
    assert.equal(appearance.color, '#a0beff');
    assert.equal(appearance.blocked, true);
    assert.equal(appearance.blocked_reason, 'Waiting for review');
    assert.deepEqual(appearance.cardDates, {
      startAt: collected.items[1].startAt, endAt: collected.items[1].endAt, receivedAt: '2028-01-03T03:04:05.000Z',
    });
    assert.equal(appearance.recurrence, 'weekly');
    assert.equal(appearance.dueComplete, false);
    assert.equal(appearance.splitDone, true);
    assert.equal(appearance.cardKind, 'story');
    assert.equal(scopedExternalDocument(portable).cards[0].cardKind, 'story');
    assert.equal(jiraIssueExtras(withChecklists).cardKind, undefined);
    assert.equal(jiraIssueExtras(withChecklists).splitDone, undefined);
    assert.equal(jiraIssueExtras(withChecklists, { markdown: true, includeDates: false }).dueComplete, undefined);
    assert.equal(jiraIssueExtras(withChecklists).dueComplete, undefined);
    const [withoutDueDate] = formatters.jira({ ...collected, items: [{ ...collected.items[0], dueComplete: true }] }).issues;
    assert.equal(withoutDueDate.fields.duedate, undefined);
    assert.equal(jiraIssueExtras(withoutDueDate, { markdown: true }).dueComplete, true);
    assert.equal(jiraIssueExtras(withChecklists, { markdown: true, includeDates: false }).cardDates, undefined);
    assert.equal(jiraIssueExtras(withChecklists).recurrence, undefined);
    assert.equal(jiraIssueExtras(withChecklists).color, undefined);
    assert.equal(jiraIssueExtras(withChecklists).blocked, undefined);
    assert.deepEqual(jiraIssueExtras(withChecklists, { markdown: true, includePeopleReferences: true }).checklists, checklists);
    const limited = jiraIssueExtras(withChecklists, { markdown: true, includeDates: false });
    assert.deepEqual(limited.checklists[1].items, [{ title: 'Sign off', done: false }]);
    const { jiraGetMembersToMap } = await import('../models/lib/jiraMembersMapper.js');
    assert.ok(jiraGetMembersToMap(portable).some(person => person.id === 'reviewer'));
    assert.equal(jiraIssueExtras(withChecklists).checklists[0].title, 'Sub-tasks');
    withChecklists.wekanChecklists = [null];
    assert.equal(jiraIssueExtras(withChecklists, { markdown: true }).checklists[0].title, 'Sub-tasks');
    assert.deepEqual(extras.comments.map(c => [c.text, c.author, c.date]), [['Looks good', 'bob', '2026-09-02T00:00:00.000Z']]);
    const [thread] = formatters.jira({ ...input, items: [{ ...input.items[1], comments: [
      { id: 'reply', parentId: 'original', text: 'Reply', date: '2026-09-02T00:00:01.000Z' },
      { id: 'original', text: 'Original', date: '2026-09-02T00:00:00.000Z', reactions: [{ emoji: '👍', authors: ['alice'] }] },
    ] }] }).issues;
    const { importedComment, threadImportedComments } = await import('../models/lib/importedTaskPlan.js');
    const notes = jiraIssueExtras(thread, { markdown: true }).comments;
    assert.deepEqual(threadImportedComments(notes.map(note => importedComment(note))).map(note => [note.text, note.parentIndex]),
      [['Original', undefined], ['Reply', 0]]);
    assert.equal(jiraIssueExtras(thread).comments[1].reply_to, undefined);
    assert.equal(notes[0].reactions, undefined);
    const withReactions = jiraIssueExtras(thread, { markdown: true, includePeopleReferences: true }).comments;
    assert.deepEqual(importedComment(withReactions[0], { alice: 'member-id' }).reactions,
      [{ reactionCodepoint: '&#128077;', userIds: ['member-id'] }]);
    assert.deepEqual([issue.fields.created, issue.fields.assignee.name, issue.fields.reporter.displayName],
      ['2026-09-01T00:00:00.000Z', 'alice', 'Dave']);
  }
  console.log('  ok - Kanboard, Deck, OpenProject, Asana, Zenkit and Jira exports import back with their extras');

  // Negative: an item with none of the extras emits none of their keys, so
  // an export without comments or people says nothing about them.
  const bare = { ...collected, items: [collected.items[0]] };
  {
    const input = {
      ...collected,
      jiraProjectIdentity: { priorities: [{ id: '2', name: 'High' }] },
      items: collected.items.map(item => ({ ...item, labels: ['priority:High', 'urgent'] })),
    };
    const [issue] = formatters.jira(input).issues;
    assert.deepEqual(issue.fields.priority, { id: '2', name: 'High' });
    assert.ok(jiraIssueExtras(issue).tags.includes('priority:High'));
    assert.deepEqual(issue.fields.labels, ['urgent']);
    const [withoutCatalog] = formatters.jira({ ...input, jiraProjectIdentity: undefined }).issues;
    assert.deepEqual(withoutCatalog.fields.priority, { name: 'High' });
    const scoped = formatters.jira({
      ...input,
      scoped: true,
      board: { ...input.board, jiraProjectIdentity: input.jiraProjectIdentity },
      jiraProjectIdentity: undefined,
    });
    assert.equal(scoped.board.projectIdentity, undefined);
    assert.deepEqual(scoped.issues[0].fields.priority, { id: '2', name: 'High' });
    input.items[0].labels.push('priority:Low');
    const [ambiguous] = formatters.jira(input).issues;
    assert.equal(ambiguous.fields.priority, undefined);
    assert.deepEqual(ambiguous.fields.labels, ['priority:High', 'urgent', 'priority:Low']);
  }

  {
    const input = {
      ...collected,
      jiraProjectComponents: [{ id: '42', name: 'Platform' }, { id: '43', name: 'Frontend' }],
      items: [{ ...collected.items[0], labels: [
        'Platform', 'component:Platform', 'component:UI', 'Legacy', 'component:Legacy', 'Frontend',
      ] }],
    };
    const [issue] = formatters.jira(input).issues;
    assert.deepEqual(issue.fields.components, [{ name: 'Platform', id: '42' }, { name: 'Legacy' }]);
    assert.deepEqual(issue.fields.labels, ['component:UI', 'Frontend']);
    assert.deepEqual(jiraIssueExtras(issue).tags, ['Platform', 'component:Platform', 'Legacy', 'component:Legacy']);
  }

  {
    const input = {
      ...collected,
      jiraProjectVersions: [{ name: '2.0', id: '42' }],
      items: [{ ...collected.items[0], labels: ['version:2.0', 'version:2.0', 'affects:1.0', 'urgent'] }],
    };
    const [labelOnly] = formatters.jira(input).issues;
    assert.deepEqual(labelOnly.fields.fixVersions, [{ name: '2.0' }]);
    assert.deepEqual(labelOnly.fields.labels, ['urgent']);
    assert.deepEqual(jiraIssueExtras(labelOnly).tags, ['version:2.0', 'affects:1.0']);
    const release = { name: '3.0', id: '43', released: true };
    input.items[0].jiraScrum = { fixVersions: [release] };
    input.items[0].labels = ['version:2.0', 'version:3.0'];
    const [assigned] = formatters.jira(input).issues;
    assert.deepEqual(assigned.fields.fixVersions, [release]);
    assert.deepEqual(assigned.fields.labels, ['version:2.0']);
  }

  {
    const input = {
      ...collected,
      scoped: true,
      jiraVersionCatalog: [
        { name: '1.0', id: '42' },
        { name: 'Shared', id: '43' },
        { name: 'Shared', id: '44' },
        { name: 'Local', id: 'wekan-release' },
      ],
      items: [{ ...collected.items[0], labels: [
        'affects:1.0', 'affects:1.0', 'affects:Shared', 'affects:Local', 'affects:Unknown', 'affects:',
      ] }],
    };
    const output = formatters.jira(input);
    assert.equal(output.jiraProjectVersions, undefined);
    const [issue] = output.issues;
    assert.deepEqual(issue.fields.versions, [
      { name: '1.0', id: '42' }, { name: 'Shared' }, { name: 'Local' }, { name: 'Unknown' },
    ]);
    assert.deepEqual(issue.fields.labels, ['affects:']);
    assert.deepEqual(jiraIssueExtras(issue).tags, [
      'affects:1.0', 'affects:Shared', 'affects:Local', 'affects:Unknown',
    ]);
  }

  {
    const input = {
      ...collected, items: [],
      portableFieldDefinitions: [
        { name: 'Owner notes', type: 'text' }, { name: 'Reviewed', type: 'checkbox' },
        { name: 'Effort', type: 'number', sort: 0, showSumAtTopOfList: true, cardKinds: ['story', 'invalid', 'story'] },
        { name: 'Requested on', type: 'date', sort: '1' },
        { name: 'Unconfigured options', type: 'dropdown', showOnCard: true },
      ],
    };
    const { planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
    const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
    const jira = formatters.jira(input);
    const expected = [
      { name: 'Owner notes', type: 'text' }, { name: 'Reviewed', type: 'checkbox' },
      { name: 'Effort', type: 'number', display: { showSumAtTopOfList: true, sort: 0, cardKinds: ['story'] } },
      { name: 'Requested on', type: 'date' },
      { name: 'Unconfigured options', type: 'dropdown', settings: { dropdownItems: [] }, display: { showOnCard: true } },
    ];
    assert.deepEqual(planJiraCustomFields([], jira).fields, expected);
    const openProject = formatters.openproject(input);
    const parsed = parsers.parseOpenProject(openProject);
    assert.deepEqual(planImportedCustomFields(parsed.tasks, undefined, { fieldDefinitions: parsed.portableFieldDefinitions }).fields,
      expected);
    assert.equal(parsers.parseOpenProject(openProject, ['dates']).portableFieldDefinitions, undefined);
    assert.equal(formatters.jira({ ...input, scoped: true }).wekanCustomFieldDefinitions, undefined);
    assert.equal(formatters.openproject({ ...input, scoped: true }).wekanCustomFieldDefinitions, undefined);
  }

  {
    const { planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
    const { jiraPortableFieldType } = await import('../models/lib/jiraCustomFieldTypes.js');
    const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
    const definitions = [
      { name: 'Targets', type: 'dropdownMultiSelect', settings: { jiraLabels: true } },
      { name: 'Unconfigured labels', type: 'dropdownMultiSelect', settings: { jiraLabels: true } },
      { name: 'Reference', type: 'text', settings: { jiraUrl: true } },
      { name: 'Review day', type: 'date', settings: { jiraDateOnly: true } },
      { name: 'Review time', type: 'date', settings: { jiraDateTime: true } },
    ];
    const portableFieldDefinitions = definitions.map(field => ({
      name: field.name, type: field.type, jiraFieldType: jiraPortableFieldType(field),
    }));
    const doc = formatters.jira({
      ...collected, items: [], portableFieldDefinitions,
      portableDropdownCatalogs: [{ name: 'Targets', type: 'dropdownMultiSelect', options: ['desktop'] }],
    });
    const { fields } = planJiraCustomFields([], doc);
    assert.deepEqual(fields, [
      { ...definitions[0], settings: { jiraLabels: true, dropdownItems: [{ _id: '1', name: 'desktop' }] } },
      { ...definitions[1], settings: { jiraLabels: true, dropdownItems: [] } },
      ...definitions.slice(2),
    ]);
    assert.ok(planImportedCustomFields([], doc.wekanDropdownCatalogs, { fieldDefinitions: portableFieldDefinitions })
      .fields.every(field => jiraPortableFieldType(field) === undefined));
    assert.deepEqual(planJiraCustomFields([], {
      ...doc, wekanCustomFieldDefinitions: [{ name: 'Wrong type', type: 'checkbox', jiraFieldType: 'jiraUrl' }],
    }).fields.find(field => field.name === 'Wrong type'), { name: 'Wrong type', type: 'checkbox' });
  }

  {
    const input = {
      ...collected, items: [{ ...collected.items[0], customFields: { Reviewed: false } }],
      portableFieldDefinitions: [{ name: 'Reviewed', type: 'checkbox', showOnCard: true,
        automaticallyOnCard: false, alwaysOnCard: true, showLabelOnMiniCard: true, adminOnly: true }],
    };
    const { planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
    const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
    const jira = formatters.jira(input);
    const issue = jiraIssueExtras(jira.issues[0], jira);
    const project = parsers.parseOpenProject(formatters.openproject(input));
    const plans = [planJiraCustomFields([issue], jira),
      planImportedCustomFields(project.tasks, undefined, { fieldDefinitions: project.portableFieldDefinitions })];
    for (const { fields } of plans) {
      assert.deepEqual(fields.find(field => field.name === 'Reviewed').display, {
        showOnCard: true, automaticallyOnCard: false, alwaysOnCard: true, showLabelOnMiniCard: true,
      });
    }
  }

  {
    const { planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
    const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
    const input = {
      ...collected, items: [{ ...collected.items[0], customFields: { Budget: 0, Cost: -12.75, Invalid: 40 },
        customFieldTypes: { Budget: 'currency', Cost: 'currency' } }],
      portableFieldDefinitions: [
        { name: 'Budget', type: 'currency', currencyCode: 'EUR', showOnCard: true },
        { name: 'Cost', type: 'currency', currencyCode: 'USD' },
        { name: 'Unused currency', type: 'currency', currencyCode: 'JPY' },
        { name: 'Invalid', type: 'currency', currencyCode: 'bad code' },
      ],
    };
    const jira = formatters.jira(input);
    const issue = jiraIssueExtras(jira.issues[0], jira);
    const project = parsers.parseOpenProject(formatters.openproject(input));
    const plans = [[issue, planJiraCustomFields([issue], jira)],
      [project.tasks[0], planImportedCustomFields(project.tasks, undefined, { fieldDefinitions: project.portableFieldDefinitions })]];
    for (const [task, { fields }] of plans) {
      assert.deepEqual(fields.find(field => field.name === 'Budget'), {
        name: 'Budget', type: 'currency', settings: { currencyCode: 'EUR' }, display: { showOnCard: true },
      });
      assert.equal(fields.find(field => field.name === 'Invalid').type, 'number');
      assert.deepEqual(fields.find(field => field.name === 'Unused currency').settings, { currencyCode: 'JPY' });
      assert.deepEqual(importedCustomFieldValues(task, fields).filter(field => ['Budget', 'Cost'].includes(field.name)), [
        { name: 'Budget', value: 0 }, { name: 'Cost', value: -12.75 },
      ]);
    }
    for (const format of ['jira', 'openproject']) {
      const scoped = formatters[format]({
        ...input, scoped: true,
        portableFieldDefinitions: [{ name: 'Budget', type: 'currency', currencyCode: 'EUR', showOnCard: true }],
      });
      assert.deepEqual(scoped.wekanCustomFieldDefinitions, [{ name: 'Budget', type: 'currency', currencyCode: 'EUR' }]);
      const doc = scopedExternalDocument(scoped);
      const field = doc.customFields.find(entry => entry.name === 'Budget');
      assert.equal(field.type, 'currency');
      assert.deepEqual(field.settings, { currencyCode: 'EUR' });
      assert.deepEqual(doc.cards[0].customFields.find(entry => entry._id === field._id), { _id: field._id, value: 0 });
    }
  }

  {
    const { planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
    const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
    const parts = ['part, one', 'part two', 'part, one'];
    const settings = { stringtemplateFormat: '%{card.title}/%{value}', stringtemplateSeparator: ' | ' };
    const input = {
      ...collected, items: [
        { ...collected.items[0], customFields: { Links: parts, Empty: [], Invalid: [42] },
          customFieldTypes: { Links: 'stringtemplate', Empty: 'stringtemplate', Invalid: 'stringtemplate' } },
      ],
      portableFieldDefinitions: ['Links', 'Empty', 'Invalid', 'Unused'].map(name =>
        ({ name, type: 'stringtemplate', ...settings })),
    };
    const jira = formatters.jira(input);
    const issue = jiraIssueExtras(jira.issues[0], { ...jira, markdown: true });
    const project = parsers.parseOpenProject(formatters.openproject(input));
    const plans = [[issue, planJiraCustomFields([issue], jira)],
      [project.tasks[0], planImportedCustomFields(project.tasks, undefined, { fieldDefinitions: project.portableFieldDefinitions })]];
    for (const [task, { fields }] of plans) {
      assert.deepEqual(fields.find(field => field.name === 'Links'), { name: 'Links', type: 'stringtemplate', settings });
      assert.deepEqual(fields.find(field => field.name === 'Unused'), { name: 'Unused', type: 'stringtemplate', settings });
      assert.deepEqual(importedCustomFieldValues(task, fields).filter(field => ['Links', 'Empty', 'Invalid'].includes(field.name)), [
        { name: 'Links', value: parts }, { name: 'Empty', value: [] },
      ]);
    }
    for (const format of ['jira', 'openproject']) {
      const scoped = formatters[format]({
        ...input, scoped: true,
        portableFieldDefinitions: [{ name: 'Links', type: 'stringtemplate', ...settings, showOnCard: true },
          { name: 'Unused scalar', type: 'number' }],
      });
      assert.deepEqual(scoped.wekanCustomFieldDefinitions, [{ name: 'Links', type: 'stringtemplate', ...settings }]);
      const doc = scopedExternalDocument(scoped);
      const field = doc.customFields.find(entry => entry.name === 'Links');
      assert.equal(field.type, 'stringtemplate');
      assert.deepEqual(field.settings, settings);
      assert.deepEqual(doc.cards[0].customFields.find(entry => entry._id === field._id).value, parts);
      const datesOnly = scopedExternalDocument(scoped, { includeCustomFields: false, importFields: ['dates'] });
      assert.equal(datesOnly.customFields.some(entry => entry.type === 'stringtemplate'), false);
    }
  }

  {
    const { jiraJsonFieldNames } = await import('../models/lib/exportFields.js');
    const { planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
    const definitions = [
      { _id: 'admin', name: 'Team', type: 'text', adminOnly: true },
      { _id: 'choice', name: 'Team', type: 'dropdown' },
      { _id: 'number', name: 'Team', type: 'number' },
      { _id: 'suffix', name: 'Team (2)', type: 'checkbox' },
    ];
    const names = jiraJsonFieldNames(definitions);
    assert.deepEqual(jiraJsonFieldNames(definitions.slice().reverse()), names);
    assert.deepEqual(Object.fromEntries(names), { choice: 'Team', number: 'Team (3)', admin: 'Team (4)', suffix: 'Team (2)' });
    const output = formatters.jira({
      ...collected, items: [{ ...collected.items[0], customFields: {
        [names.get('choice')]: 'Active', [names.get('number')]: 3, [names.get('suffix')]: false,
      }, customFieldTypes: { [names.get('choice')]: 'dropdown' } }],
      portableDropdownCatalogs: [{ name: names.get('choice'), type: 'dropdown', options: ['Future', 'Active'] }],
      portableFieldDefinitions: [{ name: names.get('number'), type: 'number', showOnCard: true }],
    });
    const issue = jiraIssueExtras(output.issues[0], { ...output, markdown: true });
    assert.equal(issue.custom_fields.Team, 'Active');
    assert.equal(issue.custom_fields['Team (3)'], 3);
    assert.equal(issue.custom_fields['Team (2)'], false);
    const { fields } = planJiraCustomFields([issue], output);
    assert.deepEqual(fields.find(field => field.name === 'Team').settings.dropdownItems.map(item => item.name), ['Future', 'Active']);
    assert.deepEqual(fields.find(field => field.name === 'Team (3)').display, { showOnCard: true });
  }

  {
    const { pruneImportDocument } = await import('../models/lib/importParts.js');
    const { portableAttachmentLinkExporter, restorePortableAttachmentComment, restorePortableAttachmentLinks } = await import('../models/lib/portableAttachments.js');
    const attachment = { name: 'Résumé.txt', type: 'text/plain', file: 'aGVsbG8K' };
    const attachments = [attachment, { name: 'Unavailable.txt' }];
    const restoredAttachment = { ...attachment, reference: '/wekan-export/attachment/1' };
    const markdown = '[File](/wekan/cdn/storage/attachments/first)\n![Preview](/cdn/storage/attachments/second/thumbnail)\n' +
      '[Foreign](https://elsewhere.test/cdn/storage/attachments/first)\n' +
      '`[Example](/cdn/storage/attachments/first)`';
    const portable = portableAttachmentLinkExporter([{ id: 'first' }, { id: 'second' }], 'https://board.example.test/wekan/')(markdown);
    assert.equal(portable, '[File](/wekan-export/attachment/1)\n![Preview](/wekan-export/attachment/2/thumbnail)\n' +
      '[Foreign](https://elsewhere.test/cdn/storage/attachments/first)\n' +
      '`[Example](/cdn/storage/attachments/first)`');
    assert.equal(restorePortableAttachmentLinks(portable, {
      '/wekan-export/attachment/1': '/cdn/storage/attachments/new',
      '/wekan-export/attachment/2': '/cdn/storage/attachments/another',
    }), portable.replace('/wekan-export/attachment/1', '/cdn/storage/attachments/new')
      .replace('/wekan-export/attachment/2', '/cdn/storage/attachments/another'));
    const note = '[File](/wekan-export/attachment/1)';
    const journal = { comment: note, details: ['Changed status'], id: '32' };
    const comment = restorePortableAttachmentComment({ text: note + '\n\nChanged status', openProjectJournal: journal },
      { '/wekan-export/attachment/1': '/cdn/storage/attachments/new' });
    assert.equal(comment.text, '[File](/cdn/storage/attachments/new)\n\nChanged status');
    assert.deepEqual(comment.openProjectJournal, { ...journal, comment: '[File](/cdn/storage/attachments/new)' });
    for (const format of ['jira', 'openproject']) {
      const output = formatters[format]({
        ...collected, items: [{ ...collected.items[0], attachmentRefs: attachments }],
      });
      const parsed = format === 'jira' ? jiraIssueExtras(output.issues[0], { ...output, markdown: true })
        : parsers.parseOpenProject(output);
      assert.deepEqual(format === 'jira' ? parsed.attachments : parsed.tasks[0].attachments, [restoredAttachment]);
      assert.ok(parsed.unsupported.some(entry => entry.path.endsWith('/wekanAttachments/1')));
      assert.deepEqual(scopedExternalDocument(output).attachments.map(({ cardId, ...file }) => file), [restoredAttachment]);
      const datesOnly = pruneImportDocument(structuredClone(output), ['dates'], format);
      assert.ok(!JSON.stringify(datesOnly).includes('wekanAttachments'));
    }
  }

  for (const format of ['kanboard', 'deck', 'openproject', 'asana', 'zenkit', 'jira']) {
    const text = JSON.stringify(formatters[format](bare));
    for (const key of ['comments', 'stories', 'subtasks', 'checklists', 'assignee', 'parent', 'custom_fields', 'names']) {
      assert.ok(!text.includes(`"${key}"`), `${format}: ${key}`);
    }
  }
  console.log('  ok - a card without extras exports without them');

  // Wiring: the collector gathers them only when selected, and Kanboard is
  // served by the shared route with the admin-only field check.
  const collector = read('models/lib/externalExporters.js');
  for (const key of ['comments', 'checklists', 'custom-fields', 'people', 'subtasks', 'dates']) {
    assert.match(collector, new RegExp(`want\\('${key}'\\)`), key);
  }
  const route = read('models/export.js');
  assert.doesNotMatch(route, /buildKanboardExport|\/export\/kanboard', safeRoute/, 'one Kanboard route, the shared one');
  // The route checks the fields, then renders through the shared renderer
  // (server/lib/renderExternalExport.js), which calls the collector.
  // The fields are checked before either path: the streamed one (.mbox, .enex)
  // and the shared renderer.
  assert.match(route, /await require\('\/server\/lib\/adminOnlyCustomFields'\)\.assertFieldExport\(boardId, user\?\._id\);[\s\S]{0,1050}streamExternalExport\(res, boardId, format, fields, cardSelector\)[\s\S]{0,300}renderExternalExport\(boardId, format,/);
  assert.match(read('server/lib/renderExternalExport.js'), /const built = await buildExternalExport\(boardId, format, fields, cardSelector\);/);
  console.log('  ok - extras are selected by the export selection; Kanboard uses the shared route');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
