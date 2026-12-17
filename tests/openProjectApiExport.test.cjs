'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const credentials = { url: 'https://projects.example.test/subpath', token: 'test-token' };
const cards = [
  { cardId: 'one', title: ' First  ' },
  { cardId: 'two', title: 'Second', dueAt: 'invalid' },
  { cardId: 'three', title: 'Third' },
];
const packageResponse = id => ({ _type: 'WorkPackage', id, _links: { project: { href: '/api/v3/workspaces/5' } } });

test('validates a unique OpenProject activity default offered by the time-entry form schema', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const href = '/api/v3/time_entries/activities/7';
  const absolute = path => credentials.url + path + '/';
  const defaultActivity = { _type: 'TimeEntriesActivity', default: true, _links: { self: { href: absolute(href) } } };
  const foreignActivity = { ...defaultActivity, _links: { self: { href: 'https://other.invalid/subpath' + href } } };
  for (const [mode, allowed, expected] of [
    ['accepted', [defaultActivity], true],
    ['ambiguous', [defaultActivity, { ...defaultActivity, _links: { self: { href: href + '1' } } }], false],
    ['foreign', [foreignActivity], false],
    ['changed', [defaultActivity], false],
  ]) {
    const previews = [];
    let posts = 0;
    const result = await createOpenProjectWorkPackages(credentials, '5', [{
      cardId: 'one', title: 'Card', spentTime: 1.25, timeEntries: [{ date: '2026-03-01', hours: 1.25 }],
    }], async (url, { body }) => {
      if (url.endsWith('/work_packages')) return packageResponse(1);
      const activity = body._links.activity?.href;
      if (url.endsWith('/form')) {
        previews.push(activity);
        return { _type: 'Form', _embedded: {
          payload: { ...body, _links: { ...body._links, entity: { href: absolute(body._links.entity.href) },
            activity: { href: activity ? absolute(activity + (mode === 'changed' ? '1' : '')) : null } } },
          schema: { activity: { hasDefault: true, _embedded: { allowedValues: allowed } } },
          validationErrors: {},
        } };
      }
      posts++;
      assert.equal(activity, href);
      return { _type: 'TimeEntry', id: 11, ...body, _links: {
        entity: { href: absolute(body._links.entity.href) }, activity: { href: absolute(activity) },
      } };
    });
    assert.deepEqual(previews, ['ambiguous', 'foreign'].includes(mode) ? [undefined] : [undefined, href]);
    assert.equal(posts, expected ? 1 : 0);
    assert.equal(result.skippedWorklogs, expected ? undefined : 1);
    assert.equal(result.unknownWorklogs, undefined);
  }
});

test('exports OpenProject time entries only after the form confirms date, duration, package and activity', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const activity = { href: '/api/v3/time_entries/activities/7' };
  const timeEntries = [1, 2, 3, 4].map(day => ({ date: '2026-03-0' + day, hours: 1.25, note: 'Local note' }));
  for (const timeEntryActivity of ['', '7']) {
    const posted = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'Card', spentTime: 5, timeEntries },
    ], async (url, { method, body }) => {
      assert.equal(method, 'POST');
      if (url.endsWith('/work_packages')) return packageResponse(1);
      assert.deepEqual(body._links.entity, { href: '/api/v3/work_packages/1' });
      assert.equal(body.hours, 'PT1.25H');
      assert.equal(body.comment, undefined);
      if (url.endsWith('/time_entries/form')) {
        assert.deepEqual(body._links.activity, timeEntryActivity ? activity : undefined);
        const payload = { ...body, hours: 'PT1H15M', _links: { ...body._links, activity } };
        if (body.spentOn.endsWith('02')) payload._links.entity = { href: '/api/v3/work_packages/999' };
        return { _type: 'Form', _embedded: { payload, validationErrors: {} } };
      }
      assert.equal(url, credentials.url + '/api/v3/time_entries');
      assert.deepEqual(body._links.activity, activity);
      posted.push(body.spentOn);
      if (body.spentOn.endsWith('03')) throw Object.assign(new Error(), { status: 422 });
      if (body.spentOn.endsWith('04')) throw Object.assign(new Error(), { status: 503 });
      return { _type: 'TimeEntry', id: 11, ...body };
    }, { timeEntryActivity });
    assert.deepEqual(posted, ['2026-03-01', '2026-03-03', '2026-03-04']);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0,
      skippedWorklogs: 2, unknownWorklogs: 1 });
  }
});

test('OpenProject worklog export marks repeated IDs and mismatched self links as unconfirmed', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const timeEntries = [1, 2, 3].map(day => ({ date: '2026-03-0' + day, hours: 1 }));
  const posted = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [{
    cardId: 'one', title: 'Card', spentTime: 3, timeEntries,
  }], async (url, { body }) => {
    if (url.endsWith('/work_packages')) return packageResponse(1);
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { payload: body } };
    posted.push(body.spentOn);
    const id = posted.length === 3 ? 12 : 11;
    const href = credentials.url + '/api/v3/time_entries/' + (id === 12 ? 31 : id);
    return { ...body, _type: 'TimeEntry', id, _links: { ...body._links, self: { href } } };
  }, { timeEntryActivity: '7' });
  assert.equal(posted.length, 3);
  assert.equal(result.unknownWorklogs, 2);
  assert.equal(result.skippedWorklogs, undefined);
});

test('exports comments after work package creation and reports unconfirmed writes separately', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const sent = [];
  const notes = ['Draft **ready**', 'Rejected', 'Connection lost', 'Wrong link', 'Wrong prefix', 'Wrong activity', 'Wrong type', 'Repeated activity'];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { ...cards[0], comments: notes.map(text => ({ text })) }, cards[1],
  ], async (url, options) => {
    if (!url.endsWith('/activities?notify=false')) return packageResponse(sent.length ? 2 : 1);
    assert.equal(url, credentials.url + '/api/v3/work_packages/1/activities?notify=false');
    assert.equal(options.method, 'POST');
    const text = options.body.comment.raw;
    sent.push(text);
    if (text === 'Rejected') throw Object.assign(new Error(), { status: 403 });
    if (text === 'Connection lost') throw new Error();
    return { id: 17, _type: text === 'Wrong type' ? 'WorkPackage' : 'Activity::Comment', comment: { raw: text }, _links: {
      self: { href: credentials.url + '/api/v3/activities/' + (text === 'Wrong activity' ? 18 : 17) },
      workPackage: { href: (text === 'Wrong prefix' ? '/other' : '/subpath') +
        (text === 'Wrong link' ? '/api/v3/work_packages/99' : '/api/v3/work_packages/1') },
    } };
  });
  assert.deepEqual(sent, notes);
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }, { cardId: 'two', id: 2 }],
    remaining: 0, skippedComments: 1, unknownComments: 6 });
});

test('OpenProject descriptions and comments keep WeKan attachment links when files are omitted', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const text = '![Preview](/cdn/storage/attachments/id/thumbnail)';
  const source = 'https://wekan.example.test';
  const requests = [];
  const result = await createOpenProjectWorkPackages(credentials, '5',
    [{ ...cards[0], description: text, comments: [{ text }] }], async (url, { method, body }) => {
      requests.push({ method, body });
      if (url.endsWith('/activities?notify=false')) {
        return { id: 21, comment: body.comment, _links: { workPackage: { href: '/api/v3/work_packages/1' } } };
      }
      return { ...packageResponse(1), description: body.description };
    }, { attachmentSourceUrl: source });
  assert.deepEqual(requests.map(({ body, method }) => [method, (body.description || body.comment).raw]), [
    ['POST', `![Preview](${source}/cdn/storage/attachments/id/thumbnail)`],
    ['POST', `![Preview](${source}/cdn/storage/attachments/id/thumbnail)`],
  ]);
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0 });
});

test('uploads selected local attachments as multipart and reports rejected or unconfirmed files', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const bytes = Buffer.from([0x00, 0x80, 0xff, 0x0d, 0x0a]);
  const files = ['Résumé.png', 'Denied.bin', 'Uncertain.bin', 'Wrong parent.bin', 'Repeated ID.bin', 'Missing.bin'];
  const received = [];
  const comments = [];
  const reads = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { ...cards[0], comments: [{ text: '[Saved](/cdn/storage/attachments/0) [Unconfirmed](/cdn/storage/attachments/3) [Repeated](/cdn/storage/attachments/4)' }],
      attachments: files.map((name, id) => ({ id: String(id), name, type: 'image/png' })) },
    cards[1],
  ], async (url, { method, body, multipartBoundary }) => {
    if (url.endsWith('/activities?notify=false')) {
      assert.equal(received.length, 5);
      comments.push(body.comment.raw);
      return { id: 21, comment: body.comment, _links: { workPackage: { href: '/api/v3/work_packages/1' } } };
    }
    if (!multipartBoundary) return packageResponse(received.length ? 2 : 1);
    assert.equal(url, credentials.url + '/api/v3/work_packages/1/attachments');
    assert.equal(method, 'POST');
    const header = Buffer.from('Content-Type: image/png\r\n\r\n');
    const offset = body.indexOf(header) + header.length;
    assert.ok(offset >= header.length);
    assert.deepEqual(body.subarray(offset, offset + bytes.length), bytes);
    assert.deepEqual(body.subarray(offset + bytes.length), Buffer.from(`\r\n--${multipartBoundary}--\r\n`));
    const metadata = /^--[^\r]+\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application\/json\r\n\r\n([^\r]+)/.exec(body.toString('utf8'));
    const { fileName } = JSON.parse(metadata[1]);
    received.push(fileName);
    if (fileName === 'Denied.bin') throw Object.assign(new Error(), { status: 403 });
    if (fileName === 'Uncertain.bin') throw new Error();
    const href = fileName === 'Wrong parent.bin' ? '/api/v3/work_packages/99' : '/api/v3/work_packages/1';
    return { _type: 'Attachment', id: 8, fileSize: bytes.length, _links: { container: { href } } };
  }, { attachmentSourceUrl: 'https://wekan.example.test', readAttachment: async (cardId, id) => {
    reads.push([cardId, id]);
    return id === '5' ? null : bytes;
  } });
  assert.deepEqual(comments, [
    `[Saved](${credentials.url}/api/v3/attachments/8/content) [Unconfirmed](https://wekan.example.test/cdn/storage/attachments/3) [Repeated](https://wekan.example.test/cdn/storage/attachments/4)`,
  ]);
  assert.deepEqual(reads, files.map((name, id) => ['one', String(id)]));
  assert.deepEqual(received, files.slice(0, -1));
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }, { cardId: 'two', id: 2 }],
    remaining: 0, skippedAttachments: 2, unknownAttachments: 3 });
});

test('updates exported description links only for confirmed uploads and preserves concurrent edits', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const source = 'https://wekan.example.test';
  const original = `![Saved](${source}/cdn/storage/attachments/saved/thumbnail) [Missing](${source}/cdn/storage/attachments/missing)`;
  const rewritten = `![Saved](${credentials.url}/api/v3/attachments/8/content) [Missing](${source}/cdn/storage/attachments/missing)`;
  const card = { ...cards[0],
    description: '![Saved](/cdn/storage/attachments/saved/thumbnail) [Missing](/cdn/storage/attachments/missing)',
    attachments: [{ id: 'saved', name: 'saved.png' }, { id: 'missing', name: 'missing.png' }],
  };
  const path = '/api/v3/work_packages/1';
  for (const scenario of ['confirmed', 'changed', 'conflict', 'unconfirmed', 'wrong-prefix', 'wrong-self',
    'wrong-current', 'moved', 'wrong-receipt', 'moved-receipt']) {
    const calls = [];
    const confirmedUpload = !['unconfirmed', 'wrong-prefix', 'wrong-self'].includes(scenario);
    const result = await createOpenProjectWorkPackages(credentials, '5', [card],
      async (url, { method, body, multipartBoundary }) => {
        const endpoint = url.slice(credentials.url.length);
        calls.push({ endpoint, method, body: multipartBoundary ? undefined : body });
        if (multipartBoundary) {
          if (scenario === 'unconfirmed') return {};
          return { _type: 'Attachment', id: 8, fileSize: 1, _links: {
            container: { href: scenario === 'wrong-prefix' ? '/other' + path : credentials.url + path + '/' },
            self: { href: credentials.url + '/api/v3/attachments/' + (scenario === 'wrong-self' ? 9 : 8) },
          } };
        }
        if (method === 'POST') return { ...packageResponse(1), description: body.description };
        if (method === 'GET') {
          const current = packageResponse(1);
          current._links.self = { href: credentials.url + (scenario === 'wrong-current' ? '/api/v3/work_packages/9' : path) };
          if (scenario === 'moved') current._links.project = { href: '/api/v3/workspaces/6' };
          return { ...current, lockVersion: 4, description: { raw: scenario === 'changed' ? 'Remote edit' : original } };
        }
        if (scenario === 'conflict') throw Object.assign(new Error(), { status: 409 });
        const updated = packageResponse(1);
        updated._links.self = { href: credentials.url + (scenario === 'wrong-receipt' ? '/api/v3/work_packages/9' : path) };
        if (scenario === 'moved-receipt') updated._links.project = { href: '/api/v3/workspaces/6' };
        return { ...updated, description: body.description };
      }, { attachmentSourceUrl: source, readAttachment: async (cardId, id) => id === 'saved' ? Buffer.from('x') : null });
    assert.equal(calls[0].body.description.raw, original);
    assert.deepEqual(calls.slice(1), [
      { endpoint: path + '/attachments', method: 'POST', body: undefined },
      ...(!confirmedUpload ? [] : [{ endpoint: path, method: 'GET', body: undefined }]),
      ...(['confirmed', 'conflict', 'wrong-receipt', 'moved-receipt'].includes(scenario) ? [{
        endpoint: path + '?notify=false', method: 'PATCH', body: { lockVersion: 4, description: { raw: rewritten } },
      }] : []),
    ]);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0, skippedAttachments: 1,
      ...(['changed', 'conflict', 'wrong-current', 'moved', 'wrong-receipt', 'moved-receipt'].includes(scenario) ? { skippedWorkFields: 1 } : {}),
      ...(!confirmedUpload ? { unknownAttachments: 1 } : {}),
    });
  }
});

test('creates work packages in the chosen project in card order', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const sent = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { ...cards[0], description: '## Details', startAt: new Date('2026-12-03T22:17:00Z'), dueAt: '2026-12-09' },
    ...cards.slice(1),
  ], async (url, options) => {
    sent.push({ url, ...options });
    return { ...packageResponse(sent.length), ...options.body };
  });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }, { cardId: 'two', id: 2 }, { cardId: 'three', id: 3 }], remaining: 0 });
  assert.ok(sent.every(call => call.url === 'https://projects.example.test/subpath/api/v3/projects/5/work_packages' &&
    call.method === 'POST' && call.headers.Authorization === `Basic ${Buffer.from('apikey:test-token').toString('base64')}`));
  assert.deepEqual(sent[0].body, { subject: 'First', startDate: '2026-12-03', dueDate: '2026-12-09', description: { format: 'markdown', raw: '## Details' } });
  assert.deepEqual(sent[1].body, { subject: 'Second' });
});

test('reports a changed subject when the OpenProject creation response includes it', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  for (const [subject, skipped] of [['First', false], ['Rewritten by the destination', true], [null, true]]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [cards[0]], async (url, { method, body }) => {
      assert.equal(method, 'POST');
      assert.equal(body.subject, 'First');
      return { ...packageResponse(1), subject };
    });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0,
      ...(skipped ? { skippedWorkFields: 1 } : {}) });
  }
});

test('reads back an omitted OpenProject subject using the confirmed work package identity', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const self = { href: '/api/v3/work_packages/1' };
  const created = packageResponse(1);
  created._links.self = self;
  for (const [mode, skipped] of [['saved', false], ['changed', true], ['wrong-id', true], ['unavailable', true]]) {
    let reads = 0;
    const result = await createOpenProjectWorkPackages(credentials, '5', [cards[0]], async (url, { method }) => {
      if (method === 'POST') return created;
      assert.equal(method, 'GET');
      assert.equal(url, credentials.url + self.href);
      reads++;
      if (mode === 'unavailable') throw new Error('Unavailable');
      return { ...created, id: mode === 'wrong-id' ? 2 : 1, subject: mode === 'changed' ? 'Other' : 'First' };
    });
    assert.equal(reads, 1);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0,
      ...(skipped ? { skippedWorkFields: 1 } : {}) });
  }
});

test('reports when OpenProject omits or changes the description in the creation response', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const description = '## Details';
  for (const raw of [description, 'Different text', undefined]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], description }],
      async (url, { method, body }) => {
        assert.equal(method, 'POST');
        assert.equal(body.description.raw, description);
        return { ...packageResponse(1), ...(raw === undefined ? {} : { description: { raw } }) };
      });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0,
      ...(raw === description ? {} : { skippedWorkFields: 1 }) });
  }
});

test('uses the workspace creation route after the old OpenProject route is retired', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  for (const suffix of ['', '/form']) {
    const sent = [];
    const input = suffix ? [{ ...cards[0], workFields: { storyPoints: 0 } }, cards[1]] : cards.slice(0, 2);
    const result = await createOpenProjectWorkPackages(credentials, '5', input, async (url, options) => {
      const path = url.slice(credentials.url.length);
      sent.push({ path, body: structuredClone(options.body) });
      if (path === '/api/v3/projects/5/work_packages' + suffix) {
        throw Object.assign(new Error('Retired'), { status: 410 });
      }
      if (path.endsWith('/form')) return { _type: 'Form', _embedded: { schema: { storyPoints: { writable: true, type: 'Integer' } } } };
      return packageResponse(sent.length);
    });
    const workspacePath = '/api/v3/workspaces/5/work_packages';
    assert.deepEqual(sent.map(row => row.path), [
      '/api/v3/projects/5/work_packages' + suffix, workspacePath + suffix,
      ...(suffix ? [workspacePath] : []), workspacePath,
    ]);
    assert.deepEqual(sent[0].body, sent[1].body);
    if (suffix) assert.equal(sent[2].body.storyPoints, 0);
    assert.equal(result.created.length, 2);
  }
});

test('exports uniquely matched card watchers after creation and reports unconfirmed additions', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const workPackagePath = '/api/v3/work_packages/9';
  const availablePath = `${workPackagePath}/available_watchers`;
  const watcherPath = `${workPackagePath}/watchers`;
  const user = (id, rest) => ({ _type: 'User', id, _links: { self: { href: `${credentials.url}/api/v3/users/${id}/` } }, ...rest });
  const elements = [
    user(1, { login: 'casey', firstName: 'Casey', lastName: 'Patel' }),
    user(2, { login: 'different', name: 'Casey Patel' }),
    user(3, { name: 'Terry Diaz' }),
    user(4, { name: 'Terry Diaz' }),
    user(5, { firstName: 'Morgan', lastName: 'Lee' }),
  ];
  const sent = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [{
    ...cards[0],
    watcherPeople: [{ login: 'casey', name: 'Casey Patel' }, { name: 'Terry Diaz' }, { name: 'Morgan Lee' }, {}],
  }], async (url, options) => {
    const path = url.slice(credentials.url.length);
    sent.push({ path, method: options.method, body: options.body });
    if (path === availablePath) return { _type: 'Collection', total: elements.length, count: elements.length, _embedded: { elements } };
    if (path === watcherPath) {
      if (options.body.user.href === '/api/v3/users/5') return { ...elements[4], id: 8 };
      return elements[0];
    }
    return { ...packageResponse(9), _links: {
      ...packageResponse(9)._links,
      addWatcher: { href: credentials.url + watcherPath }, availableWatchers: { href: credentials.url + availablePath },
    } };
  });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 9 }], remaining: 0, skippedWatchers: 3 });
  assert.deepEqual(sent.map(row => [row.method, row.path]), [
    ['POST', '/api/v3/projects/5/work_packages'], ['GET', availablePath], ['POST', watcherPath], ['POST', watcherPath],
  ]);
  assert.deepEqual(sent.slice(2).map(row => row.body), [
    { user: { href: '/api/v3/users/1' } }, { user: { href: '/api/v3/users/5' } },
  ]);
  assert.equal(Object.hasOwn(sent[0].body, 'watcherPeople'), false);
});

test('preserves existing watchers and reads both paginated watcher lists', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const prefix = '/subpath';
  const watchers = '/api/v3/work_packages/9/watchers';
  const available = '/api/v3/work_packages/9/available_watchers';
  const existing = { _type: 'User', login: 'casey', _links: { self: { href: prefix + '/api/v3/users/1' } } };
  const extra = { _type: 'User', login: 'morgan', _links: { self: { href: prefix + '/api/v3/users/2' } } };
  const another = { _type: 'User', login: 'riley', _links: { self: { href: prefix + '/api/v3/users/3' } } };
  const collection = (elements, total = elements.length, offset) => ({
    _type: 'Collection', count: elements.length, total, offset, _embedded: { elements },
  });
  const sent = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [{
    ...cards[0], watcherPeople: [{ login: 'casey' }, { login: 'riley' }, { login: 'morgan' }],
  }], async (url, options) => {
    const path = url.slice(credentials.url.length);
    if (path === available) return collection([existing], 2, 1);
    if (path === `${available}?offset=1&pageSize=100`) return collection([existing], 2, 1);
    if (path === `${available}?offset=2&pageSize=100`) return collection([extra], 2, 2);
    if (path === watchers && options.method === 'GET') return collection([existing], 2, 1);
    if (path === `${watchers}?offset=1&pageSize=100`) return collection([existing], 2, 1);
    if (path === `${watchers}?offset=2&pageSize=100`) return collection([another], 2, 2);
    if (path === watchers && options.method === 'POST') {
      sent.push(options.body);
      return extra;
    }
    return { ...packageResponse(9), _links: {
      ...packageResponse(9)._links, watchers: { href: prefix + watchers },
      addWatcher: { href: prefix + watchers }, availableWatchers: { href: prefix + available },
    } };
  });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 9 }], remaining: 0 });
  assert.deepEqual(sent, [{ user: { href: '/api/v3/users/2' } }]);
});

test('OpenProject watcher export skips inconsistent complete and paginated catalogs', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const path = '/api/v3/work_packages/9';
  const user = { _type: 'User', id: 1, login: 'casey', _links: { self: { href: '/api/v3/users/1' } } };
  for (const paginated of [false, true]) {
    const calls = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [{
      ...cards[0], watcherPeople: [{ login: 'casey' }],
    }], async (url, { method }) => {
      calls.push(method);
      if (url.includes('/available_watchers?')) return {
        _type: 'Collection', offset: 1, total: 1, count: 2, _embedded: { elements: [user] },
      };
      if (paginated && url.endsWith('/available_watchers')) return {
        _type: 'Collection', offset: 1, total: 2, count: 1, _embedded: { elements: [user] },
      };
      if (url.endsWith('/available_watchers')) return {
        _type: 'Collection', total: 2, count: 2, _embedded: { elements: [user, { ...user, login: 'other' }] },
      };
      return { ...packageResponse(9), _links: {
        addWatcher: { href: path + '/watchers' }, availableWatchers: { href: path + '/available_watchers' },
      } };
    });
    assert.deepEqual(calls, paginated ? ['POST', 'GET', 'GET'] : ['POST', 'GET']);
    assert.equal(result.skippedWatchers, 1);
  }
});

test('a watcher is omitted when the new work package offers no allowed add action', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const paths = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [{
    ...cards[0], watcherPeople: [{ login: 'casey' }],
  }], async url => {
    paths.push(url);
    return packageResponse(9);
  });
  assert.deepEqual(paths, [credentials.url + '/api/v3/projects/5/work_packages']);
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 9 }], remaining: 0, skippedWatchers: 1 });
});

