import { withImportedFiles } from './withImportedFiles';
import Attachments from '/models/attachments';
import assert from 'node:assert/strict';
import { DDP } from 'meteor/ddp';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import Boards from '/models/boards';
import CustomFields from '/models/customFields';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import ListSyncCredentials from '/models/listSyncCredentials';
import ListSyncTargets from '/server/lib/listSyncTargets';
import { buildExternalExport } from '/models/lib/externalExporters';
import { jiraIssueExtras } from '/models/lib/jiraIssueExtras';
import { parseOpenProject } from '/models/lib/externalParsers';
import { planOpenProjectCustomEdits } from '/server/lib/openProjectHierarchyChoices';
import { syncOneList } from '/server/listSync';

describe('Jira and OpenProject mapped status List Sync', function () {
  this.timeout(60000);

  for (const provider of ['Jira Cloud', 'Jira Data Center', 'OpenProject']) {
    it('keeps the imported ' + provider + ' card when a renamed issue moves before first Sync', async function () {
      if (!Meteor.isAppTest) this.skip();
      const actor = Random.id();
      const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
      const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
      const call = (name, ...args) => as(() => Meteor.server.method_handlers[name].call(invocation, ...args));
      const jira = provider !== 'OpenProject';
      const type = jira ? 'jira' : 'openproject';
      const projectKey = jira ? 'REL' : '17';
      const url = provider === 'Jira Cloud' ? 'https://release.atlassian.net' : 'https://' + type + '.example.test';
      const credentials = { url, token: 'fixture', username: 'operator@example.test' };
      let rationale = 'Reviewed';
      let score = 3;
      let choice = 1;
      const item = (id, statusId, title, text) => {
        const name = { 11: 'Review', 12: 'Done', 13: 'Linked' }[statusId];
        const description = provider === 'Jira Cloud' ? { type: 'doc', version: 1, content: [
          { type: 'paragraph', content: [{ type: 'text', text }] },
        ] } : text;
        return jira ? { id: String(id), key: 'REL-' + id, fields: {
          summary: title, description, status: { id: statusId, name },
        } } : { id, subject: title, description: { raw: text },
          customField17: score, customComment19: 'Original reason', customComment17: rationale, customField18: 'Yes', customComment18: { raw: '**Reviewed**' },
          _embedded: { attachments: id === 51 ? [{
            _type: 'Attachment', id: 8, fileName: 'release.txt', fileSize: 7,
            _links: { container: { href: '/api/v3/work_packages/51' },
              downloadLocation: { href: '/api/v3/attachments/8/content' } },
          }] : [], schema: { customField17: { name: 'Score', type: 'Integer' },
            customField19: { name: 'Channel', type: 'CustomOption' },
            customComment19: { name: 'Channel reason', type: 'String' },
            customComment17: { name: 'Rationale', type: 'String' },
            customField18: { name: 'Decision', type: 'String' },
            customComment18: { name: 'Decision', type: 'Formattable' } } },
          _links: { customField19: { href: '/api/v3/custom_options/' + choice, title: 'Channel ' + choice },
            status: { href: '/api/v3/statuses/' + statusId, title: name } } };
      };
      const page = rows => jira ? { startAt: 0, total: rows.length, issues: rows } : { _embedded: { elements: rows } };
      const other = item(52, '12', 'Other task', 'Unchanged');
      const snapshot = page([item(51, '11', 'Release', 'Original'), other]);
      if (!jira) {
        const attachments = snapshot._embedded.elements[0]._embedded.attachments;
        for (const id of [9, 10]) {
          attachments.push({
            _type: 'Attachment', id, fileName: 'mismatch.txt', fileSize: id === 9 ? 8 : 7,
            ...(id === 10 ? { digest: { algorithm: 'SHA256', hash: '0'.repeat(64) } } : {}),
            _links: { container: { href: '/api/v3/work_packages/51' },
              downloadLocation: { href: '/api/v3/attachments/' + id + '/content' } },
          });
        }
      }
      if (jira) snapshot.issues.push({
        ...item(53, '13', 'Linked issue', 'Details'),
        remotelinks: [{ object: { title: 'Reference', url: 'https://example.test/reference' } }],
      });
      let boardId;
      const listIds = [];
      try {
        await Meteor.users.rawCollection().insertOne({ _id: actor, username: type + '-' + actor, profile: {} });
        const importBoard = () => call('importBoard', snapshot, { apiImportProject: projectKey, attachmentAuth: credentials }, type, undefined);
        boardId = await (jira ? importBoard() : withImportedFiles(importBoard));
        if (jira) {
          const linked = await Cards.rawCollection().findOne({ boardId, syncExternalId: 'REL-53' });
          assert.match(linked.description, /Reference/);
          assert.equal(linked.syncLastSource.description, undefined);
        }
        const lists = await Lists.rawCollection().find({ boardId }).toArray();
        for (const statusId of ['11', '12']) {
          const listId = lists.find(row => row.importSyncStatus?.statusId === statusId)._id;
          listIds.push(listId);
          await call('setListSyncSource', listId, { type, ...credentials, projectKey, statusId,
            fields: ['title', 'description', ...(jira ? [] : ['openProjectHierarchy', 'attachments'])] });
        }
        const [origin, destination] = listIds;
        const original = await Cards.rawCollection().findOne({ boardId, listId: origin });
        const files = () => Attachments.collection.rawCollection().find({ 'meta.cardId': original._id }).toArray();
        const [copy] = jira ? [] : await files();
        if (!jira) {
          assert.deepEqual((await files()).map(file => file.meta.syncUrl), ['/api/v3/attachments/8/content']);
          assert.equal(copy.meta.openProjectSyncSourceKey, original.syncSourceKey);
        }
        const read = () => Cards.rawCollection().findOne({ _id: original._id });
        await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
        let visible = false;
        let description = 'Original';
        const fetchers = { [type]: async source => page(source.statusId === '11' ? [] :
          visible ? [other, item(51, '12', 'Released', description)] : [other]) };
        const run = listId => as(async () => syncOneList(await Lists.findOneAsync(listId), { fetchers }));
        assert.equal((await run(origin)).archived, 0);
        const limited = await run(destination);
        assert.equal(limited.created, 0, JSON.stringify(limited));
        assert.equal((await read()).listId, origin);
        assert.equal((await read()).archived, false);
        visible = true;
        const result = await run(destination);
        assert.equal(result.moved, 1, JSON.stringify(result));
        assert.equal(result.created, 0);
        const current = await read();
        assert.equal(current.listId, destination);
        assert.equal(current.title, jira ? '[REL-51] Released' : 'Released');
        assert.equal(current.description, 'Local note');
        assert.equal(await Cards.rawCollection().countDocuments({ boardId }), jira ? 3 : 2);
        if (!jira) {
          assert.equal(result.details.files, 0);
          assert.equal(result.details.failedFiles, 0);
          assert.deepEqual((await files()).map(file => file._id), [copy._id]);
          for (const key of ['customField18', 'customComment18']) {
            const paired = await CustomFields.rawCollection().findOne({ boardIds: boardId, name: 'Decision (' + key + ')' });
            assert.equal(paired.settings.openProjectCommentKey, key);
            assert.equal(paired.settings.openProjectPairName, 'Decision');
          }
          const field = await CustomFields.rawCollection().findOne({ boardIds: boardId, name: 'Rationale' });
          assert.equal(field.settings.openProjectCommentKey, 'customComment17');
          const comment = async () => (await read()).customFields.find(entry => entry._id === field._id).value;
          assert.equal(await comment(), 'Reviewed');
          rationale = 'Approved';
          await run(destination);
          assert.equal(await comment(), 'Approved');
          const edited = await read();
          edited.customFields.find(entry => entry._id === field._id).value = 'Local decision';
          const plan = async () => {
            const issue = item(51, '12', 'Released', description);
            const { tasks } = parseOpenProject(page([issue]), undefined, { forSync: true });
            return planOpenProjectCustomEdits(boardId, tasks, [edited], new Map([['51', issue]]), edited.syncSourceKey);
          };
          const changes = (await plan()).get(edited._id);
          assert.deepEqual(changes.map(({ key, type, value }) => ({ key, type, value })),
            [{ key: 'customComment17', type: 'String', value: 'Local decision' }]);
          const localField = async name => {
            const definition = await CustomFields.rawCollection().findOne({ boardIds: boardId, name });
            return edited.customFields.find(entry => entry._id === definition._id);
          };
          const points = await localField('Score');
          points.value = 4;
          assert.deepEqual((await plan()).get(edited._id).map(change => change.key).sort(), ['customComment17', 'customField17']);
          score = 5;
          assert.equal((await plan()).size, 0);
          score = 4;
          assert.deepEqual((await plan()).get(edited._id).map(change => change.key), ['customComment17']);
          score = points.value = 3;
          const channel = await localField('Channel');
          const reasonField = await localField('Channel reason');
          const originalChannel = channel.value;
          channel.value = '';
          reasonField.value = 'Clearing the channel';
          assert.deepEqual((await plan()).get(edited._id).map(change => change.key).sort(),
            ['customComment17', 'customComment19', 'customField19']);
          // Neither a clear nor its paired comment may use an ambiguous catalog.
          const catalog = await CustomFields.rawCollection().findOne({ _id: channel._id });
          const options = catalog.settings.dropdownItems;
          const originalOption = options.find(option => option._id === originalChannel);
          const replaceOptions = dropdownItems => CustomFields.rawCollection().updateOne(
            { _id: channel._id }, { $set: { 'settings.dropdownItems': dropdownItems } });
          for (const duplicate of [
            { ...originalOption, openProjectHref: '/api/v3/custom_options/999' },
            { ...originalOption, _id: 'another-id' },
          ]) {
            await replaceOptions([...options, duplicate]);
            assert.deepEqual((await plan()).get(edited._id).map(change => change.key), ['customComment17']);
          }
          const savedChannel = async () => (await read()).customFields.find(entry => entry._id === channel._id).value;
          choice = 2;
          await run(destination);
          assert.equal(await savedChannel(), originalChannel);
          await replaceOptions(options);
          await run(destination);
          const refreshed = await CustomFields.rawCollection().findOne({ _id: channel._id });
          const newChoice = refreshed.settings.dropdownItems.find(option => option.openProjectHref === '/api/v3/custom_options/2');
          assert.equal(await savedChannel(), newChoice._id);
          choice = 1;
          await run(destination);
          assert.equal(await savedChannel(), originalChannel);
          assert.deepEqual((await plan()).get(edited._id).map(change => change.key).sort(),
            ['customComment17', 'customComment19', 'customField19']);
          choice = 2;
          assert.deepEqual((await plan()).get(edited._id).map(change => change.key), ['customComment17']);
          choice = 1;
          channel.value = originalChannel;
          reasonField.value = 'Original reason';
          const rich = await CustomFields.rawCollection().findOne({ boardIds: boardId, 'settings.openProjectCommentKey': 'customComment18' });
          assert.equal(rich.settings.openProjectFormattable, true);
          const note = edited.customFields.find(entry => entry._id === rich._id);
          assert.equal(note.value, '**Reviewed**');
          note.value = '**Accepted**';
          const richEdit = (await plan()).get(edited._id).find(change => change.key === 'customComment18');
          assert.equal(richEdit.type, 'Formattable');
          assert.deepEqual(richEdit.value, { raw: '**Accepted**' });
          note.value = '**Reviewed**';
          rationale = 'Concurrent decision';
          assert.equal((await plan()).size, 0);
          rationale = null;
          await run(destination);
          assert.equal(await comment(), null);
          const exported = await as(() => buildExternalExport(boardId, 'openproject', ['custom-fields'], { _id: original._id }));
          const [restored] = parseOpenProject(JSON.parse(JSON.stringify(exported))).tasks;
          assert.equal(restored.custom_fields.Rationale, null);
          assert.equal(restored.openProjectCommentKeys.Rationale, restored.openProjectCommentKeys.Score.replace('Field', 'Comment'));
          const decision = Object.keys(restored.openProjectPairNames).find(name => name.includes('customField'));
          const reason = decision.replace('customField', 'customComment');
          assert.equal(restored.openProjectPairNames[reason], 'Decision');
          assert.equal(restored.custom_fields[decision], 'Yes');
          assert.equal(restored.custom_fields[reason], '**Reviewed**');
          assert.equal(restored.custom_field_types[reason], 'openProjectFormattable');
          const jiraDoc = await as(() => buildExternalExport(boardId, 'jira', ['custom-fields'], { _id: original._id }));
          const issue = jiraIssueExtras(jiraDoc.issues[0], jiraDoc);
          assert.equal(issue.custom_fields.Decision, 'Yes');
          assert.equal(issue.custom_field_types.Decision, 'jiraSingleLine');
          assert.ok(!JSON.stringify(jiraDoc).includes('Reviewed'));
          assert.ok(!Object.hasOwn(issue.custom_fields, 'Rationale'));
        }
        description = 'Conflicting remote text';
        const conflict = await run(destination);
        assert.ok(conflict.conflicts?.some(row => row.cardId === original._id && row.field === 'description'),
          JSON.stringify(conflict));
        assert.equal((await read()).description, 'Local note');
      } finally {
        await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
        await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
        if (boardId) {
          await Attachments.collection.rawCollection().deleteMany({ 'meta.boardId': boardId });
          await CustomFields.rawCollection().deleteMany({ boardIds: boardId });
          await Cards.rawCollection().deleteMany({ boardId });
          await Lists.rawCollection().deleteMany({ boardId });
          await Swimlanes.rawCollection().deleteMany({ boardId });
          await Boards.rawCollection().deleteOne({ _id: boardId });
        }
        await Meteor.users.rawCollection().deleteOne({ _id: actor });
      }
    });
  }

  for (const type of ['jira', 'openproject', 'github', 'gitlab', 'gitea', 'forgejo']) {
    const repository = !['jira', 'openproject'].includes(type);
    const field = repository ? 'milestone' : 'status';
    it('moves a ' + type + ' card after a confirmed ' + field + ' change', async function () {
      if (!Meteor.isAppTest) this.skip();
      const [actor, boardId, lane, readyList, doneList, queryList] = Array.from({ length: 6 }, () => Random.id());
      const listIds = [readyList, doneList, queryList];
      const invocation = { userId: actor, isSimulation: false, connection: null, setUserId() {}, unblock() {} };
      const as = work => DDP._CurrentMethodInvocation.withValue(invocation, work);
      const projectKey = repository ? (type === 'gitlab' ? 'org/sub/repo' : 'org/repo') : type === 'jira' ? 'P' : '17';
      let visible = true;
      let statusId = repository ? 'none' : '11';
      let title = 'Prepare release';
      const fetchers = { [type]: async source => {
        if (repository) {
          if (!visible || (source.filterId && source.filterId !== statusId)) return [];
          return [{ id: 51, iid: 51, number: 51, title, state: 'open',
            milestone: statusId === 'none' ? null : { id: 12, number: 12, title: 'Release' } }];
        }
        const matches = visible && (!source.statusId || source.statusId === statusId);
        if (type === 'jira') {
          const issues = matches ? [{ id: '51', key: 'P-51', fields: {
            summary: title, description: '', status: { id: statusId, name: 'Review' },
          } }] : [];
          return { startAt: 0, total: issues.length, issues };
        }
        const elements = matches ? [{ id: 51, subject: title, _links: {
          status: { href: '/api/v3/statuses/' + statusId, title: 'Review' },
        } }] : [];
        return { _embedded: { elements } };
      } };
      const run = (listId, options) => as(async () =>
        syncOneList(await Lists.findOneAsync(listId), { fetchers, ...options }));
      const row = listId => Cards.rawCollection().findOne({ boardId, listId });
      try {
        await Meteor.users.rawCollection().insertOne({ _id: actor, username: type + '-' + actor, profile: {} });
        await Boards.rawCollection().insertOne({ _id: boardId, title: 'Status mappings', permission: 'private', archived: false,
          members: [{ userId: actor, isAdmin: true, isActive: true }] });
        await Swimlanes.rawCollection().insertOne({ _id: lane, boardId, title: 'Work', archived: false, sort: 0 });
        const filters = repository ? [{ filterId: 'none' }, { filterId: '12' }, {}] : [{ statusId: '11' }, { statusId: '12' }, { filterId: '21' }];
        for (const [index, listId] of listIds.entries()) {
          await Lists.rawCollection().insertOne({ _id: listId, boardId, swimlaneId: lane, title: listId, archived: false, sort: 0 });
          await as(() => Meteor.server.method_handlers.setListSyncSource.call(invocation, listId, {
            type, url: 'https://' + type + '.example.test', projectKey, token: 'token', fields: ['title'], ...filters[index],
          }));
        }

        assert.equal((await run(readyList)).created, 1);
        assert.equal((await run(queryList)).created, 1);
        const original = await row(readyList);
        const query = await row(queryList);
        await Cards.rawCollection().updateOne({ _id: original._id }, { $set: { description: 'Local note' } });
        visible = false;
        assert.equal((await run(readyList)).archived, 0);
        assert.equal((await run(doneList)).created, 0);
        assert.equal((await row(readyList)).archived, false);

        visible = true;
        statusId = '12';
        title = 'Publish release';
        assert.equal((await run(readyList)).archived, 0);
        await run(doneList, { dryRun: true });
        assert.equal((await row(readyList))._id, original._id);
        assert.equal(await row(doneList), null);
        const result = await run(doneList);
        assert.equal(result.moved, 1, JSON.stringify(result));
        assert.equal(result.created, 0);
        assert.equal(await row(readyList), null);
        const current = await row(doneList);
        assert.equal(current._id, original._id);
        assert.equal(current.description, 'Local note');
        assert.match(current.title, /Publish release/);
        if (repository) {
          statusId = 'none';
          title = 'Reconsider release';
          assert.equal((await run(doneList)).archived, 0);
          assert.equal((await row(doneList))._id, original._id);
          const back = await run(readyList);
          assert.equal(back.moved, 1, JSON.stringify(back));
          assert.equal(back.created, 0);
          assert.equal(await row(doneList), null);
          const returned = await row(readyList);
          assert.equal(returned._id, original._id);
          assert.equal(returned.description, 'Local note');
          assert.match(returned.title, /Reconsider release/);
          assert.equal((await run(readyList)).moved || 0, 0);
        }
        assert.equal((await row(queryList))._id, query._id);
        assert.equal(await Cards.rawCollection().countDocuments({ boardId }), 2);
      } finally {
        await ListSyncTargets.rawCollection().deleteMany({ listId: { $in: listIds } });
        await ListSyncCredentials.rawCollection().deleteMany({ listId: { $in: listIds } });
        await Cards.rawCollection().deleteMany({ boardId });
        await Lists.rawCollection().deleteMany({ boardId });
        await Swimlanes.rawCollection().deleteMany({ boardId });
        await Boards.rawCollection().deleteOne({ _id: boardId });
        await Meteor.users.rawCollection().deleteOne({ _id: actor });
      }
    });
  }
});
