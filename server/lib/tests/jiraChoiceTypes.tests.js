import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import Cards from '/models/cards';
import CustomFields from '/models/customFields';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import { buildExternalExport } from '/models/lib/externalExporters';
import { jiraExportCustomFields } from '/models/lib/jiraApiExport';

describe('Jira choice types', function () {
  it('keeps same-name controls distinct through import, card export and reimport', async function () {
    if (!Meteor.isAppTest) this.skip();
    this.timeout(60000);
    const actor = Random.id();
    const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
    const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
    const boardIds = [];
    const plugins = ['select', 'radiobuttons', 'multiselect', 'multicheckboxes'];
    const names = {};
    const schema = {};
    const fields = { summary: 'Choices', status: { name: 'Ready' } };
    plugins.forEach((plugin, index) => {
      const key = 'customfield_' + (index + 10);
      names[key] = 'Channel';
      schema[key] = { custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin,
        ...(index < 2 ? { type: 'option' } : { type: 'array', items: 'option' }) };
      const option = { value: 'Option ' + index };
      fields[key] = index < 2 ? option : [option];
    });
    names.customfield_14 = names.customfield_15 = 'Channel';
    schema.customfield_14 = { type: 'version', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:version' };
    schema.customfield_15 = { type: 'array', items: 'version', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multiversion' };
    fields.customfield_14 = { id: '90', name: 'Spring' };
    fields.customfield_15 = [{ id: '91', name: 'Winter' }, { id: '90', name: 'Spring' }];
    names.customfield_16 = names.customfield_17 = 'Channel';
    schema.customfield_16 = { type: 'option-with-child', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:cascadingselect' };
    schema.customfield_17 = { type: 'array', items: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:labels' };
    fields.customfield_16 = { value: 'Design › UI', child: { value: 'Review' } };
    fields.customfield_17 = ['beta', 'stable'];
    let doc = { board: { name: 'Channels' }, names, schema, issues: [{ key: 'CH-1', fields }] };
    try {
      await Meteor.users.rawCollection().insertOne({ _id: actor, username: 'jira-' + actor, profile: {} });
      for (let pass = 0; pass < 4; pass++) {
        const boardId = await as(() => Meteor.server.method_handlers.importBoard.call(invocation, doc, {}, pass === 3 ? 'openproject' : 'jira', undefined));
        boardIds.push(boardId);
        const card = await Cards.rawCollection().findOne({ boardId });
        const definitions = await CustomFields.rawCollection().find({ boardIds: boardId }).toArray();
        const values = jiraExportCustomFields(card, new Map(definitions.map(field => [field._id, field])));
        assert.deepEqual(Object.fromEntries(values.filter(row => row.name === 'Channel').map(row => [row.type, row.value])), {
          jiraCascade: fields.customfield_16, jiraLabels: fields.customfield_17,
          jiraVersion: 'Spring', jiraVersions: ['Winter', 'Spring'],
          jiraSelect: 'Option 0', jiraRadio: 'Option 1', jiraMultiSelect: ['Option 2'], jiraCheckboxes: ['Option 3'],
        });
        if (pass === 1) {
          // Exercise the same export with version catalogs from OpenProject.
          for (const { _id, settings } of definitions) {
            if (settings?.jiraCascade) {
              const dropdownItems = [
                { _id: 'root', name: 'Design › UI', openProjectHref: '/api/v3/custom_field_items/90' },
                { _id: settings.dropdownItems[0]._id, name: 'Review', openProjectHref: '/api/v3/custom_field_items/91',
                  openProjectParentHref: '/api/v3/custom_field_items/90' },
              ];
              await CustomFields.rawCollection().updateOne({ _id }, {
                $set: { 'settings.dropdownItems': dropdownItems }, $unset: { 'settings.jiraCascade': '' },
              });
            }
            if (!settings?.jiraVersion && !settings?.jiraVersions) continue;
            const dropdownItems = settings.dropdownItems.map((item, index) => ({
              ...item, openProjectHref: '/api/v3/versions/' + (900 + index),
            }));
            await CustomFields.rawCollection().updateOne({ _id }, {
              $set: { 'settings.dropdownItems': dropdownItems },
              $unset: { 'settings.jiraVersion': '', 'settings.jiraVersions': '' },
            });
          }
        }
        if (pass < 3) {
          const exported = await as(() => buildExternalExport(boardId, pass === 2 ? 'openproject' : 'jira', ['custom-fields'], { _id: card._id }));
          doc = JSON.parse(JSON.stringify(exported));
          assert.ok(!JSON.stringify(doc).includes('/api/v3/versions/'));
          assert.ok(!JSON.stringify(doc).includes('/api/v3/custom_field_items/'));
        }
      }
    } finally {
      const boardId = { $in: boardIds };
      await CustomFields.rawCollection().deleteMany({ boardIds: boardId });
      await Cards.rawCollection().deleteMany({ boardId });
      await Lists.rawCollection().deleteMany({ boardId });
      await Swimlanes.rawCollection().deleteMany({ boardId });
      await Boards.rawCollection().deleteMany({ _id: boardId });
      await Meteor.users.rawCollection().deleteOne({ _id: actor });
    }
  });
});