test('exports imported user-valued fields using writable destination schemas and destination principal IDs', async () => {
  const { createOpenProjectWorkPackages, openProjectExportPrincipalFields } = await import('../models/lib/openProjectApiExport.js');
  const option = (_id, name, openProjectHref) => ({ _id, name, openProjectHref });
  const fields = [
    { _id: 'reviewer', name: 'Reviewer', type: 'dropdown', settings: { dropdownItems: [
      option('4', 'Casey Patel - casey', '/api/v3/users/100'),
    ] } },
    { _id: 'reviewers', name: 'Reviewer', type: 'dropdownMultiSelect', settings: { dropdownItems: [
      option('7', 'Casey Patel - casey', '/api/v3/users/100'), option('8', 'QA', '/api/v3/groups/300'),
    ] } },
    { _id: 'hidden', name: 'Internal', type: 'dropdown', adminOnly: true, settings: { dropdownItems: [
      option('1', 'Casey Patel - casey', '/api/v3/users/100'),
    ] } },
  ];
  const values = [{ _id: 'reviewer', value: '4' }, { _id: 'reviewers', value: ['7', '8'] }, { _id: 'hidden', value: '1' }];
  const principalFields = openProjectExportPrincipalFields({ customFields: values }, fields);
  assert.deepEqual(principalFields.map(field => [field.name, field.multi]), [['Reviewer', false], ['Reviewer', true]]);
  const principals = '/api/v3/principals?filters=%5B%5D&pageSize=-1';
  const schema = {
    customField38: { name: 'Reviewer', type: 'String', writable: true },
    customField39: { name: 'Review team', type: 'User', writable: true },
    customField40: { name: 'Reviewer', type: 'User', writable: true, _links: { allowedValues: { href: credentials.url + principals } } },
    customField41: { name: 'Reviewer', type: '[]User', writable: true, _links: { allowedValues: { href: principals } } },
  };
  const sent = [];
  let created = 0;
  const result = await createOpenProjectWorkPackages(credentials, '5', [...cards.slice(0, 2), { ...cards[0], cardId: 'three' }].map(card => ({
    ...card, principalFields,
  })), async (url, options) => {
    const path = url.slice(credentials.url.length);
    sent.push({ path, ...options });
    if (path.endsWith('/form')) {
      const validationErrors = created === 2 ? { customField41: {} } : {};
      return { _type: 'Form', _embedded: { schema, payload: options.body, validationErrors } };
    }
    if (path === principals) return { _type: 'Collection', total: 3, _embedded: { elements: [
      { id: 16, _links: { self: { href: credentials.url + '/api/v3/users/16/', title: 'Casey Patel - casey' } } },
      { id: 24, _links: { self: { href: '/api/v3/groups/24', title: 'QA' } } },
      { id: 98, _links: { self: { href: '/api/v3/users/99', title: 'Casey Patel - casey' } } },
    ] } };
    const result = packageResponse(++created);
    return { ...result, _links: { ...result._links, customField40: options.body._links.customField40,
      customField41: created === 1 ? [...options.body._links.customField41].reverse()
        : options.body._links.customField41?.slice(0, 1) } };
  });
  assert.equal(result.created.length, 3);
  assert.equal(result.skippedWorkFields, 2, 'a partial assignment and a form rejection each count as one field');
  assert.equal(sent.filter(row => row.path === principals).length, 6, 'one lookup and one preview per card');
  const writes = sent.filter(row => row.path === '/api/v3/projects/5/work_packages');
  assert.deepEqual(writes.at(-1).body._links, { customField40: { href: '/api/v3/users/16' } });
  for (const { body } of writes.slice(0, 2)) {
    assert.deepEqual(body._links, {
      customField40: { href: '/api/v3/users/16' },
      customField41: [{ href: '/api/v3/users/16' }, { href: '/api/v3/groups/24' }],
    });
  }
});

test('leaves unsafe, read-only, mismatched and ambiguous principal fields unset', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const names = ['Foreign', 'Read only', 'Wrong cardinality', 'Ambiguous choice', 'Partial', 'Duplicate schema'];
  const principalFields = names.map(name => ({
    name, multi: false, complete: name !== 'Partial', choices: [{ title: 'Alex', kind: 'users' }],
  }));
  const duplicate = { name: 'Duplicate source', multi: false, complete: true, choices: [{ title: 'Alex', kind: 'users' }] };
  principalFields.push(duplicate, { ...duplicate, choices: [{ title: 'Sam', kind: 'users' }] });
  const links = [{ href: '/api/v3/users/1', title: 'Alex' }, { href: '/api/v3/users/2', title: 'Alex' }];
  const schema = Object.fromEntries([...names, 'Duplicate schema', duplicate.name].map((name, index) => [`customField${index + 1}`, {
    name, type: name === 'Wrong cardinality' ? '[]User' : 'User', writable: name !== 'Read only',
    _links: { allowedValues: name === 'Foreign' ? { href: 'https://other.invalid/api/v3/principals' }
      : name === duplicate.name ? [links[0], { href: '/api/v3/users/3', title: 'Sam' }] : links },
  }]));
  const sent = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], principalFields }], async (url, options) => {
    sent.push({ url, ...options });
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema } };
    return packageResponse(9);
  });
  assert.equal(result.skippedWorkFields, principalFields.length);
  assert.deepEqual(sent.map(row => row.method), ['POST', 'POST']);
  assert.equal(sent[1].body._links, undefined);
});

test('exports clear links for optional OpenProject people fields after form confirmation', async () => {
  const { createOpenProjectWorkPackages, openProjectExportPrincipalFields } = await import('../models/lib/openProjectApiExport.js');
  const definitions = [
    { _id: 'reviewer', name: 'Reviewer', type: 'dropdown', settings: { openProjectEmptyChoiceResource: 'principals' } },
    { _id: 'team', name: 'Review team', type: 'dropdownMultiSelect', settings: { dropdownItems: [{ openProjectHref: '/api/v3/groups/3' }] } },
  ];
  const principalFields = openProjectExportPrincipalFields({ customFields: [
    { _id: 'reviewer', value: '' }, { _id: 'team', value: [] },
  ] }, definitions);
  assert.equal(principalFields.length, 2);
  const schema = {
    customField40: { name: 'Reviewer', type: 'User', writable: true },
    customField41: { name: 'Review team', type: '[]User', writable: true, required: true },
  };
  const expected = { customField40: { href: null } };
  for (const [confirmed, returned] of [[true, true], [true, false], [false, false]]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], principalFields }],
      async (url, { method, body }) => {
        assert.equal(method, 'POST', 'clears need no principal lookup');
        if (url.endsWith('/form')) {
          if (!body._links) return { _type: 'Form', _embedded: { schema } };
          assert.deepEqual(body._links, expected);
          return { _type: 'Form', _embedded: { payload: { _links: confirmed ? { customField40: null } : {} } } };
        }
        assert.deepEqual(body._links, confirmed ? expected : undefined);
        return { ...packageResponse(1), _links: returned ? expected : {} };
      });
    assert.equal(result.skippedWorkFields, returned ? 1 : 2);
  }
});

test('rejects invalid input before the first write', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const request = () => assert.fail('must not send a request');
  await assert.rejects(createOpenProjectWorkPackages(credentials, '5/other', cards, request), /Invalid OpenProject project ID/);
  await assert.rejects(createOpenProjectWorkPackages(credentials, '5', [...cards, { title: ' ' }], request), /needs a title/);
});

test('reports confirmed progress and stops when the next creation fails or is unconfirmed', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  for (const [status, outcome] of [[422, 'rejected'], [0, 'unknown'], [503, 'unknown']]) {
    let calls = 0;
    const result = await createOpenProjectWorkPackages(credentials, '5', cards, async () => {
      if (++calls === 1) return packageResponse(1);
      throw Object.assign(new Error('private response body'), { status });
    });
    assert.equal(calls, 2);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], stoppedAt: 'two', outcome, status, remaining: 1 });
  }
  const wrongProject = { ...packageResponse(1), _links: { project: { href: '/api/v3/projects/6' } } };
  const result = await createOpenProjectWorkPackages(credentials, '5', cards, async () => wrongProject);
  assert.deepEqual(result, { created: [], stoppedAt: 'one', outcome: 'unknown', status: 0, remaining: 2 });
  for (const receipt of [
    packageResponse(1),
    { ...packageResponse(2), _links: { self: { href: '/subpath/api/v3/work_packages/9' } } },
    { ...packageResponse(2), _links: { self: { href: 'https://other.invalid/subpath/api/v3/work_packages/2' } } },
  ]) {
    let calls = 0;
    const unconfirmed = await createOpenProjectWorkPackages(credentials, '5', cards, async () => {
      if (++calls === 1) return packageResponse(1);
      return receipt;
    });
    assert.equal(calls, 2);
    assert.deepEqual(unconfirmed, {
      created: [{ cardId: 'one', id: 1 }], stoppedAt: 'two', outcome: 'unknown', status: 0, remaining: 1,
    });
  }
});

test('creates parents before children and reports relationships outside the selection or in a cycle', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const sent = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'child', title: 'Child', parentId: 'unselected', parentIds: ['unselected', 'parent'] },
    { cardId: 'parent', title: 'Parent' },
    { cardId: 'outside', title: 'Outside', parentId: 'missing' },
    { cardId: 'cyclic', title: 'Cyclic', parentId: 'cyclic' },
  ], async (url, { body }) => {
    sent.push(body);
    const created = packageResponse(sent.length);
    if (body._links?.parent) created._links.parent = { href: credentials.url + body._links.parent.href + '/' };
    return created;
  });
  assert.deepEqual(sent, [
    { subject: 'Parent' },
    { subject: 'Child', _links: { parent: { href: '/api/v3/work_packages/1' } } },
    { subject: 'Outside' }, { subject: 'Cyclic' },
  ]);
  assert.equal(result.skippedParents, 3);
});

test('reports an OpenProject parent that the destination omits or changes', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const cards = [{ cardId: 'parent', title: 'Parent' }, { cardId: 'child', title: 'Child', parentId: 'parent' }];
  for (const href of [undefined, '/subpath/api/v3/work_packages/9', '/other/api/v3/work_packages/1',
    'https://other.invalid/subpath/api/v3/work_packages/1']) {
    const result = await createOpenProjectWorkPackages(credentials, '5', cards, async (url, { body }) => {
      if (body.subject === 'Parent') return packageResponse(1);
      const child = packageResponse(2);
      if (href !== undefined) child._links.parent = { href };
      return child;
    });
    assert.deepEqual(result, { created: [{ cardId: 'parent', id: 1 }, { cardId: 'child', id: 2 }],
      remaining: 0, skippedParents: 1 });
  }
});

test('creates each selected dependency once and preserves confirmed work packages on a relation failure', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const sent = [];
  const selected = [
    { ...cards[0], cardDependencies: [{ cardId: 'two', type: 'blocks' }, { cardId: 'missing', type: 'blocks' }] },
    { ...cards[1], cardDependencies: [{ cardId: 'one', type: 'is-blocked-by' }, { cardId: 'one', type: 'related-to' }] },
  ];
  const result = await createOpenProjectWorkPackages(credentials, '5', selected, async (url, { body }) => {
    sent.push({ url, body });
    if (body.type === 'relates') throw Object.assign(new Error('unconfirmed write'), { status: 503 });
    return body.type ? { _type: 'Relation', id: 3 } : packageResponse(sent.length);
  });
  assert.equal(sent.length, 4);
  assert.deepEqual(sent[2], {
    url: `${credentials.url}/api/v3/work_packages/1/relations`,
    body: { type: 'blocks', _links: { to: { href: '/api/v3/work_packages/2' } } },
  });
  assert.deepEqual(result, {
    created: [{ cardId: 'one', id: 1 }, { cardId: 'two', id: 2 }],
    remaining: 0, createdDependencies: 1, skippedDependencies: 1,
    dependencyFailure: { outcome: 'unknown', status: 503, remaining: 0 },
  });
});

test('confirms reported OpenProject relation endpoints before counting export success', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const selected = [
    { ...cards[0], cardDependencies: [{ cardId: 'two', type: 'related-to' }] },
    cards[1],
  ];
  for (const [type, to, success, self = credentials.url + '/api/v3/relations/3'] of [
    ['relates', 1, true], ['blocks', 1, false], ['relates', 3, false],
    ['relates', 1, false, '/api/v3/relations/4'],
    ['relates', 1, false, 'https://other.invalid/subpath/api/v3/relations/3'],
  ]) {
    let count = 0;
    const result = await createOpenProjectWorkPackages(credentials,
      '5', selected, async url => {
        if (!url.endsWith('/relations')) return packageResponse(++count);
        return { _type: 'Relation', id: 3, type, _links: {
          from: { href: credentials.url + '/api/v3/work_packages/2/' },
          to: { href: '/subpath/api/v3/work_packages/' + to },
          self: { href: self },
        } };
      });
    assert.equal(result.created.length, 2);
    assert.equal(result.createdDependencies, success ? 1 : 0);
    assert.equal(result.dependencyFailure?.outcome, success ? undefined : 'unknown');
  }
});

test('uses the work package create schema for mapped estimates and progress', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const { STORY_POINTS_FIELD } = await import('../models/lib/externalScrumPlanning.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'estimate', type: 'number', name: 'Estimated time (hours)' },
    { _id: 'private', type: 'number', name: 'Remaining time (hours)', adminOnly: true },
    { _id: 'points', type: 'number', name: STORY_POINTS_FIELD },
    { _id: 'progress', type: 'number', name: 'Progress (%)' },
  ]);
  assert.deepEqual(openProjectExportWorkValues({ customFields: [
    { _id: 'estimate', value: 0 }, { _id: 'private', value: 3 }, { _id: 'progress', value: 30 }, { _id: 'points', value: 0 },
  ] }, mappings), { estimatedTime: 0, percentageDone: 30, storyPoints: 0 });
  const calls = [];
  const result = await createOpenProjectWorkPackages({ url: 'https://project.example', token: 'test-token' }, '7',
    [{ cardId: 'one', title: 'First', workFields: { estimatedTime: 0, remainingTime: 0.00001, percentageDone: 30, storyPoints: 0 } }],
    async (url, { method, body }) => {
      calls.push([new URL(url).pathname, method, { ...body }]);
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        estimatedTime: { writable: true }, storyPoints: { writable: true }, percentageDone: { writable: false },
      } } };
      return { _type: 'WorkPackage', id: 41, estimatedTime: 'PT0H', storyPoints: 0 };
    });
  assert.deepEqual(calls, [
    ['/api/v3/projects/7/work_packages/form', 'POST', { subject: 'First' }],
    ['/api/v3/projects/7/work_packages', 'POST', { subject: 'First', estimatedTime: 'PT0S', storyPoints: 0 }],
  ]);
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 41 }], remaining: 0, skippedWorkFields: 2 });
});

test('reports changed or missing effort and progress in the creation receipt', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const workFields = { estimatedTime: 1.5, remainingTime: 0, percentageDone: 30, storyPoints: 0 };
  const result = await createOpenProjectWorkPackages(credentials, '5',
    [{ cardId: 'one', title: 'Card', workFields }], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema:
        Object.fromEntries(Object.keys(workFields).map(field => [field, { writable: true }])) } };
      assert.deepEqual(body, { subject: 'Card', estimatedTime: 'PT5400S', remainingTime: 'PT0S',
        percentageDone: 30, storyPoints: 0 });
      return { ...packageResponse(1), estimatedTime: 'PT1H30M', remainingTime: null, percentageDone: 29 };
    });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0, skippedWorkFields: 3 });
});

test('exports synced effort clears only when the create form confirms optional writable fields', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues, openProjectExportWorkSourceFields } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'estimate', type: 'number', name: 'Estimated time (hours)' },
    { _id: 'remaining', type: 'number', name: 'Remaining time (hours)' },
    { _id: 'progress', type: 'number', name: 'Progress (%)' },
    { _id: 'points', type: 'number', name: 'Story points' },
  ]);
  assert.deepEqual(openProjectExportWorkValues({ customFields: [] }, mappings), {});
  assert.deepEqual(openProjectExportWorkSourceFields(mappings), ['originalEstimate', 'remainingEstimate', 'progress', 'estimate']);
  const workFields = openProjectExportWorkValues({ syncSourceType: 'openproject', syncLastSource: {
    originalEstimate: null, originalEstimateMapping: JSON.stringify(['estimate', 'estimatedTime', 'hours']),
    remainingEstimate: null, remainingEstimateMapping: JSON.stringify(['remaining', 'remainingTime', 'hours']),
    progress: null, progressMapping: JSON.stringify(['progress', 'percentageDone', 'percent']),
    estimate: null, estimateMapping: JSON.stringify(['points', 'openproject:storyPoints', 'points']),
  } }, mappings);
  assert.deepEqual(workFields, { estimatedTime: null, remainingTime: null, percentageDone: null, storyPoints: null });
  const created = [];
  const result = await createOpenProjectWorkPackages(credentials, '5',
    [{ cardId: 'one', title: 'First', workFields }], async (url, { body }) => {
      if (url.endsWith('/form') && Object.hasOwn(body, 'estimatedTime')) return { _type: 'Form', _embedded: { payload: body } };
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        estimatedTime: { writable: true, required: false },
        remainingTime: { writable: true, required: true },
        percentageDone: { writable: false, required: false },
        storyPoints: { writable: true, required: false },
      } } };
      created.push(body);
      return { _type: 'WorkPackage', id: 41, estimatedTime: null, storyPoints: null };
    });
  assert.deepEqual(created, [{ subject: 'First', estimatedTime: null, storyPoints: null }]);
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 41 }], remaining: 0, skippedWorkFields: 2 });
});

test('confirms the duration OpenProject derives from exported calendar dates', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const card = { ...cards[0], startAt: '2026-12-03', dueAt: '2026-12-06', workFields: { duration: 'P4D' } };
  for (const [duration, skippedWorkFields] of [['P4DT0H', 0], ['P5D', 1], [undefined, 1]]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [card], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {} } };
      assert.equal(Object.hasOwn(body, 'duration'), false);
      assert.equal(body.startDate, card.startAt);
      assert.equal(body.dueDate, card.dueAt);
      return { ...packageResponse(1), ...body, duration };
    });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0,
      ...(skippedWorkFields ? { skippedWorkFields } : {}) });
  }
});

test('exports mapped scheduling fields only when consistent and writable', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues, openProjectExportScalarFields } =
    await import('../models/lib/openProjectApiExport.js');
  const definitions = [
    { _id: 'duration', type: 'text', name: 'OpenProject scheduled duration' },
    { _id: 'days', type: 'checkbox', name: 'OpenProject allow non-working days' },
    { _id: 'custom-days', type: 'checkbox', name: 'OpenProject allow non-working days', settings: { openProjectScalarType: 'Boolean' } },
    { _id: 'read-only', type: 'checkbox', name: 'OpenProject read-only status' },
  ];
  const mappings = openProjectExportWorkFields(definitions);
  const card = { customFields: [
    { _id: 'duration', value: 'P4D' }, { _id: 'days', value: false },
    { _id: 'custom-days', value: true }, { _id: 'read-only', value: false },
  ] };
  const workFields = openProjectExportWorkValues(card, mappings);
  assert.deepEqual(workFields, { duration: 'P4D', ignoreNonWorkingDays: false });
  assert.deepEqual(openProjectExportScalarFields(card, definitions), [
    { name: 'OpenProject allow non-working days', type: 'checkbox', value: true },
  ]);
  const created = [];
  const cards = [
    { cardId: 'one', title: 'First', startAt: new Date('2026-12-03'), workFields },
    { cardId: 'two', title: 'Second', startAt: new Date('2026-12-03'), dueAt: new Date('2026-12-09'), workFields },
  ];
  const result = await createOpenProjectWorkPackages(credentials, '5', cards, async (url, { body }) => {
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
      duration: { writable: true }, ignoreNonWorkingDays: { writable: body.subject === 'First' },
    } } };
    created.push(body);
    return { _type: 'WorkPackage', id: created.length, ...body };
  });
  assert.deepEqual(created, [
    { subject: 'First', startDate: '2026-12-03', duration: 'P4D', ignoreNonWorkingDays: false },
    { subject: 'Second', startDate: '2026-12-03', dueDate: '2026-12-09' },
  ]);
  assert.equal(result.skippedWorkFields, 2);
});

test('reports changed or missing scheduling values in a confirmed creation receipt', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'dates', title: 'Calendar dates', startAt: '2026-12-03', dueAt: '2026-12-09' },
    { cardId: 'duration', title: 'Duration', workFields: {
      duration: 'P4D', scheduleManually: true, ignoreNonWorkingDays: false,
    } },
  ], async (url, { body }) => {
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
      duration: { writable: true }, scheduleManually: { writable: true }, ignoreNonWorkingDays: { writable: true },
    } } };
    if (body.subject === 'Calendar dates') return { ...packageResponse(1), startDate: '2026-12-04' };
    assert.deepEqual(body, { subject: 'Duration', duration: 'P4D', scheduleManually: true, ignoreNonWorkingDays: false });
    return { ...packageResponse(2), duration: 'P4DT0H', scheduleManually: false };
  });
  assert.deepEqual(result, {
    created: [{ cardId: 'dates', id: 1 }, { cardId: 'duration', id: 2 }],
    remaining: 0,
    skippedWorkFields: 4,
  });
});

test('exports a cleared scheduled duration only when the create form confirms it', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([{ _id: 'schedule', type: 'text', name: 'OpenProject scheduled duration' }]);
  const workFields = openProjectExportWorkValues({ syncSourceType: 'openproject', syncLastSource: {
    duration: null, durationMapping: JSON.stringify(['schedule', 'duration', 'duration']),
  } }, mappings);
  assert.deepEqual(workFields, { duration: null });
  const cases = ['Accepted', 'Required', 'Adjusted', 'Unconfirmed', 'Both dates', 'Milestone'];
  const created = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', cases.map(title => ({
    cardId: title, title, workFields: { ...workFields, ...(title === 'Milestone' ? { milestone: true } : {}) },
    ...(title === 'Both dates' ? { startAt: '2028-02-28', dueAt: '2028-02-29' } : {}),
  })), async (url, { body }) => {
    if (url.endsWith('/form')) {
      if (Object.hasOwn(body, 'duration')) return { _type: 'Form', _embedded: { payload: {
        ...body, duration: body.subject === 'Adjusted' ? 'P1D' : null,
      } } };
      return { _type: 'Form', _embedded: { schema: {
        duration: { writable: true, required: body.subject === 'Required' }, date: { type: 'Date', writable: true },
      } } };
    }
    created.push(body);
    return { ...packageResponse(created.length), ...(body.subject === 'Unconfirmed' ? {} : body) };
  });
  assert.deepEqual(created.filter(body => Object.hasOwn(body, 'duration')).map(body => body.subject), ['Accepted', 'Unconfirmed']);
  assert.equal(result.created.length, cases.length);
  assert.equal(result.skippedWorkFields, 5);
});

test('restores automatic scheduling after relationships and retains rejected packages', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'mode', type: 'checkbox', name: 'OpenProject manual scheduling' },
  ]);
  const workFields = openProjectExportWorkValues({ customFields: [{ _id: 'mode', value: false }] }, mappings);
  assert.deepEqual(workFields, { scheduleManually: false });
  const calls = [];
  const cards = [
    { cardId: 'parent', title: 'Parent', workFields },
    { cardId: 'child', title: 'Child', parentId: 'parent', workFields },
  ];
  const result = await createOpenProjectWorkPackages(credentials, '5', cards, async (url, { method, body }) => {
    const path = new URL(url).pathname.replace(/^\/subpath/, '');
    calls.push({ method, path, body });
    if (path === '/api/v3/projects/5/work_packages') {
      return { _type: 'WorkPackage', id: calls.length, _links: body._links };
    }
    const id = Number(path.split('/')[4]);
    if (method === 'GET') return { _type: 'WorkPackage', id, lockVersion: 4, scheduleManually: true };
    if (method === 'POST') return { _type: 'Form', _embedded: {
      schema: { scheduleManually: { writable: true } },
      validationErrors: id === 2 ? { scheduleManually: { message: 'Requires predecessors or children' } } : {},
    } };
    return { _type: 'WorkPackage', id, scheduleManually: false };
  });
  assert.deepEqual(calls.map(({ method, path }) => [method, path]), [
    ['POST', '/api/v3/projects/5/work_packages'], ['POST', '/api/v3/projects/5/work_packages'],
    ['GET', '/api/v3/work_packages/1'], ['POST', '/api/v3/work_packages/1/form'], ['PATCH', '/api/v3/work_packages/1'],
    ['GET', '/api/v3/work_packages/2'], ['POST', '/api/v3/work_packages/2/form'],
  ]);
  assert.deepEqual(calls[1].body._links, { parent: { href: '/api/v3/work_packages/1' } });
  assert.deepEqual(calls[4].body, { lockVersion: 4, scheduleManually: false });
  assert.deepEqual(result, { created: [{ cardId: 'parent', id: 1 }, { cardId: 'child', id: 2 }],
    remaining: 0, skippedWorkFields: 1 });
});

test('verifies dates and derived duration against the final OpenProject automatic schedule', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const card = { ...cards[0], startAt: '2026-12-03', dueAt: '2026-12-06',
    workFields: { duration: 'P4D', scheduleManually: false } };
  for (const [mode, finalDuration] of [['already-automatic', 'P4D'], ['recalculated', 'P4D'], ['changed', 'P5D']]) {
    const dates = { startDate: card.startAt, dueDate: mode === 'changed' ? '2026-12-07' : card.dueAt };
    const calls = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [card], async (url, { method, body }) => {
      if (url.endsWith('/work_packages/form')) return { _type: 'Form', _embedded: { schema: {} } };
      calls.push(method);
      const saved = packageResponse(1);
      if (url.endsWith('/work_packages')) {
        return { ...saved, ...body, duration: mode === 'changed' ? 'P4D' : 'P5D' };
      }
      if (method === 'GET') return { ...saved, ...dates, lockVersion: 4, scheduleManually: mode !== 'already-automatic', duration: finalDuration };
      if (method === 'POST') return { _type: 'Form', _embedded: { schema: { scheduleManually: { writable: true } } } };
      assert.equal(method, 'PATCH');
      return { ...saved, ...dates, scheduleManually: false, duration: finalDuration };
    });
    assert.deepEqual(calls, mode === 'already-automatic' ? ['POST', 'GET'] : ['POST', 'GET', 'POST', 'PATCH']);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0,
      ...(mode === 'changed' ? { skippedWorkFields: 2 } : {}) });
  }
});

test('OpenProject export skips automatic scheduling when the form rejects it or previews a different package revision', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  for (const mode of ['manual', 'moved', 'stale']) {
    const calls = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'Card', workFields: { scheduleManually: false } },
    ], async (url, { method }) => {
      calls.push(method);
      if (url.endsWith('/work_packages')) return packageResponse(1);
      if (method === 'GET') return { ...packageResponse(1), lockVersion: 4, scheduleManually: true };
      return { _type: 'Form', _embedded: {
        schema: { scheduleManually: { writable: true } }, payload: { id: 1, scheduleManually: mode === 'manual',
          lockVersion: mode === 'stale' ? 5 : 4,
          ...(mode === 'moved' ? { _links: { project: { href: '/api/v3/projects/6' } } } : {}) },
      } };
    });
    assert.deepEqual(calls, ['POST', 'GET', 'POST']);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0, skippedWorkFields: 1 });
  }
});


test('exports uniquely matched destination status and priority links', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'state', type: 'text', name: 'OpenProject work package status' },
    { _id: 'priority', type: 'text', name: 'OpenProject work package priority' },
  ]);
  const workFields = openProjectExportWorkValues({ customFields: [
    { _id: 'state', value: 'New' }, { _id: 'priority', value: 'High' },
  ] }, mappings);
  assert.deepEqual(workFields, { status: 'New', priority: 'High' });
  const result = await createOpenProjectWorkPackages(credentials, '5',
    ['Confirmed', 'Substituted', 'Omitted'].map(title => ({ cardId: title, title, workFields })), async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        status: { writable: true, _links: { allowedValues: [
          { title: 'New', href: '/api/v3/statuses/8' }, { title: 'New', href: '/api/v3/statuses/9' },
        ] } },
        priority: { writable: true, _embedded: { allowedValues: [
          { name: 'High', _links: { self: { href: '/api/v3/priorities/4' } } },
        ] }, _links: { allowedValues: [
          { title: 'High', href: 'https://invalid.example/api/v3/priorities/3' },
        ] } },
      } } };
      assert.deepEqual(body._links, { priority: { href: '/api/v3/priorities/4' } });
      const confirmed = body.subject === 'Confirmed';
      const substituted = body.subject === 'Substituted';
      return { _type: 'WorkPackage', id: confirmed ? 1 : substituted ? 2 : 3,
        _links: confirmed ? body._links : substituted ? { priority: { href: '/api/v3/priorities/3' } } : {} };
    });
  assert.equal(result.created.length, 3);
  assert.equal(result.skippedWorkFields, 5);
});

test('exports a status from the advertised collection only when the create form confirms it', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const status = { href: '/api/v3/statuses/4' };
  for (const mode of ['absolute', 'foreign', 'validation-error']) {
    const allowed = mode === 'absolute';
    const receipt = { href: (mode === 'foreign' ? 'https://other.example.test/subpath' : credentials.url) + status.href };
    const calls = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { status: 'Ready' } },
    ], async (url, { method, body }) => {
      const path = url.slice(credentials.url.length);
      calls.push(path);
      if (method === 'GET') return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
        { _type: 'Status', id: 4, name: 'Ready', _links: { self: status } },
      ] } };
      if (path.endsWith('/form')) {
        if (body._links?.status) return { _type: 'Form', _embedded: {
          validationErrors: mode === 'validation-error' ? { status: { message: 'Unavailable' } } : {},
          payload: { _links: { status: receipt } },
        } };
        return { _type: 'Form', _embedded: { schema: {
          status: { writable: true, _links: { allowedValues: { href: '/api/v3/statuses' } } },
        } } };
      }
      assert.deepEqual(body._links, allowed ? { status } : undefined);
      return { ...packageResponse(1), _links: allowed ? { status: receipt } : undefined };
    });
    assert.deepEqual(calls, [
      '/api/v3/projects/5/work_packages/form', '/api/v3/statuses',
      '/api/v3/projects/5/work_packages/form', '/api/v3/projects/5/work_packages',
    ]);
    assert.equal(result.skippedWorkFields, allowed ? undefined : 1);
  }
});

test('exports a priority from the collection advertised by the destination form', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'one', title: 'First', workFields: { priority: 'High' } },
  ], async (url, { method, body }) => {
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
      priority: { writable: true, _links: { allowedValues: { href: '/api/v3/priorities' } } },
    } } };
    if (method === 'GET') {
      assert.equal(url, credentials.url + '/api/v3/priorities');
      return { _type: 'Collection', total: 2, count: 2, _embedded: { elements: [4, 5].map(id =>
        ({ _type: 'Priority', id, name: 'High', isActive: id === 4, _links: { self: { href: `/api/v3/priorities/${id}` } } })),
      } };
    }
    assert.deepEqual(body._links, { priority: { href: '/api/v3/priorities/4' } });
    return { ...packageResponse(1), _links: body._links };
  });
  assert.equal(result.skippedWorkFields, undefined);
});

test('uses the matched work package type to resolve the rest of the create schema', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const calls = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'bug', title: 'Bug', workFields: { type: 'Bug', status: 'Open' } },
  ], async (url, { body }) => {
    calls.push(structuredClone(body));
    if (!url.endsWith('/form')) return { ...packageResponse(1), _links: body._links };
    const schema = body._links?.type ? {
      status: { writable: true, _links: { allowedValues: [{ title: 'Open', href: '/api/v3/statuses/9' }] } },
    } : {
      type: { writable: true, _links: { allowedValues: [{ title: 'Bug', href: '/api/v3/types/3' }] } },
      status: { writable: true, _links: { allowedValues: [{ title: 'Open', href: '/api/v3/statuses/2' }] } },
    };
    return { _type: 'Form', _embedded: { schema } };
  });
  const type = { href: '/api/v3/types/3' };
  assert.deepEqual(calls, [
    { subject: 'Bug' },
    { subject: 'Bug', _links: { type } },
    { subject: 'Bug', _links: { type, status: { href: '/api/v3/statuses/9' } } },
  ]);
  assert.deepEqual(result, { created: [{ cardId: 'bug', id: 1 }], remaining: 0 });
});

test('OpenProject export uses the original schema when the type preview rejects the type or points to another project', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const status = id => ({ writable: true, _links: { allowedValues: [{ title: 'Open', href: `/api/v3/statuses/${id}` }] } });
  for (const mode of ['changed-type', 'rejected', 'wrong-project']) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'bug', title: 'Bug', workFields: { type: 'Bug', status: 'Open' } },
    ], async (url, { body }) => {
      if (!url.endsWith('/form')) {
        assert.deepEqual(body._links, { status: { href: '/api/v3/statuses/2' } });
        return { ...packageResponse(1), _links: body._links };
      }
      if (body._links?.type && mode === 'rejected') throw Object.assign(new Error('Invalid type'), { status: 422 });
      return body._links?.type ? { _type: 'Form', _embedded: {
        schema: { status: status(9) }, payload: { _links: {
          type: { href: '/api/v3/types/' + (mode === 'changed-type' ? 4 : 3) },
          project: { href: credentials.url + '/api/v3/projects/' + (mode === 'wrong-project' ? 6 : 5) },
        } },
      } } : { _type: 'Form', _embedded: { schema: {
        type: { writable: true, _links: { allowedValues: [{ title: 'Bug', href: '/api/v3/types/3' }] } }, status: status(2),
      } } };
    });
    assert.equal(result.skippedWorkFields, 1);
    assert.deepEqual(result.created, [{ cardId: 'bug', id: 1 }]);
  }
});

test('exports types advertised through the destination collection and rejects a different workspace', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  for (const workspace of [5, 6]) {
    const calls = [];
    const path = `/api/v3/workspaces/${workspace}/types`;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'bug', title: 'Bug', workFields: { type: 'Bug' } },
    ], async (url, { method, body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        type: { writable: true, _links: { allowedValues: { href: path } } },
      } } };
      if (method === 'GET') {
        calls.push(url.slice(credentials.url.length));
        return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
          { _type: 'Type', id: 3, name: 'Bug', _links: { self: { href: '/api/v3/types/3' } } },
        ] } };
      }
      assert.deepEqual(body._links, workspace === 5 ? { type: { href: '/api/v3/types/3' } } : undefined);
      return { ...packageResponse(1), _links: body._links };
    });
    assert.deepEqual(calls, workspace === 5 ? [path] : []);
    assert.equal(result.skippedWorkFields, workspace === 5 ? undefined : 1);
  }
});

test('exports mapped target and observed versions with the destination link shape', async () => {
  const { createOpenProjectWorkPackages, openProjectExportLabelValues } = await import('../models/lib/openProjectApiExport.js');
  const workFields = openProjectExportLabelValues(['version:Next', 'observed-in:Last', 'unrelated', 'version:Next']);
  assert.deepEqual(workFields, { targetVersions: ['Next'], observedInVersions: ['Last'] });
  const property = (title, id) => ({ writable: true, _links: { allowedValues: [{ title, href: '/api/v3/versions/' + id }] } });
  for (const target of ['version', 'targetVersions']) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields },
    ], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        [target]: property('Next', 4), observedInVersions: property('Last', 8),
      } } };
      const next = { href: '/api/v3/versions/4' };
      assert.deepEqual(body._links, { [target]: target === 'version' ? next : [next],
        observedInVersions: [{ href: '/api/v3/versions/8' }] });
      return { _type: 'WorkPackage', id: 1, _links: body._links };
    });
    assert.equal(result.skippedWorkFields, undefined);
  }
});

test('exports version labels using the collection advertised by the destination form', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const version = (id, name) => ({ _type: 'Version', id, name, _links: { self: { href: '/api/v3/versions/' + id } } });
  const advertised = '/api/v3/workspaces/5/versions';
  for (const duplicate of [false, true]) {
    const calls = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [{
      cardId: 'one', title: 'First', workFields: { targetVersions: ['Next'], observedInVersions: ['Previous'] },
    }], async (url, { method, body }) => {
      const path = url.slice(credentials.url.length);
      calls.push(path);
      const property = { writable: true, _links: { allowedValues: { href: advertised } } };
      if (path.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        targetVersions: property, observedInVersions: property,
      } } };
      if (method === 'GET') {
        assert.equal(path, advertised);
        const elements = [version(4, 'Next'), version(8, 'Previous'), ...(duplicate ? [version(9, 'Next')] : [])];
        return { _type: 'Collection', total: elements.length, count: elements.length, _embedded: { elements } };
      }
      assert.deepEqual(body._links, {
        ...(duplicate ? {} : { targetVersions: [{ href: '/api/v3/versions/4' }] }),
        observedInVersions: [{ href: '/api/v3/versions/8' }],
      });
      return { _type: 'WorkPackage', id: 1, _links: body._links };
    });
    assert.equal(calls.filter(path => path === advertised).length, 1);
    assert.equal(result.skippedWorkFields, duplicate ? 1 : undefined);
  }
});

test('exports target and observed versions from a complete paginated destination catalog', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const catalog = '/api/v3/workspaces/5/versions';
  const version = (id, name) => ({ _type: 'Version', id, name, _links: { self: { href: '/api/v3/versions/' + id } } });
  for (const mode of ['complete', 'prefixed', 'absolute', 'foreign-catalog', 'foreign-version', 'ambiguous', 'denied', 'unstable', 'wrong-type', 'changed-before-page-one', 'unexpected-first-offset', 'replaced-before-page-one', 'renamed-before-page-one', 'wrong-initial-type', 'wrong-initial-id', 'unexpected-next']) {
    const offsets = [];
    const sent = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { targetVersions: ['Next'], observedInVersions: ['Previous'] } },
      { cardId: 'two', title: 'Second', workFields: { targetVersions: ['Next'], observedInVersions: ['Previous'] } },
    ], async (url, { method, body }) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith('/form')) {
        const href = mode === 'absolute' ? credentials.url + catalog : mode === 'prefixed' ? '/subpath' + catalog : mode === 'foreign-catalog' ? '/other' + catalog : catalog;
        const property = { writable: true, _links: { allowedValues: { href } } };
        return { _type: 'Form', _embedded: { schema: { targetVersions: property, observedInVersions: property } } };
      }
      if (method === 'GET') {
        assert.equal(parsed.pathname, new URL(credentials.url).pathname + catalog);
        const offset = Number(parsed.searchParams.get('offset')) || 0;
        offsets.push(offset);
        if (offset === 2 && mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
        const firstId = offset === 0 && mode === 'replaced-before-page-one' ? 12 : 4;
        const firstName = offset === 0 && mode === 'renamed-before-page-one' ? 'Old name' : 'Next';
        const rows = offset !== 2 ? [version(firstId, firstName)] : [
          { ...version(8, 'Previous'), ...(mode === 'wrong-type' ? { _type: 'Category' } : {}) }, ...(mode === 'ambiguous' ? [version(9, 'Next')] : []),
        ];
        if (offset === 0 && mode === 'wrong-initial-type') rows[0]._type = 'Category';
        if (offset === 0 && mode === 'wrong-initial-id') rows[0].id = 12;
        if (mode === 'absolute') {
          for (const row of rows) row._links.self.href = credentials.url + row._links.self.href;
        } else if (mode === 'prefixed' || mode === 'foreign-version') {
          for (const row of rows) row._links.self.href = (mode === 'prefixed' ? '/subpath' : '/other') + row._links.self.href;
        }
        const total = mode === 'ambiguous' || (mode === 'unstable' && offset === 2) ||
          (mode === 'changed-before-page-one' && offset === 0) ? 3 : 2;
        return { _type: 'Collection', offset: mode === 'unexpected-first-offset' ? 2 : offset || 1,
          ...(mode === 'unexpected-next' && offset === 2 ? { _links: { nextByOffset: { href: catalog + '?offset=3' } } } : {}),
          total, count: rows.length, _embedded: { elements: rows } };
      }
      sent.push(body._links);
      const confirmed = ['prefixed', 'absolute'].includes(mode) ? {
        project: { href: '/subpath/api/v3/projects/5' },
        ...Object.fromEntries(Object.entries(body._links).map(([field, links]) =>
          [field, links.map(link => ({ href: (mode === 'absolute' ? credentials.url : '/subpath') + link.href }))])),
      } : body._links;
      return { _type: 'WorkPackage', id: sent.length, _links: confirmed };
    });
    const complete = ['complete', 'prefixed', 'absolute'].includes(mode);
    const expected = complete || mode === 'ambiguous' ? {
      ...(complete ? { targetVersions: [{ href: '/api/v3/versions/4' }] } : {}),
      observedInVersions: [{ href: '/api/v3/versions/8' }],
    } : undefined;
    assert.deepEqual(offsets, {
      'foreign-catalog': [], 'changed-before-page-one': [0, 1], 'unexpected-first-offset': [0],
    }[mode] || [0, 1, 2]);
    assert.deepEqual(sent, [expected, expected]);
    assert.equal(result.skippedWorkFields, complete ? undefined : mode === 'ambiguous' ? 2 : 4);
  }
});

test('exports categories and project phase from imported labels', async () => {
  const { createOpenProjectWorkPackages, openProjectExportLabelValues } = await import('../models/lib/openProjectApiExport.js');
  const workFields = openProjectExportLabelValues(['OpenProject category: Incident', 'OpenProject phase: Delivery']);
  assert.deepEqual(workFields, { categories: ['Incident'], projectPhase: ['Delivery'] });
  const property = (title, href) => ({
    writable: true, _links: { allowedValues: [{ title, href: credentials.url + href + '/' }] },
  });
  for (const field of ['categories', 'category']) {
    await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields },
    ], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        [field]: property('Incident', '/api/v3/categories/4'),
        projectPhase: property('Delivery', '/api/v3/project_phases/9'),
      } } };
      const category = { href: '/api/v3/categories/4' };
      assert.deepEqual(body._links, { [field]: field === 'category' ? category : [category],
        projectPhase: { href: '/api/v3/project_phases/9' } });
      return { _type: 'WorkPackage', id: 1 };
    });
  }
});

test('OpenProject category export validates prefixed destination catalogs for both category shapes', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const path = '/api/v3/workspaces/5/categories';
  const href = '/api/v3/categories/4';
  for (const [field, owner] of [['category', 5], ['categories', 5], ['categories', 6], ['category', 'foreign']]) {
    const link = { href };
    const expected = owner !== 5 ? undefined : { [field]: field === 'category' ? link : [link] };
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { categories: ['Incident'] } },
    ], async (url, { method, body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        [field]: { writable: true, _links: { allowedValues: { href: credentials.url + path } } },
      } } };
      if (method === 'GET') {
        assert.equal(new URL(url).pathname, '/subpath' + path);
        return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [{
          _type: 'Category', id: 4, name: 'Incident', _links: { self: { href: credentials.url + href },
            project: { href: owner === 'foreign' ? 'https://other.example.test/subpath/api/v3/projects/5'
              : credentials.url + '/api/v3/projects/' + owner } },
        }] } };
      }
      assert.deepEqual(body._links, expected);
      const saved = { href: credentials.url + href };
      return { _type: 'WorkPackage', id: 1, _links: expected ? { [field]: field === 'category' ? saved : [saved] } : undefined };
    });
    assert.equal(result.skippedWorkFields, owner === 5 ? undefined : 1);
  }
});

test('exports the mapped OpenProject phase instead of its older label', async () => {
  const { createOpenProjectWorkPackages, openProjectExportLabelValues, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const labelValues = openProjectExportLabelValues(['OpenProject phase: Planning']);
  const mappings = openProjectExportWorkFields([{ _id: 'phase', type: 'text', name: 'OpenProject project phase' }]);
  const href = '/api/v3/project_phases/9';
  const synced = { syncSourceType: 'openproject', syncLastSource: {
    projectPhase: null, projectPhaseMapping: JSON.stringify(['phase', 'projectPhase', 'text']),
  }, customFields: [] };
  assert.deepEqual(openProjectExportWorkValues(synced, mappings), { projectPhase: null });
  assert.deepEqual(openProjectExportWorkValues({ ...synced, syncLastSource: {
    ...synced.syncLastSource, projectPhase: 'Previously assigned',
  } }, mappings), { projectPhase: null });
  assert.deepEqual(openProjectExportWorkValues({ ...synced, syncLastSource: {
    ...synced.syncLastSource, projectPhaseMapping: JSON.stringify(['removed-field', 'projectPhase', 'text']),
  } }, mappings), {});
  assert.deepEqual(openProjectExportWorkValues({ ...synced, customFields: [{ _id: 'phase', value: 'Delivery' }] },
    mappings), { projectPhase: 'Delivery' });
  for (const [value, expected] of [['Delivery', { href }], [null, { href: null }], ['Unlisted', undefined]]) {
    const workFields = { ...labelValues, ...openProjectExportWorkValues({ customFields: [{ _id: 'phase', value }] }, mappings) };
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'First', workFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          projectPhase: { writable: true, _links: { allowedValues: [{ href, title: 'Delivery' }] } },
        } } };
        assert.deepEqual(body._links?.projectPhase, expected);
        return { _type: 'WorkPackage', id: 1, _links: body._links };
      });
    assert.equal(result.skippedWorkFields, expected ? undefined : 1);
  }
});

test('OpenProject API export maps one priority label and gives a mapped field precedence', async () => {
  const { createOpenProjectWorkPackages, openProjectExportLabelValues, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const labelValues = openProjectExportLabelValues(['priority:High', 'priority:High', 'Unrelated']);
  assert.deepEqual(labelValues, { priority: 'High' });
  assert.deepEqual(openProjectExportLabelValues(['priority:High', 'priority:Low']), {});
  const mappings = openProjectExportWorkFields([{ _id: 'p', type: 'text', name: 'OpenProject work package priority' }]);
  const mapped = openProjectExportWorkValues({ customFields: [{ _id: 'p', value: 'Low' }] }, mappings);
  const choices = [
    { href: '/api/v3/priorities/1', title: 'High' }, { href: '/api/v3/priorities/2', title: 'Low' },
  ];
  for (const [workFields, href] of [[labelValues, choices[0].href], [{ ...labelValues, ...mapped }, choices[1].href]]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'One', workFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          priority: { writable: true, _links: { allowedValues: choices } },
        } } };
        assert.deepEqual(body._links, { priority: { href } });
        return { ...packageResponse(1), _links: body._links };
      });
    assert.equal(result.skippedWorkFields, undefined);
  }
});

test('OpenProject export skips inactive priorities even when the form also offers a titled link', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const href = '/api/v3/priorities/4';
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'one', title: 'Card', workFields: { priority: 'High' } },
  ], async (url, { body }) => {
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
      priority: { writable: true, _links: { allowedValues: [{ href, title: 'High' }] },
        _embedded: { allowedValues: [{ id: 4, name: 'High', isActive: false,
          _links: { self: { href: credentials.url + href } } }] } },
    } } };
    assert.equal(body._links, undefined);
    return packageResponse(1);
  });
  assert.equal(result.skippedWorkFields, 1);
});

test('OpenProject API export respects changed, removed and ambiguous priority labels', async () => {
  const { openProjectExportLabelValues, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([{ _id: 'p', type: 'text', name: 'OpenProject source priority path' }]);
  const href = '/api/v3/priorities/2';
  const card = { syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', credentials.url, '8']),
    customFields: [{ _id: 'p', value: href }],
    syncLastSource: { priority: 'High', priorityReference: href,
      priorityReferenceMapping: JSON.stringify(['p', 'priorityReference', 'text']) },
  };
  const exportWithLabels = labels => {
    const values = openProjectExportLabelValues(labels);
    return { ...values, ...openProjectExportWorkValues(card, mappings, credentials.url, values) };
  };
  assert.deepEqual(exportWithLabels(['priority:High']), { priority: { href } });
  assert.deepEqual(exportWithLabels(['priority:Low']), { priority: 'Low' });
  assert.deepEqual(exportWithLabels([]), {});
  assert.deepEqual(exportWithLabels(['priority:High', 'priority:Low']), {});
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url), { priority: { href } });
});

test('OpenProject API export reuses a verified same-server phase without overriding label edits', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([{ _id: 'ref', type: 'text', name: 'OpenProject source phase path' }]);
  const href = '/api/v3/project_phases/9';
  const card = { syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', credentials.url, '8']),
    customFields: [{ _id: 'ref', value: href }],
    syncLastSource: { projectPhase: 'Delivery', projectPhaseReference: href,
      projectPhaseReferenceMapping: JSON.stringify(['ref', 'projectPhaseReference', 'text']) },
  };
  const labels = { projectPhase: ['Delivery'] };
  const workFields = openProjectExportWorkValues(card, mappings, credentials.url, labels);
  assert.deepEqual(workFields, { projectPhase: { href } });
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url, { projectPhase: ['Edited'] }), {});
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url, {}), {});
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url + '/other', labels), {});
  const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'One', workFields }],
    async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        projectPhase: { writable: true, _links: { allowedValues: [
          { href, title: 'Delivery' }, { href: '/api/v3/project_phases/10', title: 'Delivery' },
        ] } },
      } } };
      assert.deepEqual(body._links, { projectPhase: { href } });
      return { ...packageResponse(1), _links: body._links };
    });
  assert.equal(result.skippedWorkFields, undefined);
});

test('exports the edited OpenProject category field ahead of an older category label', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const definition = { _id: 'category-field', type: 'text', name: 'OpenProject work package category' };
  const mappings = openProjectExportWorkFields([definition]);
  assert.deepEqual([...mappings], [['category', 'category-field']]);
  const allowed = { _type: 'Category', id: 8, name: 'Edited category', _links: { self: { href: '/api/v3/categories/8' } } };
  for (const field of ['category', 'categories']) {
    const path = field === 'category' ? '/api/v3/projects/5/categories' : '/api/v3/workspaces/5/categories';
    for (const value of ['Edited category', null]) {
      const card = { customFields: [{ _id: 'category-field', value }] };
      const workFields = { ...openProjectExportWorkValues(card, mappings), categories: ['Old label'] };
      const result = await createOpenProjectWorkPackages(credentials, '5', [
        { cardId: 'one', title: 'First', workFields },
      ], async (url, { method, body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          [field]: { writable: true, _links: { allowedValues: { href: path } } },
        } } };
        if (method === 'GET') {
          assert.notEqual(value, null, 'an explicit clear needs no category lookup');
          assert.equal(url, credentials.url + path);
          return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [allowed] } };
        }
        const link = { href: value === null ? null : '/api/v3/categories/8' };
        assert.deepEqual(body._links, { [field]: field === 'category' ? link : value === null ? [] : [link] });
        return { _type: 'WorkPackage', id: 1, _links: body._links };
      });
      assert.equal(result.skippedWorkFields, undefined);
    }
  }
});

test('resolves labels from the destination workspace collection', async () => {
  const { createOpenProjectWorkPackages, openProjectExportLabelValues } = await import('../models/lib/openProjectApiExport.js');
  const workFields = openProjectExportLabelValues(['OpenProject label: Urgent', 'Unrelated']);
  assert.deepEqual(workFields, { labels: ['Urgent'] });
  const calls = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'one', title: 'First', workFields },
  ], async (url, { method, body }) => {
    const { pathname, searchParams } = new URL(url);
    calls.push(pathname);
    if (pathname.endsWith('/form') && body?._links) {
      assert.deepEqual(body._links, { labels: [{ href: '/api/v3/labels/8' }] });
      return { _type: 'Form', _embedded: { payload: { _links: body._links } } };
    }
    if (pathname.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
      labels: { writable: true, _links: { allowedValues: { href: credentials.url + '/api/v3/workspaces/5/labels/' } } },
    } } };
    if (method === 'GET') {
      const offset = Number(searchParams.get('offset'));
      const id = offset === 1 ? 3 : 8;
      return { _type: 'Collection', offset, total: 2, _embedded: { elements: [
        { _type: 'Label', id, name: offset === 1 ? 'Other' : 'Urgent', _links: { self: { href: credentials.url + '/api/v3/labels/' + id + '/' } } },
      ] } };
    }
    assert.deepEqual(body._links, { labels: [{ href: '/api/v3/labels/8' }] });
    return { _type: 'WorkPackage', id: 1, _links: body._links };
  });
  assert.equal(calls.filter(path => path.endsWith('/workspaces/5/labels')).length, 2);
  assert.equal(result.skippedWorkFields, undefined);
});

test('OpenProject API export reports labels rejected by the form or omitted from the saved package', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const label = { href: '/api/v3/labels/8' };
  for (const mode of ['missing-label', 'confirmed', 'wrong-project']) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { labels: ['Urgent'] } },
    ], async (url, { method, body }) => {
      assert.equal(method, 'POST');
      if (url.endsWith('/form')) {
        if (!body._links) return { _type: 'Form', _embedded: { schema: {
          labels: { writable: true, _links: { allowedValues: [{ ...label, title: 'Urgent' }] } },
        } } };
        return { _type: 'Form', _embedded: { payload: { _links: { labels: mode === 'missing-label' ? [] : [{ href: credentials.url + label.href }],
          project: { href: credentials.url + '/api/v3/workspaces/' + (mode === 'wrong-project' ? 6 : 5) } } } } };
      }
      assert.deepEqual(body._links, mode === 'confirmed' ? { labels: [label] } : undefined);
      return { _type: 'WorkPackage', id: 1 };
    });
    assert.deepEqual(result.created, [{ cardId: 'one', id: 1 }]);
    assert.equal(result.skippedWorkFields, 1);
  }
});

test('OpenProject API export can create a missing workspace label with the work package', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const existing = { href: '/api/v3/labels/8' };
  const pending = { href: null, title: 'Release' };
  for (const mode of ['confirmed', 'renamed-in-form', 'omitted-on-create', 'duplicate-id', 'creation-denied', 'denied-and-omitted']) {
    const creationDenied = ['creation-denied', 'denied-and-omitted'].includes(mode);
    let fallbackChecks = 0;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { labels: ['urgent', 'Release'] } },
    ], async (url, { method, body }) => {
      const { pathname } = new URL(url);
      if (method === 'GET') {
        assert.equal(pathname, new URL(credentials.url).pathname + '/api/v3/workspaces/5/labels');
        return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
          { _type: 'Label', id: 8, name: 'Urgent', _links: { self: existing } },
        ] } };
      }
      if (pathname.endsWith('/form')) {
        if (!body._links) return { _type: 'Form', _embedded: { schema: {
          labels: { writable: true, _links: { allowedValues: { href: '/api/v3/workspaces/5/labels' } } },
        } } };
        if (body._links.labels.length === 1) {
          fallbackChecks += 1;
          assert.deepEqual(body._links.labels, [existing]);
          return { _type: 'Form', _embedded: { payload: { _links: { labels: creationDenied ? [existing] : [] } } } };
        }
        assert.deepEqual(body._links.labels, [existing, pending]);
        if (creationDenied) return { _type: 'Form', _embedded: { validationErrors: { labels: { message: 'Cannot create label' } } } };
        return { _type: 'Form', _embedded: { payload: { _links: { labels: [
          mode === 'renamed-in-form' ? { ...pending, title: 'Other' } : pending, existing,
        ] } } } };
      }
      assert.equal(pathname, new URL(credentials.url).pathname + '/api/v3/projects/5/work_packages');
      assert.deepEqual(body._links?.labels, mode === 'renamed-in-form' ? undefined : creationDenied ? [existing] : [existing, pending]);
      const labels = mode === 'confirmed' || mode === 'duplicate-id'
        ? [existing, { href: mode === 'confirmed' ? '/api/v3/labels/9' : existing.href, title: 'release' }] : mode === 'denied-and-omitted' ? [] : [existing];
      return { _type: 'WorkPackage', id: 1, _links: { labels } };
    });
    assert.deepEqual(result.created, [{ cardId: 'one', id: 1 }]);
    assert.equal(result.skippedWorkFields, mode === 'confirmed' ? undefined : 1);
    assert.equal(fallbackChecks, creationDenied || mode === 'renamed-in-form' ? 1 : 0);
  }
});

test('ignores a label collection belonging to a different workspace', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'one', title: 'First', workFields: { labels: ['Urgent'] } },
  ], async (url, { method, body }) => {
    assert.equal(method, 'POST');
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
      labels: { writable: true, _links: { allowedValues: { href: '/api/v3/workspaces/6/labels' } } },
    } } };
    assert.deepEqual(body, { subject: 'First' });
    return { _type: 'WorkPackage', id: 1 };
  });
  assert.equal(result.skippedWorkFields, 1);
});

for (const field of ['targetVersions', 'observedInVersions']) {
  test(`exports multiple ${field} only when the create form confirms them`, async () => {
    const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
    const links = [{ href: '/api/v3/versions/4' }, { href: '/api/v3/versions/8' }];
    const titleLinks = [{ title: 'Next' }, { title: 'Later' }];
    const embeddedVersions = [{ id: 4, name: 'Next' }, { id: 8, name: 'Later' }];
    const titles = (versions = embeddedVersions) => ({
      _links: { [field]: titleLinks }, _embedded: { [field]: versions },
    });
    for (const mode of ['accepted', 'prefixed', 'foreign-confirmation', 'wrong-project', 'rejected', 'truncated', 'unstable', 'substituted', 'reordered', 'missing-on-create', 'truncated-on-create', 'embedded', 'ambiguous-embedded']) {
      let checked = 0;
      const result = await createOpenProjectWorkPackages(credentials, '5', [
        { cardId: 'one', title: 'First', workFields: { [field]: ['Next', 'Later'] } },
      ], async (url, { body }) => {
        if (!url.endsWith('/form')) {
          const expected = ['accepted', 'prefixed', 'reordered', 'missing-on-create', 'truncated-on-create', 'embedded', 'ambiguous-embedded'].includes(mode) ? links : mode === 'truncated' ? links.slice(0, 1) : null;
          assert.deepEqual(body._links, expected ? { [field]: expected } : undefined);
          const saved = mode === 'missing-on-create' ? undefined
            : mode === 'truncated-on-create' ? links.slice(0, 1)
              : expected && [...expected].reverse();
          if (mode === 'embedded' || mode === 'ambiguous-embedded') {
            const versions = mode === 'embedded' ? embeddedVersions : [...embeddedVersions, { id: 9, name: 'Next' }];
            return { _type: 'WorkPackage', id: 1, ...titles(versions) };
          }
          return { _type: 'WorkPackage', id: 1, _links: saved ? { [field]: saved } : undefined };
        }
        if (!body._links) return { _type: 'Form', _embedded: { schema: {
          [field]: { writable: true, _links: { allowedValues: links.map((link, index) =>
            ({ href: (mode === 'prefixed' ? '/subpath' : '') + link.href, title: index ? 'Later' : 'Next' })) } },
        } } };
        checked += 1;
        const submitted = body._links[field];
        const confirmed = mode === 'truncated' || (mode === 'unstable' && checked === 1)
          ? submitted.slice(0, 1) : mode === 'substituted' ? [{ href: '/api/v3/versions/99' }] : mode === 'reordered' ? [...submitted].reverse() : submitted;
        const replyLinks = ['prefixed', 'foreign-confirmation'].includes(mode)
          ? confirmed.map(link => ({ href: (mode === 'prefixed' ? '/subpath' : '/other') + link.href })) : confirmed;
        return { _type: 'Form', _embedded: {
          validationErrors: mode === 'rejected' || (mode === 'unstable' && checked === 2) ? { [field]: {} } : {},
          payload: mode === 'embedded' ? titles() : { _links: { [field]: replyLinks,
            project: { href: credentials.url + '/api/v3/workspaces/' + (mode === 'wrong-project' ? 6 : 5) },
          } },
        } };
      });
      assert.equal(checked, ['truncated', 'unstable'].includes(mode) ? 2 : 1);
      assert.equal(result.skippedWorkFields, ['accepted', 'prefixed', 'reordered', 'embedded'].includes(mode) ? undefined : 1);
    }
  });
}

test('OpenProject exports a phase only when untitled choices resolve to a unique destination phase', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const prefix = '/subpath';
  const first = '/api/v3/project_phases/9';
  const second = '/api/v3/project_phases/10';
  for (const mode of ['unique', 'foreign-embedded', 'ambiguous', 'other-project', 'inactive', 'unavailable']) {
    const calls = [];
    let links;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'Review', workFields: { projectPhase: 'Delivery' } },
    ], async (url, { method, body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        projectPhase: { writable: true, _links: { allowedValues: [{ href: credentials.url + first, title: 'Delivery' },
          { href: credentials.url + second }] }, ...(mode === 'foreign-embedded' ? { _embedded: { allowedValues: [{
            _type: 'ProjectPhase', id: 10, name: 'Delivery', _links: {
              self: { href: second }, project: { href: '/api/v3/projects/8' },
            },
          }] } } : {}) },
      } } };
      if (method === 'GET') {
        calls.push(new URL(url).pathname);
        if (mode === 'unavailable') throw Object.assign(new Error('Unavailable'), { status: 404 });
        return { _type: 'ProjectPhase', id: 10, name: mode === 'ambiguous' ? 'Delivery' : 'Review',
          active: mode !== 'inactive', _links: { self: { href: credentials.url + second },
            project: { href: credentials.url + '/api/v3/projects/' + (mode === 'other-project' ? 8 : 5) } } };
      }
      links = body._links;
      return { ...packageResponse(1), _links: links ? { projectPhase: { href: credentials.url + first } } : undefined };
    });
    assert.deepEqual(calls, [prefix + second], mode);
    assert.deepEqual(links, ['unique', 'foreign-embedded'].includes(mode) ? { projectPhase: { href: first } } : undefined, mode);
    assert.equal(result.created.length, 1, mode);
    assert.equal(result.skippedWorkFields, ['unique', 'foreign-embedded'].includes(mode) ? undefined : 1, mode);
  }
});

test('OpenProject assignment matches one destination user and rejects ambiguous or missing matches', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const sent = [];
  let reads = 0;
  const path = '/api/v3/workspaces/5/available_assignees';
  const user = (name, href) => ({ name, _links: { self: { href: credentials.url + href } } });
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'one', title: 'First', assigneeName: 'Alex', responsibleName: 'Jordan' },
    { cardId: 'two', title: 'Second', assigneeName: 'Taylor', responsibleName: 'Taylor' },
    { cardId: 'three', title: 'Third', assigneeName: 'Group' },
    { cardId: 'four', title: 'Fourth', assigneeName: '' },
    { cardId: 'five', title: 'Fifth', assigneeName: 'Taylor', assigneeLogin: 'taylor-2' },
    { cardId: 'six', title: 'Sixth', assigneeName: 'Alex', assigneeLogin: 'taylor-2', responsibleName: 'Jordan' },
    { cardId: 'seven', title: 'Seventh', assigneeName: 'Alex', responsibleName: 'Jordan' },
  ], async (url, { method, body }) => {
    if (url.endsWith('/form')) {
      assert.equal(body.assigneeName, undefined);
      assert.equal(body.assigneeLogin, undefined);
      return { _type: 'Form', _embedded: { schema: {
        assignee: { writable: true, _links: { allowedValues: { href: credentials.url + path } } },
        responsible: { writable: true, _links: { allowedValues: { href: credentials.url + path } } },
      } } };
    }
    if (method === 'GET') {
      reads += 1;
      assert.equal(url, credentials.url + path + '?offset=1&pageSize=100');
      return { _type: 'Collection', offset: 1, total: 5, _embedded: { elements: [
        user('Jordan', '/api/v3/users/15'), user('Alex', '/api/v3/users/11'), user('Taylor', '/api/v3/users/12'),
        { ...user('Taylor', '/api/v3/users/13'), login: 'taylor-2' }, user('Group', '/api/v3/groups/14'),
      ] } };
    }
    sent.push(body);
    const confirmed = body.subject === 'Seventh' ? { assignee: { href: '/api/v3/users/12' } } : body._links;
    return { ...packageResponse(sent.length), _links: confirmed && Object.fromEntries(Object.entries(confirmed)
      .map(([field, { href }]) => [field, { href: credentials.url + href }])) };
  });
  assert.equal(reads, 1);
  assert.deepEqual(sent, [
    { subject: 'First', _links: { assignee: { href: '/api/v3/users/11' }, responsible: { href: '/api/v3/users/15' } } },
    { subject: 'Second' }, { subject: 'Third' }, { subject: 'Fourth' },
    { subject: 'Fifth', _links: { assignee: { href: '/api/v3/users/13' } } },
    { subject: 'Sixth', _links: { responsible: { href: '/api/v3/users/15' } } },
    { subject: 'Seventh', _links: { assignee: { href: '/api/v3/users/11' }, responsible: { href: '/api/v3/users/15' } } },
  ]);
  assert.equal(result.created.length, 7);
  assert.equal(result.skippedWorkFields, 7);
});

test('OpenProject export ignores mismatched user IDs in embedded people choices', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const record = { id: 12, name: 'Alex', login: 'alex', _links: { self: { href: '/api/v3/users/11' } } };
  for (const assigneeLogin of [undefined, 'alex']) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'Card', assigneeName: 'Alex', assigneeLogin },
    ], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        assignee: { writable: true, _embedded: { allowedValues: [record] } },
      } } };
      assert.equal(body._links, undefined);
      return packageResponse(1);
    });
    assert.equal(result.skippedWorkFields, 1);
  }
});

test('exports assignees from complete workspace collections without pagination metadata', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const path = '/api/v3/workspaces/5/available_assignees';
  const assignee = { href: '/api/v3/users/11' };
  for (const mode of ['complete', 'partial', 'mismatched-id']) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', assigneeName: 'Alex' },
    ], async (url, { method, body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        assignee: { writable: true, _links: { allowedValues: { href: path } } },
      } } };
      if (method === 'GET') return {
        _type: 'Collection', total: mode === 'partial' ? 2 : 1, count: 1,
        _embedded: { elements: [{ _type: 'User', id: mode === 'mismatched-id' ? 12 : 11,
          name: 'Alex', _links: { self: assignee } }] },
      };
      assert.deepEqual(body._links, mode === 'complete' ? { assignee } : undefined);
      return { ...packageResponse(1), _links: body._links };
    });
    assert.equal(result.skippedWorkFields, mode === 'complete' ? undefined : 1);
  }
});

test('exports a milestone date only when the selected type confirms the date field', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'milestone', name: 'OpenProject milestone', type: 'checkbox' },
    { _id: 'type', name: 'OpenProject work package type', type: 'text' },
  ]);
  const workFields = openProjectExportWorkValues({ customFields: [
    { _id: 'milestone', value: true }, { _id: 'type', value: 'Gate' },
  ] }, mappings);
  assert.deepEqual(workFields, { milestone: true, type: 'Gate' });
  const type = { href: '/api/v3/types/8' };
  const form = schema => ({ _type: 'Form', _embedded: { schema } });
  for (const [schema, dateFields, skipped, returnedDate] of [
    [{ date: { type: 'Date', writable: true } }, { date: '2026-12-09' }, undefined],
    [{ date: { type: 'Date', writable: true } }, { date: '2026-12-09' }, 1, '2026-12-10'],
    [{ date: { type: 'Date', writable: false } }, {}, 1],
    [{ dueDate: { type: 'Date', writable: true } }, { dueDate: '2026-12-09' }, 1],
  ]) {
    let count = 0;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'milestone', title: 'Release gate', dueAt: '2026-12-09', workFields },
    ], async (url, { body }) => {
      count += 1;
      if (count === 1) {
        assert.match(url, /\/form$/);
        assert.deepEqual(body, { subject: 'Release gate' });
        return form({ type: { writable: true, _links: { allowedValues: [{ ...type, title: 'Gate' }] } } });
      }
      if (count === 2) {
        assert.match(url, /\/form$/);
        assert.deepEqual(body, { subject: 'Release gate', _links: { type } });
        return form(schema);
      }
      assert.equal(url, credentials.url + '/api/v3/projects/5/work_packages');
      assert.deepEqual(body, { subject: 'Release gate', _links: { type }, ...dateFields });
      return { ...packageResponse(1), ...body, ...(returnedDate && { date: returnedDate }) };
    });
    assert.equal(count, 3);
    assert.equal(result.skippedWorkFields, skipped);
  }
});

test('exports budget names only when the create schema offers a unique writable budget', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const definition = { _id: 'budget', name: 'OpenProject budget name', type: 'text' };
  const mappings = openProjectExportWorkFields([definition]);
  assert.equal(openProjectExportWorkFields([{ ...definition, adminOnly: true }]).size, 0);
  const workFields = openProjectExportWorkValues({ customFields: [{ _id: 'budget', value: 'Operations' }] }, mappings);
  assert.deepEqual(workFields, { budget: 'Operations' });
  const href = '/api/v3/budgets/12';
  const option = { title: 'Operations', href };
  for (const [writable, allowedValues, expected, unconfirmed = false] of [
    [true, [option], { budget: { href } }],
    [true, [option], { budget: { href } }, true],
    [false, [option], undefined],
    [true, [option, { ...option, href: '/api/v3/budgets/13' }], undefined],
    [true, [{ ...option, href: '/api/v3/projects/12' }], undefined],
  ]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields },
    ], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        budget: { writable, _links: { allowedValues } },
      } } };
      assert.deepEqual(body._links, expected);
      return { ...packageResponse(1), _links: unconfirmed ? { budget: { href: '/api/v3/budgets/13' } } : body._links };
    });
    assert.equal(result.created.length, 1);
    assert.equal(result.skippedWorkFields, expected && !unconfirmed ? undefined : 1);
  }
});

test('OpenProject API export accepts prefixed budget choices and confirms the saved assignment', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const prefix = '/subpath';
  const href = '/api/v3/budgets/12';
  const path = prefix + '/api/v3/projects/5/budgets';
  for (const useCatalog of [false, true]) {
    const allowedValues = useCatalog ? { href: path } : [{ title: 'Operations', href: prefix + href }];
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'One', workFields: { budget: 'Operations' } },
    ], async (url, { method, body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        budget: { writable: true, _links: { allowedValues } },
      } } };
      if (method === 'GET') {
        assert.equal(new URL(url).pathname, path);
        return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
          { _type: 'Budget', id: 12, subject: 'Operations', _links: { self: { href: prefix + href } } },
        ] } };
      }
      assert.deepEqual(body._links, { budget: { href } });
      return { ...packageResponse(1), _links: { budget: { href: prefix + href } } };
    });
    assert.equal(result.skippedWorkFields, undefined);
  }
});

test('OpenProject API export reuses a verified same-server budget ID through the create form', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkSourceFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'budget', name: 'OpenProject budget name', type: 'text' },
    { _id: 'ref', name: 'OpenProject source budget path', type: 'text' },
  ]);
  assert.deepEqual(openProjectExportWorkSourceFields(mappings), ['budget', 'budgetReference']);
  const href = '/api/v3/budgets/12';
  const card = { syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', credentials.url, '8']),
    customFields: [{ _id: 'budget', value: 'Operations' }, { _id: 'ref', value: href }],
    syncLastSource: { budget: 'Operations', budgetReference: href, budgetReferenceMapping: '["ref","budgetReference","text"]' },
  };
  const workFields = openProjectExportWorkValues(card, mappings, credentials.url);
  assert.deepEqual(workFields, { budget: { href } });
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url + '/other'), { budget: 'Operations' });
  assert.deepEqual(openProjectExportWorkValues({ ...card, customFields: [
    { _id: 'budget', value: 'Edited' }, card.customFields[1],
  ] }, mappings, credentials.url), { budget: 'Edited' });
  for (const available of [true, false]) {
    const allowedValues = [{ title: 'Operations', href: '/api/v3/budgets/13' }];
    if (available) allowedValues.push({ title: 'Operations', href });
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'One', workFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          budget: { writable: true, _links: { allowedValues } },
        } } };
        assert.deepEqual(body._links, available ? { budget: { href } } : undefined);
        return { ...packageResponse(1), _links: body._links };
      });
    assert.equal(result.skippedWorkFields, available ? undefined : 1);
  }
});

test('OpenProject API export confirms same-server type, status and priority IDs', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkSourceFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const fields = { type: 'types', status: 'statuses', priority: 'priorities' };
  const expected = Object.fromEntries(Object.entries(fields).map(([field, resource]) =>
    [field, { href: '/api/v3/' + resource + '/2' }]));
  const mappings = openProjectExportWorkFields(Object.keys(fields).map(field =>
    ({ _id: field, name: 'OpenProject source ' + field + ' path', type: 'text' })));
  const card = { syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', credentials.url, '8']),
    customFields: Object.entries(expected).map(([field, link]) => ({ _id: field, value: link.href })),
    syncLastSource: Object.fromEntries(Object.entries(expected).flatMap(([field, link]) => [
      [field + 'Reference', link.href], [field + 'ReferenceMapping', JSON.stringify([field, field + 'Reference', 'text'])],
    ])),
  };
  assert.deepEqual(openProjectExportWorkSourceFields(mappings),
    ['typeReference', 'type', 'statusReference', 'status', 'priorityReference', 'priority']);
  const workFields = openProjectExportWorkValues(card, mappings, credentials.url);
  assert.deepEqual(workFields, expected);
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url + '/other'), {});
  const schema = Object.fromEntries(Object.entries(fields).map(([field, resource]) => [field, {
    writable: true, _links: { allowedValues: [1, 2].map(id => ({ title: 'Same', href: '/api/v3/' + resource + '/' + id })) },
  }]));
  for (const confirm of [true, false]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'One', workFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema } };
        assert.deepEqual(body._links, expected);
        return { ...packageResponse(1), _links: confirm ? body._links : { ...body._links, status: null } };
      });
    assert.equal(result.skippedWorkFields, confirm ? undefined : 1);
  }
});

test('OpenProject export resolves absolute type and priority catalogs and completion status', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const prefix = '/subpath';
  const choices = [
    ['type', '/api/v3/workspaces/5/types', 'Type', 'types', 'Bug'],
    ['priority', '/api/v3/priorities', 'Priority', 'priorities', 'High'],
    ['status', '/api/v3/statuses', 'Status', 'statuses', 'Completed'],
  ];
  const schema = Object.fromEntries(choices.map(([field, path]) =>
    [field, { writable: true, _links: { allowedValues: { href: credentials.url + path + '/' } } }]));
  const expected = Object.fromEntries(choices.map(([field, , , resource]) =>
    [field, { href: '/api/v3/' + resource + '/4' }]));
  for (const receiptPrefix of [prefix, credentials.url, 'https://other.example.test/subpath']) {
    let submitted;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'Done', dueComplete: true, workFields: { type: 'Bug', priority: 'High' } },
    ], async (url, { method, body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: { _links: body._links?.status
        ? { status: { href: prefix + body._links.status.href } } : {} }, validationErrors: {} } };
      if (method === 'GET') {
        const [field, , kind, , name] = choices.find(([, path]) => new URL(url).pathname === prefix + path);
        return { _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
          { _type: kind, id: 4, name, isActive: true, isClosed: true, _links: { self: { href: credentials.url + expected[field].href } } },
        ] } };
      }
      submitted = body._links;
      return { ...packageResponse(1), _links: Object.fromEntries(Object.entries(expected)
        .map(([field, { href }]) => [field, { href: receiptPrefix + href }])) };
    });
    assert.deepEqual(submitted, expected);
    assert.equal(result.created.length, 1);
    const confirmed = receiptPrefix !== 'https://other.example.test/subpath';
    assert.equal(result.skippedWorkFields, confirmed ? undefined : 2);
    assert.equal(result.skippedDueComplete, confirmed ? undefined : 1);
  }
});

test('resolves budgets only from a complete collection for the selected project', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const path = '/api/v3/projects/5/budgets';
  for (const [advertisedPath, total, expected] of [[credentials.url + path, 1, true], [path, 2, false], ['/api/v3/projects/8/budgets', 1, false]]) {
    let reads = 0;
    let writes = 0;
    const result = await createOpenProjectWorkPackages(credentials, '5', cards.slice(0, 2).map(card => ({
      ...card, workFields: { budget: 'Operations' },
    })), async (url, { method, body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        budget: { writable: true, _links: { allowedValues: { href: advertisedPath } } },
      } } };
      if (method === 'GET') {
        assert.equal(url, credentials.url + path);
        reads++;
        return { _type: 'Collection', total, count: 1, _embedded: { elements: [
          { _type: 'Budget', id: 12, subject: 'Operations', _links: { self: { href: credentials.url + '/api/v3/budgets/12' } } },
        ] } };
      }
      assert.deepEqual(body._links, expected ? { budget: { href: '/api/v3/budgets/12' } } : undefined);
      return { ...packageResponse(++writes), _links: body._links };
    });
    assert.equal(reads, advertisedPath.endsWith(path) ? 1 : 0);
    assert.equal(result.skippedWorkFields, expected ? undefined : 2);
  }
});

test('exports mapped budget and category clears only for writable optional destination fields', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'budget', name: 'OpenProject budget name', type: 'text' },
    { _id: 'category', name: 'OpenProject work package category', type: 'text' },
  ]);
  const card = { customFields: [], syncSourceType: 'openproject', syncLastSource: {
    budget: null, budgetMapping: '["budget","budget","text"]',
    category: null, categoryMapping: '["category","category","text"]',
  } };
  const workFields = { categories: ['Old label'], ...openProjectExportWorkValues(card, mappings) };
  assert.deepEqual(workFields, { categories: ['Old label'], budget: null, category: null });
  for (const [writable, required, confirmed] of [[true, false, true], [true, false, false], [true, true, false], [false, false, false]]) {
    const allowed = writable && !required;
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], workFields }],
      async (url, { method, body }) => {
        assert.equal(method, 'POST', 'clears need no lookup');
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          budget: { writable, required, _links: { allowedValues: { href: '/api/v3/projects/5/budgets' } } },
          category: { writable, required },
        } } };
        assert.deepEqual(body._links, allowed ? { budget: { href: null }, category: { href: null } } : undefined);
        return { ...packageResponse(1), _links: confirmed ? { budget: null, category: { href: null } }
          : { category: { href: '/api/v3/categories/8' } } };
      });
    assert.equal(result.skippedWorkFields, confirmed ? undefined : 2);
    assert.equal(result.created.length, 1);
  }
});

test('clears a writable categories collection only when the create form permits an empty list', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const workFields = { category: null };
  for (const required of [true, false]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], workFields }],
      async (url, { method, body }) => {
        assert.equal(method, 'POST');
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          categories: { writable: true, required },
        } } };
        assert.deepEqual(body._links, required ? undefined : { categories: [] });
        return { ...packageResponse(1), _links: body._links };
      });
    assert.equal(result.created.length, 1);
    assert.equal(result.skippedWorkFields, required ? 1 : undefined);
  }
});

test('exports completed cards only to a unique closed status confirmed by the create form', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const status = (id, isClosed) => ({
    _type: 'Status', id, isClosed, _links: { self: { href: '/api/v3/statuses/' + id } },
  });
  const ready = status(4, false);
  const done = status(6, true);
  const accepted = status(7, true);
  for (const [options, denied, ignored] of [
    [[ready, done], false, false], [[ready, done], true, false],
    [[ready, done, accepted], false, false], [[ready, done], false, true],
  ]) {
    const calls = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'complete', title: 'Completed without a date', dueComplete: true },
      { cardId: 'open', title: 'Open', dueComplete: false },
    ], async (url, { method, body }) => {
      if (method === 'GET') return {
        _type: 'Collection', total: options.length, count: options.length, _embedded: { elements: options },
      };
      if (url.endsWith('/form')) {
        if (body._links?.status) return { _type: 'Form', _embedded: {
          payload: body, validationErrors: denied ? { status: {} } : {},
        } };
        return { _type: 'Form', _embedded: { schema: {
          status: { writable: true, _links: { allowedValues: { href: '/api/v3/statuses' } } },
        } } };
      }
      calls.push(body);
      const created = packageResponse(calls.length);
      if (!ignored && body._links?.status) created._links.status = body._links.status;
      return created;
    });
    const allowed = options.length === 2 && !denied;
    assert.deepEqual(calls, [
      { subject: 'Completed without a date', ...(allowed ? { _links: { status: done._links.self } } : {}) },
      { subject: 'Open' },
    ]);
    assert.equal(result.skippedDueComplete, allowed && !ignored ? undefined : 1);
  }
});

test('exports compatible scalar custom fields using the destination schema and form confirmation', async () => {
  const { createOpenProjectWorkPackages, openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  const longName = 'R'.repeat(100);
  const ambiguousPrefix = 'F'.repeat(100);
  const definitions = [
    { _id: 'count', name: 'Count', type: 'number' },
    { _id: 'flag', name: 'Approved', type: 'checkbox' },
    { _id: 'date', name: 'Review day', type: 'date', settings: { openProjectDateOnly: true } },
    { _id: 'notes', name: 'Notes', type: 'text', settings: { openProjectFormattable: true } },
    { _id: 'plain-notes', name: 'Notes', type: 'text' },
    { _id: 'duplicate-count', name: 'Count', type: 'number' },
    { _id: 'ambiguous', name: 'Ambiguous', type: 'text' },
    { _id: 'blocked', name: 'Rejected', type: 'text' },
    { _id: 'secret', name: 'Secret', type: 'text', adminOnly: true },
    { _id: 'long', name: longName, type: 'text' },
    { _id: 'long-ambiguous', name: ambiguousPrefix, type: 'text' },
  ];
  const scalarFields = openProjectExportScalarFields({ customFields: [
    { _id: 'count', value: 0 }, { _id: 'flag', value: false }, { _id: 'date', value: new Date('2028-02-29T00:00:00Z') },
    { _id: 'notes', value: '**Reviewed**' }, { _id: 'ambiguous', value: 'Two matches' },
    { _id: 'plain-notes', value: 'Plain review' }, { _id: 'duplicate-count', value: 42 },
    { _id: 'blocked', value: 'Rejected by form' }, { _id: 'secret', value: 'Board admin only' },
    { _id: 'long', value: 'Mapped' }, { _id: 'long-ambiguous', value: 'Ambiguous' },
  ] }, definitions);
  const schema = Object.fromEntries([
    ['Count', 'Integer'], ['Approved', 'Boolean'], ['Review day', 'Date'], ['Notes', 'Formattable'],
    ['Ambiguous', 'String'], ['Ambiguous', 'String'], ['Rejected', 'String'], ['Secret', 'String'], ['Notes', 'String'],
    [` ${longName} details `, 'String'], [`${ambiguousPrefix} one`, 'String'], [`${ambiguousPrefix} two`, 'String'],
  ].map(([name, type], index) => ['customField' + (index + 7), { name, type, writable: true }]));
  const sent = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'item', title: 'Review', scalarFields },
  ], async (url, { body }) => {
    sent.push(structuredClone(body));
    if (url.endsWith('/form')) return body.customField8 === undefined
      ? { _type: 'Form', _embedded: { schema } }
      : { _type: 'Form', _embedded: { payload: body, validationErrors: { customField13: {} } } };
    return { ...packageResponse(9), ...body };
  });
  assert.deepEqual(sent, [
    { subject: 'Review' },
    { subject: 'Review', customField8: false, customField9: '2028-02-29',
      customField10: { raw: '**Reviewed**' }, customField13: 'Rejected by form', customField15: 'Plain review', customField16: 'Mapped' },
    { subject: 'Review', customField8: false, customField9: '2028-02-29',
      customField10: { raw: '**Reviewed**' }, customField15: 'Plain review', customField16: 'Mapped' },
  ]);
  assert.equal(result.skippedWorkFields, 5);
});

test('exports disambiguated imported OpenProject names when destination types distinguish them', async () => {
  const { createOpenProjectWorkPackages, openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const schema = {
    customField7: { name: 'Review', type: 'Integer', writable: true },
    customField8: { name: 'Review', type: 'String', writable: true },
    customField9: { name: 'Detail', type: 'String', writable: true },
    customField10: { name: 'Detail', type: 'String', writable: true },
  };
  const [task] = parseOpenProject({ _embedded: { schemas: [schema], elements: [{ id: 1, subject: 'Review',
    customField7: 3, customField8: 'Approved', customField9: 'Ambiguous',
  }] } }).tasks;
  const definitions = Object.entries(task.custom_fields).map(([name, value]) => ({ _id: name, name,
    type: typeof value === 'number' ? 'number' : 'text' }));
  const scalarFields = openProjectExportScalarFields({ customFields: Object.entries(task.custom_fields).map(([name, value]) =>
    ({ _id: name, value })) }, definitions);
  const saved = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'review', title: 'Review', scalarFields }], async (url, { body }) => {
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: body } };
    saved.push(body);
    return { ...packageResponse(9), ...body };
  });
  assert.deepEqual(saved, [{ subject: 'Review', customField7: 3, customField8: 'Approved' }]);
  assert.equal(result.skippedWorkFields, 1);
});

test('exports explicit scalar custom field clears only when the create form confirms them', async () => {
  const { createOpenProjectWorkPackages, openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  const definitions = ['Count', 'Required', 'Read only', 'Adjusted', 'Wrong type'].map((name, index) =>
    ({ _id: String(index), name, type: 'number',
      ...([0, 4].includes(index) ? { settings: { openProjectScalarType: 'Integer' } } : {}) }));
  definitions.push({ _id: 'approved', name: 'Approved', type: 'checkbox' },
    { _id: 'summary', name: 'Summary', type: 'text' },
    { _id: 'rich', name: 'Rich text', type: 'text' },
    { _id: 'notes', name: 'Notes', type: 'text', settings: { openProjectFormattable: true } },
    { _id: 'link', name: 'Link', type: 'text', settings: { openProjectLink: true } },
    { _id: 'day', name: 'Day', type: 'date', settings: { openProjectDateOnly: true } },
    { _id: 'timestamp', name: 'Timestamp', type: 'date' });
  const scalarFields = openProjectExportScalarFields({ customFields: definitions.map(({ _id }) =>
    ({ _id, value: null })) }, definitions);
  const schema = {
    customField7: { name: 'Count', type: 'Integer', writable: true, required: false },
    customField8: { name: 'Required', type: 'Float', writable: true, required: true },
    customField9: { name: 'Read only', type: 'Float', writable: false, required: false },
    customField10: { name: 'Adjusted', type: 'Float', writable: true, required: false },
    customField11: { name: 'Wrong type', type: 'Float', writable: true, required: false },
    customField12: { name: 'Count', type: 'Float', writable: true, required: false },
    customField13: { name: 'Approved', type: 'Boolean', writable: true, required: false },
    customField14: { name: 'Summary', type: 'String', writable: true, required: false },
    customField15: { name: 'Rich text', type: 'Formattable', writable: true, required: false },
    customField16: { name: 'Notes', type: 'Formattable', writable: true, required: false },
    customField17: { name: 'Link', type: 'Link', writable: true, required: false },
    customField18: { name: 'Day', type: 'Date', writable: true, required: false },
    customField19: { name: 'Timestamp', type: 'DateTime', writable: true, required: false },
  };
  const sent = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'item', title: 'Review', scalarFields },
  ], async (url, { body }) => {
    sent.push(structuredClone(body));
    if (url.endsWith('/form')) return body.customField7 === undefined
      ? { _type: 'Form', _embedded: { schema } }
      : { _type: 'Form', _embedded: { payload: { ...body, customField10: 0 } } };
    return { ...packageResponse(9), ...body };
  });
  assert.deepEqual(sent, [
    { subject: 'Review' },
    { subject: 'Review', customField7: null, customField10: null, customField13: null, customField14: null,
      customField16: null, customField17: null, customField18: null, customField19: null },
    { subject: 'Review', customField7: null, customField13: null, customField14: null,
      customField16: null, customField17: null, customField18: null, customField19: null },
  ]);
  assert.equal(result.skippedWorkFields, 5);
});

test('exports uniquely matched OpenProject custom choices and skips incomplete selections', async () => {
  const { createOpenProjectWorkPackages, openProjectExportChoiceFields } = await import('../models/lib/openProjectApiExport.js');
  const definition = (_id, name, type, dropdownItems) => ({ _id, name, type, settings: { dropdownItems } });
  const choice = (_id, name, openProjectHref) => ({ _id, name, openProjectHref });
  const definitions = [
    definition('list', 'Phase', 'dropdown', [choice('1', 'Review', '/api/v3/custom_options/900')]),
    definition('phase-version', 'Phase', 'dropdown', [choice('1', 'First', '/api/v3/versions/900')]),
    definition('versions', 'Releases', 'dropdownMultiSelect', [choice('1', 'First'), choice('2', 'Second')]),
    definition('hierarchy', 'Area', 'dropdown', [choice('1', 'Cooling', '/api/v3/custom_field_items/90')]),
    definition('incomplete', 'Flags', 'dropdownMultiSelect', [choice('1', 'Ready')]),
    definition('people', 'Reviewer', 'dropdown', [choice('1', 'Pat', '/api/v3/users/900')]),
  ];
  const choiceFields = openProjectExportChoiceFields({ customFields: [
    { _id: 'list', value: '1' }, { _id: 'versions', value: ['1', '2'] }, { _id: 'hierarchy', value: '1' },
    { _id: 'phase-version', value: '1' },
    { _id: 'incomplete', value: ['1', '2'] }, { _id: 'people', value: '1' },
  ] }, definitions);
  const versionsPath = '/api/v3/workspaces/5/versions';
  const itemsPath = '/api/v3/custom_fields/9/items?project=5';
  const link = (href, title) => ({ href, title });
  const schema = {
    customField7: { name: 'Phase', type: 'CustomOption', writable: true, location: '_links',
      _links: { allowedValues: [link('/api/v3/custom_options/1', 'Review'), link('/api/v3/custom_options/2', 'Done')] } },
    customField8: { name: 'Releases', type: '[]Version', writable: true, _links: { allowedValues: link(versionsPath) } },
    customField9: { name: 'Area', type: 'CustomField::Hierarchy::Item', writable: true,
      _links: { allowedValues: link(itemsPath) } },
    customField11: { name: 'Phase', type: 'Version', writable: true, _links: { allowedValues: link(versionsPath) } },
    customField12: { name: 'Releases', type: 'Version', writable: true },
    customField10: { name: 'Flags', type: '[]CustomOption', writable: true,
      _links: { allowedValues: [link('/api/v3/custom_options/10', 'Ready')] } },
  };
  const expected = {
    customField7: { href: '/api/v3/custom_options/1' },
    customField8: [{ href: '/api/v3/versions/5' }, { href: '/api/v3/versions/6' }],
    customField9: { href: '/api/v3/custom_field_items/7' },
    customField11: { href: '/api/v3/versions/5' },
  };
  const rows = elements => ({ _type: 'Collection', total: elements.length, _embedded: { elements } });
  const saved = [];
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'item', title: 'Review', choiceFields },
  ], async (url, { method, body }) => {
    if (method === 'GET') {
      if (url.endsWith(versionsPath)) return rows(['First', 'Second'].map((name, index) => ({
        name, _links: { self: link('/api/v3/versions/' + (index + 5)) },
      })));
      assert.ok(url.endsWith(itemsPath));
      return rows([{ label: 'Cooling', _links: { self: link('/api/v3/custom_field_items/7') } }]);
    }
    if (url.endsWith('/form')) {
      if (!body._links) return { _type: 'Form', _embedded: { schema } };
      assert.deepEqual(body._links, expected);
      return { _type: 'Form', _embedded: { payload: { _links: { ...expected,
        customField8: [...expected.customField8].reverse(),
      } }, validationErrors: { customField9: {} } } };
    }
    saved.push(structuredClone(body));
    return { ...packageResponse(9), _links: { ...packageResponse(9)._links, ...body._links } };
  });
  assert.deepEqual(saved, [{ subject: 'Review', _links: {
    customField7: expected.customField7, customField8: expected.customField8, customField11: expected.customField11,
  } }]);
  assert.equal(result.skippedWorkFields, 2);
});

test('exports an explicitly emptied OpenProject multi-choice field without reading choices', async () => {
  const { createOpenProjectWorkPackages, openProjectExportChoiceFields } = await import('../models/lib/openProjectApiExport.js');
  const definitions = ['flags', 'people'].map(name => ({ _id: name, name, type: 'dropdownMultiSelect',
    settings: { dropdownItems: [{ _id: '1', openProjectHref: name === 'flags' ? '/api/v3/custom_options/1' : '/api/v3/users/1' }] } }));
  const choiceFields = openProjectExportChoiceFields({ customFields: definitions.map(({ _id }) => ({ _id, value: [] })) }, definitions);
  assert.deepEqual(choiceFields, [{ name: 'flags', multi: true, choices: [], clearType: 'CustomOption' }]);
  for (const [type, required, confirmed, previewRequired, previewType = type] of [
    ['[]CustomOption', false, true], ['[]CustomOption', false, false],
    ['[]CustomOption', true, true], ['[]Version', false, true], ['[]CustomOption', false, true, true],
    ['[]CustomOption', false, true, false, '[]Version'],
  ]) {
    const sent = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], choiceFields }],
      async (url, { method, body }) => {
        assert.equal(method, 'POST');
        if (url.endsWith('/form')) {
          if (!body._links) return { _type: 'Form', _embedded: { schema: {
            customField7: { type, required, writable: true, name: 'flags' },
          } } };
          assert.deepEqual(body._links, { customField7: [] });
          return { _type: 'Form', _embedded: { payload: { _links: confirmed ? body._links : {} },
            schema: { customField7: { type: previewType, writable: true, required: previewRequired } } } };
        }
        sent.push(body._links);
        return { ...packageResponse(1), _links: body._links };
      });
    const applied = type === '[]CustomOption' && !required && confirmed && !previewRequired && previewType === type;
    assert.deepEqual(sent, [applied ? { customField7: [] } : undefined]);
    assert.equal(result.skippedWorkFields, applied ? undefined : 1);
  }
});

test('exports an explicitly cleared OpenProject single-choice field as a null link', async () => {
  const { createOpenProjectWorkPackages, openProjectExportChoiceFields } = await import('../models/lib/openProjectApiExport.js');
  const definition = { _id: 'material', name: 'Material', type: 'dropdown', settings: { openProjectEmptyChoiceResource: 'custom_options' } };
  const choiceFields = openProjectExportChoiceFields({ customFields: [{ _id: 'material', value: '' }] }, [definition]);
  assert.deepEqual(choiceFields, [{ name: 'Material', multi: false, choices: [], clearType: 'CustomOption' }]);
  const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], choiceFields }],
    async (url, { method, body }) => {
      assert.equal(method, 'POST');
      if (url.endsWith('/form') && !body._links) return { _type: 'Form', _embedded: { schema: {
        customField7: { type: 'CustomOption', name: 'Material', writable: true, required: false },
      } } };
      assert.deepEqual(body._links, { customField7: { href: null } });
      const _links = { customField7: null };
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { payload: { _links } } };
      return { ...packageResponse(1), _links };
    });
  assert.equal(result.skippedWorkFields, undefined);
});

for (const settings of [{ openProjectLink: true }, { jiraUrl: true }]) {
  test(`exports ${Object.keys(settings)[0]} as a scalar Link, preserving its query and fragment`, async () => {
    const { createOpenProjectWorkPackages, openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
    const url = 'https://example.test/review?a=1&b=2#notes';
    const definitions = [{ _id: 'link', name: 'Review URL', type: 'text', settings }];
    const schema = { customField7: { name: 'Review URL', type: 'Link', writable: true } };
    const sent = [];
    const cards = [url, 'mailto:review@example.test', 'https://user:password@example.test/review'].map((value, index) => ({
      cardId: String(index + 1), title: 'Review', scalarFields: openProjectExportScalarFields({
        customFields: [{ _id: 'link', value }],
      }, definitions),
    }));
    const result = await createOpenProjectWorkPackages(credentials, '5', cards, async (endpoint, { body }) => {
      if (endpoint.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: body } };
      sent.push(structuredClone(body));
      return { ...packageResponse(sent.length), ...body };
    });
    assert.deepEqual(sent, [{ subject: 'Review', customField7: url }, { subject: 'Review' }, { subject: 'Review' }]);
    assert.equal(result.skippedWorkFields, 2);
  });
}

test('OpenProject DateTime values require a valid calendar date and explicit offset', async () => {
  const { scalarWorkValue, sameScalarWorkValue } = await import('../models/lib/openProjectApiExport.js');
  const expected = '2028-03-01T00:00:00.000Z';
  for (const invalid of ['2028-03-01', '2028-03-01T00:00:00', '2028-02-30T00:00:00Z']) {
    assert.equal(scalarWorkValue('date', invalid, 'DateTime'), undefined);
    assert.equal(sameScalarWorkValue(invalid, expected, 'DateTime'), false);
  }
  const offset = '2028-03-01T02:00:00+02:00';
  assert.equal(scalarWorkValue('date', offset, 'DateTime'), offset);
  assert.equal(sameScalarWorkValue(offset, expected, 'DateTime'), true);
  const precise = '2028-03-01T00:00:00.123456780Z';
  assert.equal(sameScalarWorkValue('2028-03-01T02:00:00.12345678+02:00', precise, 'DateTime'), true);
  assert.equal(sameScalarWorkValue('2028-03-01T00:00:00.123456781Z', precise, 'DateTime'), false);
  assert.equal(sameScalarWorkValue('2028-03-01T00:00:00.123Z', precise, 'DateTime'), false);
});

test('exports source timestamps only when the OpenProject form and created work package confirm them', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } = await import('../models/lib/openProjectApiExport.js');
  const createdAt = '2028-02-29T04:05:06.789Z';
  const updatedAt = '2028-03-01T04:05:06.789+01:00';
  const definitions = [
    { _id: 'created', name: 'OpenProject source creation time', type: 'text' },
    { _id: 'updated', name: 'OpenProject last updated', type: 'text' },
    { _id: 'customUpdated', name: 'OpenProject last updated', type: 'text', settings: { openProjectScalarType: 'String' } },
    { _id: 'work', name: 'Estimated time (hours)', type: 'number' },
  ];
  const fields = openProjectExportWorkFields(definitions, { dates: true, customFields: false });
  assert.deepEqual([...fields], [['createdAt', 'created'], ['updatedAt', 'updated']]);
  assert.deepEqual([...openProjectExportWorkFields(definitions, { dates: false, customFields: true })], [['estimatedTime', 'work']]);
  const workFields = openProjectExportWorkValues({ customFields: [
    { _id: 'created', value: createdAt }, { _id: 'updated', value: updatedAt },
  ] }, fields);
  for (const mode of ['allowed', 'read-only', 'form-rejected', 'response-different']) {
    const posted = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'item', title: 'Source times', workFields },
    ], async (url, { body }) => {
      if (url.endsWith('/form')) {
        const schema = {
          createdAt: { writable: true, type: 'DateTime' },
          updatedAt: { writable: mode !== 'read-only', type: 'DateTime' },
        };
        return { _type: 'Form', _embedded: { schema, payload: body,
          validationErrors: mode === 'form-rejected' ? { updatedAt: {} } : {},
        } };
      }
      posted.push(structuredClone(body));
      return { ...packageResponse(9), createdAt,
        updatedAt: mode === 'response-different' ? createdAt : '2028-03-01T03:05:06.789Z' };
    });
    const attemptedUpdate = mode === 'allowed' || mode === 'response-different';
    assert.deepEqual(posted, [{ subject: 'Source times', createdAt, ...(attemptedUpdate ? { updatedAt } : {}) }]);
    assert.equal(result.skippedWorkFields, mode === 'allowed' ? undefined : 1);
  }
});

test('exports the source OpenProject author only when one user matches and the create form accepts it', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const path = '/api/v3/workspaces/5/available_assignees';
  const self = { href: '/api/v3/users/11' };
  const author = { _type: 'User', name: 'Original Author', _links: { self } };
  for (const mode of ['accepted', 'embedded title', 'ambiguous', 'denied', 'different author']) {
    const saved = [];
    let triedAuthor = false;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'item', title: 'Source author', authorName: author.name },
    ], async (url, { method, body }) => {
      if (method === 'GET') {
        assert.notEqual(mode, 'embedded title');
        assert.equal(new URL(url).pathname, '/subpath' + path);
        const elements = mode === 'ambiguous' ? [author, { ...author, _links: { self: { href: '/api/v3/users/12' } } }] : [author];
        return { _type: 'Collection', count: elements.length, total: elements.length, _embedded: { elements } };
      }
      if (url.endsWith('/form')) {
        if (!body._links?.author) return { _type: 'Form', _embedded: { schema: {
          author: { type: 'User', location: '_links', writable: false,
            ...(mode === 'embedded title' ? { _embedded: { allowedValues: [{
              _type: 'User', _links: { self: { ...self, title: author.name } },
            }] } } : {}),
          },
          assignee: { _links: { allowedValues: { href: path } } },
        } } };
        triedAuthor = true;
        return { _type: 'Form', _embedded: { payload: body,
          validationErrors: mode === 'denied' ? { author: {} } : {},
        } };
      }
      saved.push(structuredClone(body));
      return { ...packageResponse(9), _links: { ...packageResponse(9)._links,
        author: mode === 'different author' ? { href: '/api/v3/users/99' } : body._links?.author,
      } };
    });
    const writeAuthor = ['accepted', 'embedded title', 'different author'].includes(mode);
    assert.deepEqual(saved, [{ subject: 'Source author', ...(writeAuthor ? { _links: { author: self } } : {}) }]);
    assert.equal(triedAuthor, mode !== 'ambiguous');
    assert.equal(result.skippedWorkFields, ['accepted', 'embedded title'].includes(mode) ? undefined : 1);
  }
});

test('OpenProject API export uses an exact version reference only when the form allows it', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const choices = [
    { title: 'Same release name', href: '/api/v3/versions/4' },
    { title: 'Same release name', href: '/api/v3/versions/8' },
  ];
  for (const [value, expected] of [
    [{ href: '/api/v3/versions/8' }, '/api/v3/versions/8'],
    [{ href: '/api/v3/versions/9' }, undefined],
    ['Same release name', undefined],
  ]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { targetVersions: [value] } },
    ], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        targetVersions: { writable: true, _links: { allowedValues: choices } },
      } } };
      assert.deepEqual(body._links?.targetVersions, expected ? [{ href: expected }] : undefined);
      return { _type: 'WorkPackage', id: 1, _links: body._links };
    });
    assert.equal(result.skippedWorkFields, expected ? undefined : 1);
  }
});

test('OpenProject API export keeps allowed versions when other assignments cannot be resolved', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const first = { href: '/api/v3/versions/4' };
  const second = { href: '/api/v3/versions/8' };
  const allowedValues = [{ ...first, title: 'Next' }, { ...second, title: 'Later' },
    { href: '/api/v3/versions/9', title: 'Ambiguous' }, { href: '/api/v3/versions/10', title: 'Ambiguous' }];
  for (const [field, values, expected] of [
    ['targetVersions', ['Next', 'Missing', second], [first, second]],
    ['observedInVersions', ['Next', 'Missing', 'Later'], [first, second]],
    ['observedInVersions', ['Ambiguous', 'Later'], [second]],
    ['observedInVersions', ['Ambiguous', 'Missing'], undefined],
    ['version', ['Next', 'Missing'], first],
    ['version', ['Next', 'Later', 'Missing'], undefined],
  ]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { [field === 'version' ? 'targetVersions' : field]: values } },
    ], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: {
        schema: { [field]: { writable: true, _links: { allowedValues } } },
        payload: { _links: body._links },
      } };
      assert.deepEqual(body._links?.[field], expected);
      return { _type: 'WorkPackage', id: 1, _links: body._links };
    });
    assert.equal(result.skippedWorkFields, 1);
  }
});

test('OpenProject confirms a legacy title-only version using the embedded record', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const link = { href: '/api/v3/versions/4' };
  const version = { id: 4, name: 'Next', _type: 'Version', _links: { self: link } };
  for (const [embedded, skippedWorkFields] of [[version, undefined], [undefined, 1],
    [{ ...version, id: 8, _links: { self: { href: '/api/v3/versions/8' } } }, 1]]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'Card', workFields: { targetVersions: ['Next'] } },
    ], async (url, { body }) => {
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
        version: { writable: true, _links: { allowedValues: [{ ...link, title: 'Next' }] } },
      } } };
      assert.deepEqual(body._links, { version: link });
      return { ...packageResponse(1), _links: { version: { title: 'Next' } }, _embedded: { version: embedded } };
    });
    assert.deepEqual(result.created, [{ cardId: 'one', id: 1 }]);
    assert.equal(result.skippedWorkFields, skippedWorkFields);
  }
});

test('OpenProject can create a scoped, private version and assign it to exported work', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const releaseCandidates = [
    { name: 'Existing' },
    { name: 'New release', plannedStart: '2028-02-29', plannedEnd: '2028-03-03', notes: 'Release notes' },
    { name: 'Rejected' },
    { name: 'Unconfirmed' },
    { name: 'After uncertainty' },
  ];
  const existing = [{ _type: 'Version', id: 2, name: 'Existing', _links: { self: { href: '/api/v3/versions/2' } } }];
  const formRequests = [];
  const writes = [];
  const projectLink = '/api/v3/projects/5';
  const result = await createOpenProjectWorkPackages(credentials, '5', [
    { cardId: 'one', title: 'First', workFields: { targetVersions: ['New release'] } },
  ], async (url, { method, body }) => {
    if (method === 'GET') {
      assert.ok(url.endsWith('/api/v3/workspaces/5/versions'));
      return { _type: 'Collection', total: existing.length, _embedded: { elements: existing } };
    }
    if (url.endsWith('/versions/form')) {
      formRequests.push(body.name);
      return { _type: 'Form', _embedded: { payload: body,
        validationErrors: body.name === 'Rejected' ? { name: {} } : {} } };
    }
    if (url.endsWith('/versions')) {
      writes.push(body);
      if (body.name === 'Unconfirmed') throw new Error('Connection lost after request');
      const version = { ...body, _type: 'Version', id: 3, _links: { ...body._links, self: { href: '/api/v3/versions/3' } } };
      existing.push(version);
      return version;
    }
    if (url.endsWith('/work_packages/form')) return { _type: 'Form', _embedded: { schema: {
      targetVersions: { writable: true, _links: { allowedValues: existing.map(version => ({
        title: version.name, href: version._links.self.href,
      })) } },
    } } };
    assert.deepEqual(body._links, { targetVersions: [{ href: '/api/v3/versions/3' }] });
    return { _type: 'WorkPackage', id: 1 };
  }, { releaseCandidates });
  assert.deepEqual(formRequests, ['New release', 'Rejected', 'Unconfirmed']);
  assert.deepEqual(writes.map(row => row.name), ['New release', 'Unconfirmed']);
  assert.deepEqual(writes[0], {
    name: 'New release', status: 'open', sharing: 'none', startDate: '2028-02-29', endDate: '2028-03-03',
    description: { raw: 'Release notes' }, _links: { definingProject: { href: projectLink } },
  });
  assert.equal(result.createdVersions, 1);
  assert.equal(result.skippedVersions, 3);
  assert.equal(result.versionOutcomeUnknown, true);
  assert.deepEqual(result.created, [{ cardId: 'one', id: 1 }]);
});

test('OpenProject treats a reused version ID, changed release date or changed status as unconfirmed', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const existing = { _type: 'Version', id: 2, name: 'Existing', _links: { self: { href: '/api/v3/versions/2' } } };
  for (const mode of ['duplicate', 'duplicate-link-only', 'changed-date', 'changed-status']) {
    const calls = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', cards.slice(0, 1), async (url, { method, body }) => {
      if (method === 'GET') return { _type: 'Collection', total: 1, _embedded: {
        elements: [mode === 'duplicate-link-only' ? { ...existing, id: undefined } : existing],
      } };
      if (url.endsWith('/versions/form')) return { _type: 'Form', _embedded: { payload: body } };
      if (url.endsWith('/versions')) {
        calls.push(body.name);
        const id = mode.startsWith('duplicate') ? 2 : 3;
        return { ...body, _type: 'Version', id, endDate: mode === 'changed-date' ? '2028-03-02' : body.endDate,
          status: mode === 'changed-status' ? 'closed' : body.status,
          _links: { ...body._links, self: { href: '/api/v3/versions/' + id } } };
      }
      return packageResponse(1);
    }, { releaseCandidates: [{ name: 'Release', plannedEnd: '2028-03-03' }, { name: 'Another release' }] });
    assert.deepEqual(calls, ['Release']);
    assert.equal(result.createdVersions, undefined);
    assert.equal(result.skippedVersions, 2);
    assert.equal(result.versionOutcomeUnknown, true);
    assert.deepEqual(result.created, [{ cardId: 'one', id: 1 }]);
  }
});

test('OpenProject API export finalizes newly created versions only after confirming every assignment', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const href = '/api/v3/versions/8';
  for (const [status, mode] of [['locked', 'confirmed'], ['closed', 'confirmed'],
    ['locked', 'compact-form'], ['locked', 'wrong-form'], ['locked', 'missing'],
    ['locked', 'defaulted'], ['locked', 'malformed'],
    ['locked', 'absolute'], ['locked', 'prefixed'], ['closed', 'prefixed'], ['locked', 'foreign-form'], ['closed', 'wrong-receipt'], ['closed', 'missing-status']]) {
    const unknown = ['wrong-receipt', 'missing-status'].includes(mode);
    const keepOpen = !unknown && !['confirmed', 'compact-form', 'prefixed', 'absolute'].includes(mode);
    const prefix = mode === 'absolute' ? credentials.url : ['prefixed', 'foreign-form'].includes(mode) ? '/subpath' : '';
    const links = { definingProject: { href: prefix + '/api/v3/projects/5' } };
    let version;
    const writes = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { targetVersions: ['Release'] } },
      { cardId: 'two', title: 'Second', workFields: { targetVersions: ['Release'] } },
    ], async (url, { method, body }) => {
      assert.ok(url.startsWith(credentials.url + '/api/v3/'));
      if (url.endsWith('/workspaces/5/versions')) {
        const elements = prefix ? [{ _type: 'Version', id: 2, name: 'Existing',
          _links: { self: { href: prefix + '/api/v3/versions/2' } } }] : [];
        return { _type: 'Collection', total: elements.length, _embedded: { elements } };
      }
      if (url.endsWith('/versions/form')) return { _type: 'Form', _embedded: { payload: { ...body, _links: links } } };
      if (url.endsWith('/versions')) {
        writes.push('create version');
        assert.equal(body.status, 'open');
        version = { ...body, _type: 'Version', id: 8, _links: { ...links, self: { href: prefix + href } } };
        return version;
      }
      if (url.endsWith('/work_packages/form')) return { _type: 'Form', _embedded: { schema: {
        targetVersions: { writable: mode !== 'defaulted' || body.subject === 'First',
          _links: { allowedValues: [{ ...version._links.self, title: version.name }] } },
      } } };
      if (url.endsWith('/work_packages')) {
        writes.push(body.subject);
        const second = body.subject === 'Second';
        assert.deepEqual(body._links, mode === 'defaulted' && second ? undefined : { targetVersions: [{ href }] });
        const targetVersions = second && mode === 'missing' ? [] : [version._links.self];
        if (second && mode === 'malformed') targetVersions.push(version._links.self);
        return { _type: 'WorkPackage', id: writes.length + 10, _links: { targetVersions } };
      }
      if (url.endsWith('/versions/8/form')) {
        const payload = mode === 'compact-form' ? body : { ...version, ...body };
        if (mode === 'wrong-form') payload.id = 9;
        if (mode === 'foreign-form') payload._links = { ...payload._links, self: { href: '/other' + href } };
        return { _type: 'Form', _embedded: { payload } };
      }
      if (method === 'GET') return version;
      assert.equal(method, 'PATCH');
      writes.push(body.status);
      version = { ...version, ...body };
      if (mode === 'wrong-receipt') return { ...version, id: 9 };
      if (mode === 'missing-status') return { ...version, status: undefined };
      return version;
    }, { releaseCandidates: [{ name: 'Release', status }] });
    assert.deepEqual(writes, ['create version', 'First', 'Second', ...(keepOpen ? [] : [status])]);
    assert.equal(result.createdVersions, 1);
    assert.equal(result.skippedVersionStatuses, keepOpen || unknown ? 1 : undefined);
    assert.equal(result.versionOutcomeUnknown, unknown ? true : undefined);
    assert.equal(version.status, keepOpen ? 'open' : status);
  }
});

test('OpenProject export creates opted-in sharing only when the version form confirms it', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const releaseCandidates = [{ name: 'Release', sharing: 'system' }];
  for (const sharing of ['system', 'none']) {
    let created = 0;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', workFields: { targetVersions: ['Release'] } },
    ], async (url, { method, body }) => {
      if (method === 'GET') return { _type: 'Collection', total: 0, _embedded: { elements: [] } };
      if (url.endsWith('/versions/form')) {
        assert.equal(body.sharing, 'system');
        return { _type: 'Form', _embedded: { payload: { ...body, sharing } } };
      }
      if (url.endsWith('/versions')) {
        created += 1;
        return { ...body, _type: 'Version', id: 8, _links: { ...body._links, self: { href: '/api/v3/versions/8' } } };
      }
      if (url.endsWith('/work_packages/form')) return { _type: 'Form', _embedded: { schema: {} } };
      return { _type: 'WorkPackage', id: 1 };
    }, { releaseCandidates });
    assert.equal(created, Number(sharing === 'system'));
    assert.equal(result.skippedVersions, sharing === 'none' ? 1 : undefined);
  }
});

test('OpenProject API export resolves bare destination option links before confirming selections', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  for (const [type, resource, nameField] of [
    ['CustomOption', 'custom_options', 'value'],
    ['Version', 'versions', 'name'],
  ]) {
    const first = `/api/v3/${resource}/1`;
    const second = `/api/v3/${resource}/2`;
    const schema = {
      customField7: { name: 'Material', type, writable: true, location: '_links',
        _links: { allowedValues: [{ href: first }, { href: second }] } },
    };
    const makeCard = cardId => ({ cardId, title: 'Review', choiceFields: [
      { name: 'Material', multi: false, choices: [{ title: 'Copper', path: `/api/v3/${resource}/900` }] },
    ] });
    for (const mode of ['unique', 'absolute', 'foreign', 'duplicate', 'unavailable', 'wrong-id']) {
      const reads = [];
      const saves = [];
      const forms = [];
      const result = await createOpenProjectWorkPackages(credentials, '5', [makeCard('a'), makeCard('b')],
        async (address, { method, body }) => {
          const { pathname: requestedPath } = new URL(address);
          assert.ok(requestedPath.startsWith('/subpath/'));
          const pathname = requestedPath.slice('/subpath'.length);
          if (method === 'GET') {
            assert.ok([first, second].includes(pathname));
            reads.push(pathname);
            if (pathname === second && mode === 'unavailable') throw Object.assign(new Error('Unavailable'), { status: 404 });
            return { _type: type, id: pathname === first || mode === 'wrong-id' ? 1 : 2,
              [nameField]: pathname === first || mode === 'duplicate' ? 'Copper' : 'Steel',
              _links: { self: { href: pathname } },
            };
          }
          const option = body._links?.customField7;
          const prefix = mode === 'absolute' ? credentials.url : mode === 'foreign' ? 'https://other.example.test/subpath' : '';
          const links = option ? { ...body._links, customField7: { href: prefix + option.href } } : body._links;
          if (pathname.endsWith('/form')) {
            forms.push(structuredClone(body));
            return { _type: 'Form', _embedded: { schema, payload: { ...body, _links: links } } };
          }
          saves.push(structuredClone(body));
          const created = packageResponse(saves.length);
          return { ...created, _links: { ...created._links, ...links } };
        });
      const applied = ['unique', 'absolute'].includes(mode);
      assert.deepEqual(reads, Array(applied || mode === 'foreign' ? 4 : 2).fill([first, second]).flat(), mode);
      const expected = { subject: 'Review', ...(applied ? { _links: { customField7: { href: first } } } : {}) };
      assert.deepEqual(saves, [expected, expected], mode);
      if (applied) assert.deepEqual(forms.filter(body => body._links), [expected, expected]);
      assert.equal(result.skippedWorkFields, applied ? undefined : 2, mode);
    }
  }
});

test('OpenProject API export restores an unambiguous source relation on a selected dependency', async () => {
  const { createOpenProjectWorkPackages, openProjectExportRelationSource } = await import('../models/lib/openProjectApiExport.js');
  const definitions = [
    { _id: 'source', name: 'OpenProject source work package', type: 'text' },
    { _id: 'records', name: 'OpenProject source relation records', type: 'text' },
  ];
  const from = '/api/v3/work_packages/16', to = '/api/v3/work_packages/22';
  const record = { id: 33, type: 'precedes', description: 'Queue after review', lag: -2,
    _links: { from: { href: from }, to: { href: to } } };
  const sourceCard = (server, syncExternalId, customFields) => ({
    customFields, syncExternalId, syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', server, '7']),
  });
  const primary = 'https://tracker.example';
  const makeCards = (duplicate, sameServer, sourceRecord) => [
    { ...cards[0], cardDependencies: [{ cardId: 'two', type: 'related-to' }],
      relationSource: openProjectExportRelationSource(sourceCard(primary, '16', [
        { _id: 'source', value: '/api/v3/work_packages/9' },
        { _id: 'records', value: JSON.stringify(duplicate ? [sourceRecord, { ...sourceRecord, id: 34 }] : [sourceRecord]) },
      ]), definitions) },
    { ...cards[1], relationSource: openProjectExportRelationSource(sourceCard(sameServer ? primary : 'https://other.example', '22', []), definitions) },
  ];
  for (const [duplicate, sameServer, sourceRecord] of [
    [false, true, record], [true, true, record], [false, false, record],
    [false, true, { ...record, type: 'future_relation' }],
  ]) {
    const useSource = !duplicate && sameServer && sourceRecord === record;
    let count = 0;
    const writes = [];
    const result = await createOpenProjectWorkPackages(credentials, '5', makeCards(duplicate, sameServer, sourceRecord), async (url, { body }) => {
      if (!url.endsWith('/relations')) return packageResponse(++count);
      writes.push(body);
      return !useSource ? { _type: 'Relation', id: 1 } : { _type: 'Relation', id: 1,
        type: 'follows', description: body.description, lag: body.lag,
        _links: { from: body._links.to, to: { href: '/api/v3/work_packages/1' } } };
    });
    assert.equal(result.createdDependencies, 1);
    assert.equal(result.skippedWorkFields, duplicate || sourceRecord !== record ? 1 : undefined);
    assert.deepEqual(writes, [{
      ...(!useSource ? { type: 'relates' } : { type: 'precedes', description: 'Queue after review', lag: -2 }),
      _links: { to: { href: '/api/v3/work_packages/2' } },
    }]);
  }
});

test('OpenProject export assigns only an unambiguous project sprint confirmed by the create form', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const sprint = (id, name, project = 5, status = 'active') => ({
    _type: 'Sprint', id, name, _links: {
      self: { href: `${credentials.url}/api/v3/sprints/${id}` },
      definingWorkspace: { href: `${credentials.url}/api/v3/projects/${project}` },
      status: { href: 'urn:openproject-org:api:v3:sprints:status:' + status },
    },
  });
  const href = '/api/v3/sprints/31';
  const confirmed = { _links: { sprint: { href: credentials.url + href } } };
  const titleOnly = { _links: { sprint: { title: 'Sprint A' } } };
  const embedded = id => ({ ...titleOnly, _embedded: { sprint: sprint(id, 'Sprint A') } });
  for (const mode of ['named', 'renamed', 'shared', 'ambiguous', 'denied', 'forbidden-catalog', 'foreign-catalog', 'unconfirmed',
    'embedded', 'title-only-form', 'title-only-receipt', 'wrong-embedded-receipt']) {
    const reference = mode === 'renamed' ? { id: '31' } : { name: 'Sprint A' };
    const catalog = [
      sprint(31, mode === 'renamed' ? 'Renamed' : 'Sprint A'),
      sprint(32, 'Sprint A', 9),
      sprint(33, 'Sprint A', 5, 'completed'),
      ...(mode === 'ambiguous' ? [sprint(34, 'Sprint A')] : []),
    ];
    if (mode === 'foreign-catalog') catalog[0]._links.self.href = 'https://other.example.test/subpath' + href;
    let createdBody;
    let formCalls = 0;
    let legacyReads = 0;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'one', title: 'First', sprint: reference },
    ], async (target, { method, body }) => {
      if (method === 'GET') {
        const url = new URL(target);
        if (url.pathname === '/subpath/api/v3/projects/5/sprints') {
          if (mode === 'shared') return { total: 1, _embedded: { elements: [sprint(31, 'Sprint A', 9)] } };
          throw Object.assign(new Error(), { status: mode === 'forbidden-catalog' ? 403 : 404 });
        }
        assert.equal(url.pathname, '/subpath/api/v3/sprints');
        legacyReads++;
        assert.deepEqual(JSON.parse(url.searchParams.get('filters')), [
          { definingWorkspace: { operator: '=', values: ['5'] } },
        ]);
        return { total: catalog.length, _embedded: { elements: catalog } };
      }
      if (target.endsWith('/form')) {
        formCalls++;
        assert.deepEqual(body._links, { sprint: { href } });
        return { _type: 'Form', _embedded: {
          schema: { sprint: { type: 'Sprint', writable: mode !== 'denied' } },
          payload: mode === 'embedded' ? embedded(31) : mode === 'title-only-form' ? titleOnly : confirmed,
        } };
      }
      assert.equal(target, credentials.url + '/api/v3/projects/5/work_packages');
      createdBody = body;
      const response = packageResponse(1);
      if (mode === 'embedded' || mode === 'wrong-embedded-receipt') {
        return { ...response, ...embedded(mode === 'embedded' ? 31 : 32) };
      }
      if (mode === 'title-only-receipt') return { ...response, ...titleOnly };
      if (mode !== 'unconfirmed' && body._links?.sprint) response._links.sprint = confirmed._links.sprint;
      return response;
    });
    assert.equal(legacyReads, ['shared', 'forbidden-catalog'].includes(mode) ? 0 : 1);
    assert.equal(formCalls, ['ambiguous', 'forbidden-catalog', 'foreign-catalog'].includes(mode) ? 0 : 1);
    const assigned = !['ambiguous', 'denied', 'forbidden-catalog', 'foreign-catalog', 'title-only-form'].includes(mode);
    assert.deepEqual(createdBody, { subject: 'First', ...(assigned ? { _links: { sprint: { href } } } : {}) });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 1 }], remaining: 0,
      ...(['named', 'renamed', 'shared', 'embedded'].includes(mode) ? {} : { skippedSprints: 1 }),
    });
  }
});

test('OpenProject API export confirms an untitled principal choice only when the name is unique', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const prefix = '/subpath';
  const user = '/api/v3/users/16';
  const other = '/api/v3/users/98';
  const group = '/api/v3/groups/24';
  const field = { name: 'Reviewer', type: 'User', writable: true };
  const makeCard = cardId => ({ cardId, title: 'Review', principalFields: [
    { name: 'Reviewer', multi: false, complete: true, choices: [{ title: 'Sam', kind: 'users' }] },
  ] });
  for (const [mode, collection] of [['unique', false], ['unique', true], ['absolute', false], ['foreign', false], ['duplicate', false], ['denied', false]]) {
    const reads = [];
    const saves = [];
    const principals = '/api/v3/principals?pageSize=-1';
    const allowed = [user, other, group].map(href => ({ href: (mode === 'absolute' ? credentials.url : prefix) + href }));
    const result = await createOpenProjectWorkPackages(credentials, '5', [makeCard('a'), makeCard('b')],
      async (address, { method, body }) => {
        const path = address.slice(credentials.url.length);
        if (path === principals) return { _type: 'Collection', total: allowed.length,
          _embedded: { elements: allowed.map(self => ({ _links: { self } })) } };
        if (method === 'GET') {
          reads.push(path);
          assert.ok([user, other].includes(path));
          if (path === other && mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
          const owner = mode === 'absolute' ? credentials.url
            : mode === 'foreign' && path === user ? 'https://foreign.example.test/subpath' : prefix;
          return { _type: 'User', id: Number(path.split('/').pop()),
            name: path === user || mode === 'duplicate' ? 'Sam' : 'Lee', _links: { self: { href: owner + path } } };
        }
        const confirmed = body._links?.customField7 ? { customField7: { href: prefix + body._links.customField7.href } } : {};
        if (path.endsWith('/form')) return { _type: 'Form', _embedded: { payload: { ...body, _links: confirmed },
          schema: { customField7: { ...field, _links: { allowedValues: collection ? { href: prefix + principals } : allowed } } },
        } };
        saves.push(body._links?.customField7);
        const created = packageResponse(saves.length);
        return { ...created, _links: { ...created._links, ...confirmed } };
      });
    const expected = ['unique', 'absolute'].includes(mode) ? { href: user } : undefined;
    assert.deepEqual(reads, Array(expected ? 4 : 2).fill([user, other]).flat());
    assert.deepEqual(saves, [expected, expected]);
    assert.equal(result.skippedWorkFields, expected ? undefined : 2);
  }
});

test('OpenProject export requires the matching source branch for hierarchy labels', async () => {
  const { createOpenProjectWorkPackages, openProjectExportChoiceFields } = await import('../models/lib/openProjectApiExport.js');
  const path = id => '/api/v3/custom_field_items/' + id;
  const source = [{ _id: 'p', name: 'Engineering (E)', openProjectLabel: 'Engineering', openProjectHref: path(80) },
    { _id: 'c', name: 'Review (R)', openProjectLabel: 'Review', openProjectHref: path(81), openProjectParentHref: path(80) }];
  const fields = openProjectExportChoiceFields({ customFields: [{ _id: 'area', value: 'c' }] },
    [{ _id: 'area', name: 'Area', type: 'dropdown', settings: { dropdownItems: source } }]);
  assert.deepEqual(fields[0].choices[0].trail, ['Engineering', 'Review']);
  const convert = dropdownItems => openProjectExportChoiceFields({ customFields: [{ _id: 'area', value: 'c' }] },
    [{ _id: 'area', name: 'Area', type: 'dropdown', settings: { dropdownItems } }]);
  for (const invalid of [[source[1]], [{ ...source[0], openProjectParentHref: path(81) }, source[1]],
    [{ ...source[0], openProjectParentHref: path(99) }, source[1]]]) {
    assert.deepEqual(convert(invalid)[0].choices, [{}]);
  }
  assert.deepEqual(convert([...source, { ...source[0], _id: 'duplicate' }]), []);
  const deep = convert([{ _id: 'root', name: 'Company', openProjectHref: path(79) },
    { ...source[0], openProjectParentHref: path(79) }, source[1]]);
  assert.deepEqual(deep[0].choices[0].trail, ['Company', 'Engineering', 'Review']);
  const collection = '/api/v3/custom_fields/9/items?project=5';
  const schema = { customField9: { name: 'Area', type: 'CustomField::Hierarchy::Item', writable: true,
    _links: { allowedValues: { href: credentials.url + collection } } } };
  const entry = (id, label, parent) => ({ label, _links: {
    self: { href: credentials.url + path(id) }, ...(parent ? { parent: { href: credentials.url + path(parent) } } : {}),
  } });
  for (const mode of ['matched', 'ambiguous', 'missing-parent', 'cycle', 'read-only-preview', 'wrong-branch', 'unverified-branch', 'extra-ancestor', 'missing-grandparent',
    'duplicate-id', 'mismatched-id', 'incomplete-page', 'paged', 'repeated', 'wrong-offset', 'changed-total']) {
    const linked = { customField9: { href: path(7) } };
    const catalog = [entry(5, 'Engineering', mode === 'cycle' ? 7 : undefined),
      entry(6, mode === 'ambiguous' ? 'Engineering' : 'Product'),
      ...(['wrong-branch', 'unverified-branch'].includes(mode) ? [] : [entry(7, 'Review', 5)]),
      entry(8, 'Review', ['missing-parent', 'unverified-branch'].includes(mode) ? 99 : 6)];
    if (mode === 'extra-ancestor' || mode === 'missing-grandparent') {
      catalog[0] = entry(5, 'Engineering', 9);
      if (mode === 'extra-ancestor') catalog.push(entry(9, 'Product'));
    }
    if (mode === 'duplicate-id') catalog.push(entry(6, 'Other'));
    if (mode === 'mismatched-id') catalog[0].id = 999;
    let created;
    const result = await createOpenProjectWorkPackages(credentials, '5', [
      { cardId: 'item', title: 'Review', choiceFields: fields },
    ], async (url, { method, body }) => {
      if (method === 'GET') {
        if (['paged', 'repeated', 'wrong-offset', 'changed-total'].includes(mode)) {
          const second = url.includes('&offset=');
          assert.equal(url, credentials.url + collection + (second ? '&offset=2&pageSize=2' : ''));
          return { _type: 'Collection', total: second && mode === 'changed-total' ? 5 : 4,
            offset: second && mode !== 'wrong-offset' ? 2 : 1, pageSize: 2, count: 2,
            _embedded: { elements: second && mode !== 'repeated' ? catalog.slice(2) : catalog.slice(0, 2) } };
        }
        assert.equal(url, credentials.url + collection);
        return { _type: 'Collection', total: catalog.length, _embedded: { elements: catalog },
          ...(mode === 'incomplete-page' ? { _links: { nextByOffset: { href: collection } } } : {}) };
      }
      const returnedLinks = body._links?.customField9
        ? { customField9: { href: '/subpath' + body._links.customField9.href } } : body._links;
      if (url.endsWith('/form')) {
        const previewSchema = mode === 'read-only-preview' && body._links?.customField9
          ? { customField9: { ...schema.customField9, writable: false } } : schema;
        return { _type: 'Form', _embedded: { schema: previewSchema, payload: { _links: returnedLinks } } };
      }
      created = body;
      return { ...packageResponse(1), _links: returnedLinks };
    });
    const accepted = mode === 'matched' || mode === 'paged';
    assert.deepEqual(created?._links, accepted ? linked : undefined, mode);
    assert.equal(result.skippedWorkFields, accepted ? undefined : 1, mode);
  }
});

test('OpenProject API imports retain list status IDs from unambiguous work package links', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const item = (id, status, title) => ({
    id, subject: 'Work package ' + id, _links: { status: { href: status, title } },
  });
  const doc = { _embedded: { elements: [
    item(1, '/api/v3/statuses/17', 'Ready'),
    item(2, '/api/v3/statuses/17', 'Ready'),
    item(3, '/api/v3/statuses/25', 'Done'),
    item(4, '/api/v3/users/25', 'Done'),
  ] } };
  assert.deepEqual(parseOpenProject(doc).importStatusIds, { Ready: '17' });
  assert.equal(parseOpenProject(doc, undefined, { forSync: true }).importStatusIds, undefined);
  assert.equal(parseOpenProject({ ...doc, wekanLists: ['Ready', 'Done'] }).importStatusIds, undefined);
});

test('exports mapped source version references by portable title and respects explicit clears', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'target', type: 'text', name: 'OpenProject source target versions' },
    { _id: 'observed', type: 'text', name: 'OpenProject source observed versions' },
  ]);
  const reference = { href: '/api/v3/versions/91', title: 'Release' };
  const versions = [{ href: '/api/v3/versions/4', title: 'Release' }, { href: '/api/v3/versions/91', title: 'Unrelated' }];
  const property = { writable: true, required: false, _links: { allowedValues: versions } };
  for (const [source, expected, skipped] of [
    [[reference], [{ href: '/api/v3/versions/4' }], undefined],
    [[], [], undefined],
    [[reference, { ...reference, href: '/api/v3/versions/92' }], undefined, 1],
    [[{ href: reference.href }], undefined, 1],
  ]) {
    const workFields = { targetVersions: ['Unrelated'], observedInVersions: ['Unrelated'],
      ...openProjectExportWorkValues({ customFields: [
        { _id: 'target', value: JSON.stringify(source) }, { _id: 'observed', value: '[]' },
      ] }, mappings),
    };
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'First', workFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          targetVersions: property, observedInVersions: property,
        } } };
        assert.deepEqual(body._links, { ...(expected ? { targetVersions: expected } : {}), observedInVersions: [] });
        return { _type: 'WorkPackage', id: 1, _links: body._links };
      });
    assert.equal(result.skippedWorkFields, skipped);
  }
});

test('OpenProject API export preserves same-name category assignments with verified references', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkSourceFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([{ _id: 'categories', type: 'text', name: 'OpenProject source categories' }]);
  assert.deepEqual(openProjectExportWorkSourceFields(mappings), ['categoryReferences']);
  const allowed = [4, 5].map(id => ({ href: '/api/v3/categories/' + id, title: 'Delivery' }));
  const value = JSON.stringify(allowed);
  const card = { syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', credentials.url, '8']),
    customFields: [{ _id: 'categories', value }],
    syncLastSource: { categoryReferences: value, categoryReferencesMapping: '["categories","categoryReferences","text"]' },
  };
  const expected = { categories: allowed.map(({ href }) => ({ href })) };
  const workFields = openProjectExportWorkValues(card, mappings, credentials.url, { categories: ['Delivery'] });
  assert.deepEqual(workFields, expected);
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url, { categories: ['Other'] }), {});
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url + '/other', { categories: ['Delivery'] }), {});
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url), {});
  for (const choices of [allowed, allowed.slice(0, 1)]) {
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'One', workFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          categories: { writable: true, _links: { allowedValues: choices } },
        } } };
        assert.deepEqual(body._links, choices.length === 2 ? expected : undefined);
        return { _type: 'WorkPackage', id: 1, _links: body._links };
      });
    assert.equal(result.skippedWorkFields, choices.length === 2 ? undefined : 1);
  }
});

test('OpenProject API export uses verified same-server IDs for same-title version references', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkSourceFields, openProjectExportWorkValues } =
    await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([
    { _id: 'target', type: 'text', name: 'OpenProject source target versions' },
    { _id: 'observed', type: 'text', name: 'OpenProject source observed versions' },
  ]);
  assert.deepEqual(openProjectExportWorkSourceFields(mappings), ['targetVersionReferences', 'observedVersionReferences']);
  const choices = [4, 5].map(id => ({ href: '/api/v3/versions/' + id, title: 'Release' }));
  const target = JSON.stringify([choices[0]]);
  const observed = JSON.stringify([choices[1]]);
  const card = { syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', credentials.url, '8']),
    customFields: [{ _id: 'target', value: target }, { _id: 'observed', value: observed }],
    syncLastSource: {
      targetVersionReferences: target, targetVersionReferencesMapping: '["target","targetVersionReferences","text"]',
      observedVersionReferences: observed, observedVersionReferencesMapping: '["observed","observedVersionReferences","text"]',
    },
  };
  const expected = { targetVersions: [{ href: choices[0].href }], observedInVersions: [{ href: choices[1].href }] };
  const portable = { targetVersions: ['Release'], observedInVersions: ['Release'] };
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url), expected);
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url + '/different'), portable);
  assert.deepEqual(openProjectExportWorkValues({ ...card, syncLastSource: {} }, mappings, credentials.url), portable);
  for (const [workFields, allowed, sent, skipped] of [
    [expected, choices, expected, undefined],
    [expected, choices.slice(0, 1), { targetVersions: expected.targetVersions }, 1],
    [portable, choices, undefined, 2],
  ]) {
    const property = { writable: true, _links: { allowedValues: allowed } };
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'First', workFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema: {
          targetVersions: property, observedInVersions: property,
        } } };
        assert.deepEqual(body._links, sent);
        return { _type: 'WorkPackage', id: 1, _links: body._links };
      });
    assert.equal(result.skippedWorkFields, skipped);
  }
});

test('exports principal choices from later pages and skips incomplete catalogs', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const principals = '/api/v3/principals?filters=%5B%5D&pageSize=-1';
  const schema = {
    customField40: { name: 'Reviewer', type: 'User', writable: true, _links: { allowedValues: { href: principals } } },
  };
  const principalFields = [{ name: 'Reviewer', multi: false, complete: true, choices: [{ title: 'Sam', kind: 'users' }] }];
  const first = { _links: { self: { href: '/api/v3/users/11', title: 'Alex' } } };
  const second = { _links: { self: { href: '/api/v3/users/12', title: 'Sam' } } };
  for (const mode of ['relative', 'absolute', 'foreign', 'changed', 'invalid-type', 'incomplete']) {
    const complete = mode !== 'incomplete';
    const applied = mode === 'relative' || mode === 'absolute';
    const offsets = [];
    let submitted;
    const defaultType = { href: '/api/v3/types/1' };
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], principalFields }],
      async (address, options) => {
        const url = new URL(address);
        if (url.pathname === '/subpath/api/v3/principals') {
          assert.equal(url.searchParams.get('filters'), '[]');
          const offset = Number(url.searchParams.get('offset')) || 1;
          offsets.push(offset);
          const elements = offset === 1 ? [first] : complete ? [second] : [];
          return { _type: 'Collection', total: 2, count: elements.length, offset, _embedded: { elements } };
        }
        if (url.pathname.endsWith('/form')) {
          const prefix = mode === 'relative' ? '/subpath' : mode === 'foreign'
            ? 'https://other.example.test/subpath' : credentials.url;
          const type = { href: prefix + (mode === 'changed' && options.body._links?.type ? '/api/v3/types/2' : defaultType.href) };
          const customField40 = options.body._links?.type?.href === defaultType.href
            ? options.body._links.customField40 : { href: null };
          const payload = { _links: { customField40, type } };
          const validationErrors = mode === 'invalid-type' && options.body._links?.type ? { type: {} } : {};
          return { _type: 'Form', _embedded: { schema, payload, validationErrors } };
        }
        submitted = options.body._links?.customField40;
        assert.deepEqual(options.body._links?.type, applied ? defaultType : undefined);
        const created = packageResponse(1);
        return { ...created, _links: { ...created._links, ...options.body._links } };
      });
    assert.equal(result.created.length, 1);
    assert.deepEqual(offsets, applied || mode === 'foreign' ? [1, 1, 2, 1, 1, 2] : [1, 1, 2]);
    assert.deepEqual(submitted, applied ? { href: '/api/v3/users/12' } : undefined);
    assert.equal(result.skippedWorkFields, applied ? undefined : 1);
  }
});

test('exports principal choices embedded in the destination form', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const principalFields = [{ name: 'Reviewer', multi: false, complete: true, choices: [{ title: 'Sam Lee', kind: 'users' }] }];
  const user = id => ({ firstName: 'Sam', lastName: 'Lee', _links: { self: { href: '/api/v3/users/' + id } } });
  for (const ambiguous of [false, true]) {
    const schema = {
      customField40: { name: 'Reviewer', type: 'User', writable: true, _embedded: {
        allowedValues: ambiguous ? [user(16), user(17)] : [user(16)],
      } },
    };
    let submitted;
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ ...cards[0], principalFields }],
      async (address, options) => {
        assert.equal(options.method, 'POST');
        if (address.endsWith('/form')) {
          return { _type: 'Form', _embedded: { schema, payload: options.body, validationErrors: {} } };
        }
        submitted = options.body._links?.customField40;
        const created = packageResponse(1);
        return { ...created, _links: { ...created._links, customField40: submitted } };
      });
    assert.deepEqual(submitted, ambiguous ? undefined : { href: '/api/v3/users/16' });
    assert.equal(result.skippedWorkFields, ambiguous ? 1 : undefined);
  }
});

test('OpenProject API export confirms saved same-name label IDs in the destination catalog', async () => {
  const { createOpenProjectWorkPackages, openProjectExportWorkFields, openProjectExportWorkSourceFields,
    openProjectExportWorkValues } = await import('../models/lib/openProjectApiExport.js');
  const mappings = openProjectExportWorkFields([{ _id: 'labels', type: 'text', name: 'OpenProject source labels' }]);
  assert.deepEqual(openProjectExportWorkSourceFields(mappings), ['labelReferences']);
  const source = [8, 9].map(id => ({ href: '/api/v3/labels/' + id, title: 'Urgent' }));
  const baseline = JSON.stringify(source);
  const card = { syncSourceType: 'openproject', syncSourceKey: JSON.stringify(['openproject', credentials.url, '8']),
    customFields: [{ _id: 'labels', value: baseline }], syncLastSource: {
      labelReferences: baseline, labelReferencesMapping: '["labels","labelReferences","text"]',
    } };
  const expected = { labels: source.map(({ href }) => ({ href })) };
  const prefix = '/subpath';
  const returned = { labels: source.map(({ href }) => ({ href: prefix + href })) };
  const labelValues = { labels: ['urgent'] };
  const workFields = openProjectExportWorkValues(card, mappings, credentials.url, labelValues);
  assert.deepEqual(workFields, expected);
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url + '/other', labelValues), {});
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url, { labels: ['Changed'] }), {});
  assert.deepEqual(openProjectExportWorkValues(card, mappings, credentials.url), {});
  assert.deepEqual(openProjectExportWorkValues({ ...card, syncLastSource: {} }, mappings, credentials.url, labelValues), {});
  for (const choices of [source, source.slice(0, 1)]) {
    const complete = choices.length === 2;
    const result = await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'one', title: 'One', workFields }],
      async (url, { method, body }) => {
        if (url.endsWith('/form')) {
          if (body?._links) {
            assert.equal(complete, true);
            assert.deepEqual(body._links, expected);
            return { _type: 'Form', _embedded: { payload: { _links: returned } } };
          }
          return { _type: 'Form', _embedded: { schema: {
            labels: { writable: true, _links: { allowedValues: { href: prefix + '/api/v3/workspaces/5/labels' } } },
          } } };
        }
        if (method === 'GET') return { _type: 'Collection', offset: 1, total: choices.length, _embedded: {
          elements: choices.map(({ href, title }) => ({ _type: 'Label', id: Number(href.split('/').at(-1)),
            name: title, _links: { self: { href: prefix + href } } })),
        } };
        assert.deepEqual(body._links, complete ? expected : undefined);
        return { _type: 'WorkPackage', id: 1, _links: complete ? returned : undefined };
      });
    assert.equal(result.created.length, 1);
    assert.equal(result.skippedWorkFields, complete ? undefined : 1);
  }
});

for (const type of ['String', 'Formattable']) {
  test('OpenProject export pairs ' + type + ' comments with the confirmed destination scalar field', async () => {
    const { createOpenProjectWorkPackages, openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
    const definitions = [
      { _id: 'score', name: 'Score', type: 'number', settings: { openProjectCommentKey: 'customField17' } },
      { _id: 'note', name: 'Reason', type: 'text', settings: { openProjectCommentKey: 'customComment17', openProjectFormattable: type === 'Formattable' } },
    ];
    for (const mode of ['edit', 'clear', 'required', 'read-only', 'wrong name', 'wrong type', 'parent rejected', 'preview changed',
      'parent renamed', 'parent missing', 'parent ambiguous', 'parent moved', 'private']) {
      const value = ['clear', 'required'].includes(mode) ? null : 'Reviewed';
      const scalarFields = openProjectExportScalarFields({ customFields: [
        { _id: 'note', value }, { _id: 'score', value: 3 },
      ] }, definitions.map(field => ({ ...field, adminOnly: mode === 'private' && field._id === 'note' }))).reverse();
      const schema = {
        customField9: { name: 'Score', type: 'Integer', writable: true },
        customComment9: { name: mode === 'wrong name' ? 'Other' : 'Reason', type: mode === 'wrong type' ? (type === 'String' ? 'Formattable' : 'String') : type,
          writable: mode !== 'read-only', required: mode === 'required' },
        customField12: { name: 'Reason', type: mode === 'wrong type' ? (type === 'String' ? 'Formattable' : 'String') : type, writable: true },
      };
      let sent;
      await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'item', title: 'Review', scalarFields }],
        async (url, { body }) => {
          if (url.endsWith('/form')) {
            const preview = structuredClone(schema);
            if (body.customField9 === 3) {
              if (mode === 'preview changed') preview.customComment9.writable = false;
              if (mode === 'parent renamed') preview.customField9.name = 'Other score';
              if (mode === 'parent missing') delete preview.customField9;
              if (mode === 'parent ambiguous') preview.customField13 = { ...preview.customField9 };
              if (mode === 'parent moved') preview.customField9.location = '_links';
            }
            return { _type: 'Form', _embedded: { schema: preview, payload: body,
              validationErrors: mode === 'parent rejected' ? { customField9: {} } : {} } };
          }
          sent = structuredClone(body);
          return { ...packageResponse(9), ...body };
        });
      assert.deepEqual(sent, { subject: 'Review', ...(mode.startsWith('parent ') ? {} : { customField9: 3 }),
        ...(['edit', 'clear'].includes(mode) ? { customComment9: type === 'Formattable' && value !== null ? { raw: value } : value } : {}) }, mode);
    }
  });
}

test('OpenProject pairs comments with confirmed linked fields after destination renumbering', async () => {
  const { createOpenProjectWorkPackages, openProjectExportChoiceFields, openProjectExportPrincipalFields,
    openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  for (const [type, resource, multi] of [
    ['CustomOption', 'custom_options', false], ['[]Version', 'versions', true],
    ['CustomField::Hierarchy::Item', 'custom_field_items', false], ['User', 'users', false],
    ['[]User', 'groups', true],
  ]) {
    for (const mode of ['edit', 'clear', 'private', 'duplicate', 'missing choice', 'parent rejected',
      'choice removed', 'choice replaced', 'parent renamed', 'comment rejected']) {
      const field = { _id: 'field', name: 'Owner', type: multi ? 'dropdownMultiSelect' : 'dropdown',
        settings: { openProjectCommentKey: 'customField17', dropdownItems: [
          { _id: 'one', name: 'First', openProjectHref: '/api/v3/' + resource + '/15' },
        ] } };
      const comment = { _id: 'note', name: 'Reason', type: 'text', adminOnly: mode === 'private',
        settings: { openProjectCommentKey: 'customComment17' } };
      const definitions = [field, comment];
      const value = mode === 'clear' ? null : 'Requested';
      const card = { customFields: [{ _id: 'note', value }, { _id: 'field', value: multi ? ['one'] : 'one' }] };
      if (mode === 'duplicate') card.customFields.push({ _id: 'note', value: 'Other' });
      const href = '/api/v3/' + resource + '/33';
      const schema = {
        customField8: { name: field.name, type, location: '_links', writable: true,
          _links: { allowedValues: [{ href, title: mode === 'missing choice' ? 'Other' : 'First' }] } },
        customComment8: { name: comment.name, type: 'String', writable: true, required: false },
        customField17: { name: comment.name, type: 'String', writable: true },
      };
      let sent;
      const result = await createOpenProjectWorkPackages(credentials, '5', [{
        cardId: 'item', title: 'Review', scalarFields: openProjectExportScalarFields(card, definitions),
        choiceFields: openProjectExportChoiceFields(card, definitions),
        principalFields: openProjectExportPrincipalFields(card, definitions),
      }], async (url, { body }) => {
        if (url.endsWith('/form')) {
          const validationErrors = mode === 'parent rejected' ? { customField8: {} }
            : mode === 'comment rejected' ? { customComment8: {} } : {};
          const preview = structuredClone(schema);
          if (body._links?.customField8) {
            if (mode === 'choice removed') preview.customField8._links.allowedValues = [];
            if (mode === 'choice replaced') preview.customField8._links.allowedValues[0].href = href + '1';
            if (mode === 'parent renamed') preview.customField8.name = 'Another field';
          }
          return { _type: 'Form', _embedded: { schema: preview, payload: body, validationErrors } };
        }
        sent = structuredClone(body);
        return { ...packageResponse(9), ...body };
      });
      const linked = !['missing choice', 'parent rejected', 'choice removed', 'choice replaced', 'parent renamed'].includes(mode);
      const accepted = ['edit', 'clear'].includes(mode);
      assert.deepEqual(sent, { subject: 'Review',
        ...(linked ? { _links: { customField8: multi ? [{ href }] : { href } } } : {}),
        ...(accepted ? { customComment8: value } : {}) }, type + ' ' + mode);
      assert.equal(result.skippedWorkFields || 0, linked ? Number(mode === 'comment rejected') : 2);
    }
  }
});

test('OpenProject API import keeps different comments paired with a choice and a person', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const { openProjectExportChoiceFields, openProjectExportPrincipalFields,
    openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  const { tasks } = parseOpenProject({ _embedded: {
    schemas: [{
      customField17: { name: 'Owner', type: 'User' }, customComment17: { name: 'Assignment', type: 'String' },
      customField23: { name: 'Risk', type: 'CustomOption' }, customComment23: { name: 'Reason', type: 'String' },
    }],
    elements: [{ id: 1, subject: 'Review', customComment23: 'Delayed', customComment17: 'On call',
      _links: { customField17: { href: '/api/v3/users/54', title: 'Pat' },
        customField23: { href: '/api/v3/custom_options/10', title: 'High' } } }],
  } });
  const definitions = planImportedCustomFields(tasks).fields.map((field, index) => ({ ...field, _id: String(index) }));
  const fieldIds = new Map(definitions.map(field => [field.name, field._id]));
  const card = { customFields: importedCustomFieldValues(tasks[0], definitions)
    .map(({ name, value }) => ({ _id: fieldIds.get(name), value })) };
  assert.deepEqual(openProjectExportScalarFields(card, definitions), []);
  assert.deepEqual(openProjectExportChoiceFields(card, definitions).map(field => field.comment),
    [{ name: 'Reason', value: 'Delayed' }]);
  assert.deepEqual(openProjectExportPrincipalFields(card, definitions).map(field => field.comment),
    [{ name: 'Assignment', value: 'On call' }]);
});

test('OpenProject distinguishes a same-name String comment from its parent without guessing between fields', async () => {
  const { openProjectExportScalarFields, createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const definitions = ['customField17', 'customComment17'].map(key => ({
    _id: key, name: 'Decision (' + key + ')', type: 'text', settings: { openProjectCommentKey: key },
  }));
  const scalarFields = openProjectExportScalarFields({ customFields: [
    { _id: 'customField17', value: 'Approved' }, { _id: 'customComment17', value: 'Reviewed' },
  ] }, definitions);
  const property = { name: 'Decision', type: 'String', writable: true };
  for (const ambiguous of [false, true]) {
    const schema = { customField17: property, customComment17: property, ...(ambiguous ? { customField18: property } : {}) };
    let sent;
    await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'item', title: 'Review', scalarFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: body } };
        sent = structuredClone(body);
        return { ...packageResponse(9), ...body };
      });
    assert.deepEqual(sent, { subject: 'Review', ...(ambiguous ? {} : { customField17: 'Approved', customComment17: 'Reviewed' }) });
  }
});

test('OpenProject remaps same-name field and comment pairs across different field numbers', async () => {
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { planImportedCustomFields, importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const { openProjectExportScalarFields, openProjectExportChoiceFields, createOpenProjectWorkPackages } =
    await import('../models/lib/openProjectApiExport.js');
  const text = { name: 'Decision', type: 'String', writable: true };
  for (const linked of [false, true]) {
    const link = { href: '/api/v3/custom_options/10', title: 'Approved' };
    const parent = linked ? { ...text, type: 'CustomOption', location: '_links', _links: { allowedValues: [link] } } : text;
    const { tasks } = parseOpenProject({ _embedded: {
      schemas: [{ customField17: parent, customComment17: text }],
      elements: [{ id: 1, subject: 'Review', customComment17: 'Reviewed',
        ...(linked ? { _links: { customField17: link } } : { customField17: 'Approved' }) }],
    } });
    const definitions = planImportedCustomFields(tasks).fields.map((field, index) => ({ ...field, _id: String(index) }));
    const ids = new Map(definitions.map(field => [field.name, field._id]));
    const card = { customFields: importedCustomFieldValues(tasks[0], definitions)
      .map(({ name, value }) => ({ _id: ids.get(name), value })) };
    const prepare = linked ? openProjectExportChoiceFields : openProjectExportScalarFields;
    const renamed = definitions.map(field => ({ ...field, name: 'Local ' + field.name }));
    const [local] = prepare(card, renamed);
    assert.equal(local.name, 'Local Decision (customField17)');
    assert.equal(local.comment.name, 'Local Decision (customComment17)');
    const withoutMetadata = definitions.map(field => ({ ...field,
      settings: { ...field.settings, openProjectPairName: undefined } }));
    assert.equal(prepare(card, withoutMetadata)[0].name, 'Decision (customField17)');
    for (const mode of ['renumbered', 'ambiguous', 'literal alias', 'unrelated']) {
      const schema = {
        customField9: parent, customComment9: mode === 'unrelated' ? { ...text, name: 'Other' } : text,
        ...(mode === 'ambiguous' ? { customField10: parent } : {}),
        ...(mode === 'literal alias' ? { customField11: { ...parent, name: 'Decision (customField17)' } } : {}),
      };
      let sent;
      await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'item', title: 'Review',
        scalarFields: openProjectExportScalarFields(card, definitions),
        choiceFields: openProjectExportChoiceFields(card, definitions) }], async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: body } };
        sent = structuredClone(body);
        return { ...packageResponse(9), ...body };
      });
      const mapped = linked ? { _links: { customField9: { href: link.href } } } : { customField9: 'Approved' };
      assert.deepEqual(sent, { subject: 'Review', ...(mode === 'ambiguous' ? {} : mapped),
        ...(['renumbered', 'literal alias'].includes(mode) ? { customComment9: 'Reviewed' } : {}) }, mode);
    }
  }
});

test('Jira and OpenProject exports distinguish calendar dates from instants across services', async () => {
  const { openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  const { jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const definitions = [
    { _id: 'day', name: 'Day', type: 'date', settings: { jiraDateOnly: true } },
    { _id: 'time', name: 'Time', type: 'date', settings: { openProjectScalarType: 'DateTime' } },
    { _id: 'local', name: 'Local', type: 'date' },
  ];
  for (const value of [new Date('2028-03-01T01:15:30.123+02:00'), null]) {
    const card = { customFields: definitions.map(({ _id }) => ({ _id, value })) };
    const day = value && '2028-02-29';
    const instant = value && '2028-02-29T23:15:30.123Z';
    assert.deepEqual(openProjectExportScalarFields(card, definitions), [
      { name: 'Day', type: 'dateOnly', value: day },
      { name: 'Time', type: 'date', value: instant },
      { name: 'Local', type: 'date', value: instant },
    ]);
    assert.deepEqual(jiraExportCustomFields(card, new Map(definitions.map(field => [field._id, field]))), [
      { name: 'Day', type: 'date', value: day },
      { name: 'Time', type: 'jiraDateTime', value: instant },
      { name: 'Local', type: 'date', value: day },
    ]);
  }
});

test('Jira multiline and single-line fields select different same-name OpenProject controls', async () => {
  const { createOpenProjectWorkPackages, openProjectExportScalarFields } = await import('../models/lib/openProjectApiExport.js');
  const definitions = [
    { _id: 'rich', name: 'Notes', type: 'text', settings: { jiraRichText: true } },
    { _id: 'plain', name: 'Notes', type: 'text', settings: { jiraSingleLine: true } },
  ];
  const schema = {
    customField1: { name: 'Notes', type: 'Formattable', writable: true, required: false },
    customField2: { name: 'Notes', type: 'String', writable: true, required: false },
  };
  const sent = [];
  const cards = ['**Ready**\n\nSecond paragraph', '', null].map((value, i) => ({
    cardId: String(i + 1), title: 'Review', scalarFields: openProjectExportScalarFields({
      customFields: [{ _id: 'rich', value }, { _id: 'plain', value: 'Summary' }],
    }, definitions),
  }));
  const result = await createOpenProjectWorkPackages(credentials, '5', cards, async (endpoint, { body }) => {
    if (endpoint.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: body } };
    sent.push(structuredClone(body));
    return { ...packageResponse(sent.length), ...body };
  });
  assert.deepEqual(sent, [{ raw: '**Ready**\n\nSecond paragraph' }, { raw: '' }, null].map(customField1 =>
    ({ subject: 'Review', customField1, customField2: 'Summary' })));
  assert.equal(result.skippedWorkFields || 0, 0);
});

test('API system fields ignore unrelated imported settings even when labels match', async () => {
  const { openProjectExportWorkFields } = await import('../models/lib/openProjectApiExport.js');
  const { namedSystemFieldId } = await import('../models/lib/systemFieldMappings.js');
  const env = { _id: 'env', type: 'text', name: 'Jira environment' };
  const notes = { ...env, _id: 'notes', settings: { openProjectFormattable: true } };
  assert.equal(namedSystemFieldId([notes], env.name), undefined);
  assert.equal(namedSystemFieldId([notes, env], env.name), 'env');
  assert.equal(namedSystemFieldId([env, { ...env, _id: 'copy' }], env.name), undefined);
  const duration = { _id: 'duration', type: 'text', name: 'OpenProject scheduled duration' };
  const custom = { ...duration, _id: 'custom', settings: { jiraSingleLine: true } };
  assert.equal(openProjectExportWorkFields([custom]).size, 0);
  assert.deepEqual(openProjectExportWorkFields([custom, duration]), openProjectExportWorkFields([duration]));
});

test('Jira version pickers and ordinary choices with identical names resolve to distinct OpenProject links', async () => {
  const { createOpenProjectWorkPackages, openProjectExportChoiceFields } = await import('../models/lib/openProjectApiExport.js');
  const controls = ['jiraVersion', 'jiraSelect', 'jiraVersions', 'jiraCheckboxes'];
  const definitions = controls.map((_id, index) => ({
    _id, name: 'Release', type: index < 2 ? 'dropdown' : 'dropdownMultiSelect',
    settings: { [_id]: true, dropdownItems: [{ _id: 'src', name: 'Spring' }] },
  }));
  const schema = Object.fromEntries(['Version', 'CustomOption', '[]Version', '[]CustomOption'].map((type, i) => [
    'customField' + (i + 1), { name: 'Release', type, writable: true, required: false, _links: {
      allowedValues: i % 2 ? [{ href: '/api/v3/custom_options/10', title: 'Spring' }]
        : { href: '/api/v3/workspaces/5/versions' },
    } },
  ]));
  const saved = [];
  const cards = ['src', ''].map((id, i) => ({
    cardId: String(i + 1), title: 'Review', choiceFields: openProjectExportChoiceFields({
      customFields: controls.map((_id, index) => ({ _id, value: index < 2 ? id : id ? [id] : [] })),
    }, definitions),
  }));
  await createOpenProjectWorkPackages(credentials, '5', cards, async (url, { method, body }) => {
    if (method === 'GET') {
      assert.ok(url.endsWith('/api/v3/workspaces/5/versions'));
      return { _type: 'Collection', total: 1, _embedded: { elements: [
        { name: 'Spring', _links: { self: { href: '/api/v3/versions/5' } } },
      ] } };
    }
    if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: body } };
    saved.push(structuredClone(body._links));
    return { ...packageResponse(saved.length), _links: { ...packageResponse(saved.length)._links, ...body._links } };
  });
  const version = { href: '/api/v3/versions/5' };
  const option = { href: '/api/v3/custom_options/10' };
  assert.deepEqual(saved, [
    { customField1: version, customField2: option, customField3: [version], customField4: [option] },
    { customField1: { href: null }, customField2: { href: null }, customField3: [], customField4: [] },
  ]);
});

test('OpenProject JSON retains Jira choice controls without making display names into live links', async () => {
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { parseOpenProject } = await import('../models/lib/externalParsers.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const { jiraPortableFieldType } = await import('../models/lib/jiraCustomFieldTypes.js');
  const controls = ['jiraVersion', 'jiraVersions', 'jiraRadio', 'jiraCheckboxes', 'jiraSelect', 'jiraMultiSelect', 'jiraCascade', 'jiraLabels'];
  const definitions = controls.map((jiraFieldType, index) => ({
    name: 'Channel ' + index, type: index % 2 ? 'dropdownMultiSelect' : 'dropdown',
    jiraFieldType, jiraSourceFieldName: 'Channel', showOnCard: true,
  }));
  for (const scoped of [false, true]) {
    const doc = formatters.openproject({ scoped, portableFieldDefinitions: definitions,
      items: ['Spring', ''].map((value, i) => ({
        cardId: String(i + 1), title: 'Review',
        customFields: Object.fromEntries(definitions.map(({ name }, j) =>
          [name, j % 2 ? value ? [value] : [] : value])),
        customFieldTypes: Object.fromEntries(definitions.map(({ name, type }) => [name, type])),
      })),
    });
    assert.deepEqual(Object.values(doc._embedded.schemas[0]).map(field => field.type),
      ['Version', '[]Version', 'CustomOption', '[]CustomOption', 'CustomOption', '[]CustomOption',
        'CustomField::Hierarchy::Item', '[]CustomOption']);
    if (scoped) assert.ok(doc.wekanCustomFieldDefinitions.every(field => !Object.hasOwn(field, 'showOnCard')));
    const parsed = parseOpenProject(JSON.parse(JSON.stringify(doc)));
    assert.equal(parsed.tasks[0].openProjectChoiceFieldTypes, undefined);
    const { fields } = planImportedCustomFields(parsed.tasks, [], {
      allowLinkedCatalogs: true, fieldDefinitions: parsed.portableFieldDefinitions,
    });
    assert.deepEqual(fields.map(jiraPortableFieldType), controls);
    if (scoped) {
      const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
      doc.wekanCustomFieldDefinitions.push({ ...definitions[0], name: 'Outside scope' });
      const result = scopedExternalDocument(doc);
      assert.deepEqual(result.customFields.map(jiraPortableFieldType), controls);
    }
    assert.ok(fields.every(field => field.settings.jiraSourceFieldName === 'Channel'));
    assert.ok(fields.every(field => field.settings.dropdownItems.every(option => !option.openProjectHref)));
  }
  const { fields } = planImportedCustomFields([], [{ name: 'Channel 0', type: 'dropdown',
    options: [{ title: 'Ready', href: '/api/v3/custom_options/10' }] }],
  { allowLinkedCatalogs: true, fieldDefinitions: [definitions[0]] });
  assert.equal(jiraPortableFieldType(fields[0]), undefined);
  assert.equal(fields[0].settings.jiraSourceFieldName, undefined);
});

test('Jira cascading selects require an exact OpenProject branch and labels use list options', async () => {
  const { openProjectExportChoiceFields, createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const { jiraCascadeChoice } = await import('../models/lib/jiraCascadingSelect.js');
  const parent = 'Design › UI';
  const definitions = [
    { _id: 'area', name: 'customfield_16', type: 'dropdown', settings: { jiraSourceFieldName: 'Channel', jiraCascade: true, dropdownItems: [
      { _id: 'both', name: jiraCascadeChoice({ value: parent, child: { value: 'Review' } }) },
      { _id: 'root', name: jiraCascadeChoice({ value: parent }) },
      { _id: 'bad', name: 'A › B › C' },
    ] } },
    { _id: 'labels', name: 'customfield_17', type: 'dropdownMultiSelect', settings: { jiraSourceFieldName: 'Channel', jiraLabels: true,
      dropdownItems: [{ _id: 'tag', name: 'beta' }] } },
  ];
  const path = id => '/api/v3/custom_field_items/' + id;
  const entry = (id, label, parentId) => ({ label, _links: { self: { href: path(id) },
    ...(parentId ? { parent: { href: path(parentId) } } : {}) } });
  for (const [mode, value, expected] of [
    ['normal', 'both', 2], ['normal', 'root', 1], ['deep', 'both'], ['deep', 'root'],
    ['missing', 'both'], ['ambiguous', 'both'], ['normal', 'bad'], ['normal', '', null],
  ]) {
    const choices = [entry(3, 'Other'), entry(4, 'Review', 3), entry(2, 'Review', 1)];
    if (mode !== 'missing') choices.push(entry(1, parent, mode === 'deep' ? 3 : undefined));
    if (mode === 'ambiguous') choices.push(entry(5, 'Review', 1));
    const schema = {
      customField1: { name: 'Channel', writable: true, type: 'CustomField::Hierarchy::Item',
        _embedded: { allowedValues: choices } },
      customField2: { name: 'Channel', writable: true, type: 'CustomOption' },
      customField3: { name: 'Channel', writable: true, type: '[]CustomOption',
        _links: { allowedValues: [{ href: '/api/v3/custom_options/10', title: 'beta' }] } },
      customField4: { name: 'Channel', writable: true, type: '[]Version' },
    };
    const choiceFields = openProjectExportChoiceFields({ customFields: [
      { _id: 'area', value }, { _id: 'labels', value: value ? ['tag'] : [] },
    ] }, definitions);
    const saved = [];
    await createOpenProjectWorkPackages(credentials, '5', [{ cardId: 'item', title: 'Review', choiceFields }],
      async (url, { body }) => {
        if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: body } };
        saved.push(body._links);
        return { ...packageResponse(1), _links: { ...packageResponse(1)._links, ...body._links } };
      });
    assert.deepEqual(saved, [{
      ...(expected !== undefined ? { customField1: { href: expected === null ? null : path(expected) } } : {}),
      customField3: value ? [{ href: '/api/v3/custom_options/10' }] : [],
    }], mode + '/' + value);
  }
});

test('OpenProject refreshes linked choices at preview even when the catalog URL is unchanged', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  for (const [type, resource, path] of [
    ['Version', 'versions', '/api/v3/workspaces/5/versions'],
    ['CustomField::Hierarchy::Item', 'custom_field_items', '/api/v3/custom_fields/8/items?project=5'],
    ['CustomOption', 'custom_options'], ['User', 'users'], ['User', 'users', '/api/v3/principals'],
  ]) {
    for (const [changed, omitted] of [[true, false], [false, false], [true, true], [false, true]]) {
      const href = '/api/v3/' + resource + '/33';
      const allowedValues = path ? { href: path } : [{ href }];
      const schema = {
        customField8: { name: 'Owner', type, writable: true, location: '_links', _links: { allowedValues } },
        customComment8: { name: 'Reason', type: 'String', writable: true },
      };
      const field = { name: 'Owner', multi: false, complete: true, choices: [
        { title: 'First', path: href, kind: resource },
      ], comment: { name: 'Reason', value: 'Requested', type: 'text' } };
      let reads = 0;
      let sent;
      await createOpenProjectWorkPackages(credentials, '5', [{
        cardId: 'item', title: 'Review', [type === 'User' ? 'principalFields' : 'choiceFields']: [field],
      }], async (url, { method, body }) => {
        if (method === 'GET') {
          assert.equal(url, credentials.url + (path || href));
          const title = ++reads > 1 && changed ? 'Other' : 'First';
          const item = { id: 33, _type: type, name: title, label: title, value: title, _links: { self: { href, title } } };
          return path ? { _type: 'Collection', total: 1, _embedded: { elements: [item] } } : item;
        }
        if (url.endsWith('/form')) {
          const preview = omitted && body._links?.customField8;
          return { _type: 'Form', _embedded: { ...(!preview ? { schema } : {}), payload: body } };
        }
        sent = structuredClone(body);
        return { ...packageResponse(9), ...body };
      });
      assert.equal(reads, 2, type + ' ' + path);
      assert.deepEqual(sent, { subject: 'Review', ...(changed ? {} : {
        _links: { customField8: { href } }, ...(omitted ? {} : { customComment8: 'Requested' }),
      }) }, type + ' ' + path);
    }
  }
});

test('OpenProject rechecks hierarchy branches and paired comments independently for each exported card', async () => {
  const { createOpenProjectWorkPackages } = await import('../models/lib/openProjectApiExport.js');
  const path = id => '/api/v3/custom_field_items/' + id;
  const collection = '/api/v3/custom_fields/8/items?project=5';
  const schema = {
    customField8: { name: 'Team', type: 'CustomField::Hierarchy::Item', writable: true,
      _links: { allowedValues: { href: collection } } },
    customComment8: { name: 'Reason', type: 'String', writable: true },
  };
  const entry = (id, label, parent) => ({ id, label, _links: {
    self: { href: path(id) }, ...(parent ? { parent: { href: path(parent) } } : {}),
  } });
  for (const mode of ['moved at preview', 'unavailable at lookup']) {
    const sent = [];
    let reads = 0;
    const cards = ['A', 'B'].map(title => ({ cardId: title, title, choiceFields: [{
      name: 'Team', multi: false, choices: [{ title: 'Review', path: path(80), trail: ['Engineering', 'Review'] }],
      comment: { name: 'Reason', value: 'Notes for ' + title },
    }] }));
    const result = await createOpenProjectWorkPackages(credentials, '5', cards, async (url, { method, body }) => {
      if (method === 'GET') {
        assert.equal(url, credentials.url + collection);
        reads++;
        if (mode === 'unavailable at lookup' && reads === 1) throw new Error('Unavailable');
        const moved = mode === 'moved at preview' && reads === 2;
        return { _type: 'Collection', total: 3, _embedded: { elements: [
          entry(1, 'Engineering'), entry(2, 'Product'), entry(3, 'Review', moved ? 2 : 1),
        ] } };
      }
      if (url.endsWith('/form')) return { _type: 'Form', _embedded: { schema, payload: body } };
      sent.push(structuredClone(body));
      return { ...packageResponse(sent.length), ...body };
    });
    assert.deepEqual(sent, [{ subject: 'A' }, { subject: 'B', customComment8: 'Notes for B',
      _links: { customField8: { href: path(3) } } }], mode);
    assert.equal(result.skippedWorkFields, 2);
    assert.equal(reads, mode === 'moved at preview' ? 4 : 3);
  }
});

test('OpenProject checks every source option before exporting selections and clears', async () => {
  const { openProjectExportPrincipalFields, openProjectExportChoiceFields } = await import('../models/lib/openProjectApiExport.js');
  const user = { _id: 'same', name: 'Owner', openProjectHref: '/api/v3/users/1' };
  const version = { _id: 'same', name: 'Spring', openProjectHref: '/api/v3/versions/2' };
  for (const multi of [false, true]) {
    const run = (convert, dropdownItems, value, settings = {}) => convert({
      customFields: [{ _id: 'field', value }],
    }, [{ _id: 'field', name: 'Target', type: multi ? 'dropdownMultiSelect' : 'dropdown',
      settings: { ...settings, dropdownItems } }]);
    const clear = multi ? [] : '';
    const selected = multi ? ['same'] : 'same';
    for (const convert of [openProjectExportPrincipalFields, openProjectExportChoiceFields]) {
      for (const items of [[user, version], [version, user], [user, null], [null, version], {}]) {
        assert.deepEqual(run(convert, items, selected), []);
        assert.deepEqual(run(convert, items, clear), []);
      }
      assert.deepEqual(run(convert, [user], clear, { [multi ? 'jiraVersions' : 'jiraVersion']: true }), []);
    }
    for (const resource of ['users', 'groups', 'placeholder_users']) {
      const option = { ...user, openProjectHref: '/api/v3/' + resource + '/1' };
      assert.equal(run(openProjectExportPrincipalFields, [option], clear)[0].clear, true);
      assert.deepEqual(run(openProjectExportPrincipalFields, [option], clear,
        { openProjectEmptyChoiceResource: 'versions' }), []);
    }
    assert.deepEqual(run(openProjectExportChoiceFields, [], clear,
      { openProjectEmptyChoiceResource: 'principals', [multi ? 'jiraVersions' : 'jiraVersion']: true }), []);
    assert.equal(run(openProjectExportChoiceFields, [version], clear)[0].clearType, 'Version');
    assert.equal(run(openProjectExportChoiceFields, [{ _id: 'one', name: 'Spring' }], clear,
      { [multi ? 'jiraVersions' : 'jiraVersion']: true })[0].clearType, 'Version');
  }
});
