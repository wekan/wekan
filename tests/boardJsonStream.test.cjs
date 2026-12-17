'use strict';

// Execute the production writer and sanitizer, mocking only database/HTTP I/O.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const sanitizerSource = read('server/lib/inputSanitizer.js');
const sanitizeInput = new Function('require', sanitizerSource
  .replace(/import (\w+) from '([^']+)';/g, 'const $1 = require("$2");')
  .replace(/export /g, '') + '\nreturn sanitizeInput;')(require);
const sanitizeTransferValue = new Function(read('models/lib/importExportBoundary.js')
  .replace(/export \{[^}]+\};/, '') + '\nreturn sanitizeTransferValue;')();
const secureTransfer = new Function('sanitizeTransferValue', 'sanitizeInput', 'randomUUID', 'require',
  read('server/lib/secureTransfer.js').replace(/^import .*;$/gm, '')
    .replace('export default secureTransfer;', '').replace(/export /g, '')
    + '\nreturn secureTransfer;')(sanitizeTransferValue, sanitizeInput, require('node:crypto').randomUUID,
  () => ({ record() {} }));
const source = read('models/exporter.js');
const gridFsReader = source.slice(source.indexOf('function gridFsAttachmentReader('), source.indexOf('export class Exporter'));
const method = source.slice(source.indexOf('  async buildStream(res) {'), source.indexOf('  async buildCsv('));
const writeWithBackpressure = new Function(source.slice(source.indexOf('export function writeWithBackpressure'),
  source.indexOf('// GHSA-4mxf')).replace('export ', '') + '\nreturn writeWithBackpressure;')();
const bytes = Buffer.from('Attachment data: ää 日本語\n'.repeat(5000));
const gridBytes = Buffer.from([0, 255, 64, 128, 10]);
let gridReads = 0;
let gridReadEnabled = true;
let gridLength = gridBytes.length;
let gridAborts = 0;
const temp = fs.mkdtempSync(path.join(process.env.TMPDIR || path.join(root, '.tools/tmp'), 'json-export-'));
const file = path.join(temp, 'attachment.bin');
fs.writeFileSync(file, bytes);
const docs = {
  cards: [{ _id: 'card1', title: 'Roadmap', description: '<b>Meteor 3</b><script>alert(1)</script>', members: [] }],
  attachments: [
    { _id: 'attachment1', meta: { cardId: 'card1' }, name: 'attachment.bin', versions: { original: { path: file } } },
    // The former disk path still exists but its bytes are stale.
    { _id: 'attachment2', meta: { cardId: 'card1' }, name: 'grid.bin',
      versions: { original: { storage: 'gridfs', path: file, meta: { gridFsFileId: '0123456789abcdef01234567' } } } },
  ],
  lists: [{ _id: 'list1' }], swimlanes: [{ _id: 'swimlane1' }],
  cardComments: [{ _id: 'comment1', cardId: 'card1', text: '<img src=x onerror=alert(1)>Comment' }],
};
const raw = name => ({ findOne: async selector => docs[name].find(doc => doc._id === selector._id), find(selector) {
  const values = selector._id === '__none__' || (name === 'cards' && selector.parentId) ? [] : (docs[name] || []);
  // Real driver cursors are async-iterable AND have toArray(); the Scrum
  // pre-scan (d70358219) uses the latter.
  return { async *[Symbol.asyncIterator]() { yield* structuredClone(values); },
    async toArray() { return structuredClone(values); } };
} });
// buildStream now also consults the admin-only custom field guard (89a65ee7c)
// and the Scrum transfer exporter (d70358219) through app-root requires. Both
// are server modules with their own suites; here they are stubbed so the
// writer itself still runs, and the field guard is recorded so the test can
// prove it is consulted for the exported board and that its refusal aborts
// the download instead of streaming a partial board.
const fieldExportChecks = [];
let refuseFieldExport = false;
const injected = {
  assertExportEnabled: async () => {}, Npm: { require },
  STORAGE_NAME_GRIDFS: 'gridfs',
  ...require('../models/lib/attachmentSoftDelete'),
  require(name) {
    if (name === '/models/attachmentStorageSettings') return { default: {
      findOneAsync: async () => ({ isStorageReadEnabled: storage => storage !== 'gridfs' || gridReadEnabled }),
    } };
    if (name === '/models/attachments.server') return { fileStoreStrategyFactory: {
      getFileStrategy(doc, version) {
        assert.equal(version, 'original');
        return {
          getStorageName: () => doc.versions[version].storage,
          getReadStream() {
            gridReads++;
            const stream = Readable.from((async function* () {
              stream.emit('file', { length: gridLength });
              yield gridBytes.subarray(0, 2);
              yield gridBytes.subarray(2);
            })());
            stream.abort = async () => { gridAborts++; };
            return stream;
          },
        };
      },
    } };
    if (name === '/server/lib/secureTransfer') return { secureTransfer };
    if (name === '/server/lib/adminOnlyCustomFields') return { async assertFieldExport(boardId, userId) {
      fieldExportChecks.push({ boardId, userId });
      if (refuseFieldExport) throw new Error('This export requires board administrator access');
    } };
    if (name === '/server/lib/scrumTransferExport') return { exportScrumTransfer: async () => null, scrumTransferUserIds: () => [] };
    if (name === '/models/lib/ruleParts') return require('../models/lib/ruleParts');
    // ATTACHMENTS_PASSPHRASE: the export reads attachments through the decrypting read.
    if (name === '/server/lib/attachmentEncryption') return require('../server/lib/attachmentEncryption');
    const collection = raw(name.split('/').pop());
    return { default: { rawCollection: () => collection, collection: { rawCollection: () => collection } } };
  },
  ReactiveCache: { getBoard: async () => ({ _id: 'board1', title: 'Roadmap', members: [] }) },
  getImportExportSecuritySettings: async () => ({ disableExportAvatars: true }),
  writeWithBackpressure, isReadableStoredFilePath: p => p === file,
  ...require('../models/lib/base64Chunk'),
};
const writer = new Function(...Object.keys(injected), `${gridFsReader} return { ${method} };`)(...Object.values(injected));
const routeSource = read('models/export.js');
const route = new Function('sendJsonResult', 'console', routeSource.slice(
  routeSource.indexOf('  async function streamJsonBoardExport'),
  // The Kanboard builder that used to follow it moved into the shared external
  // export (externalExportFormatters.js); the next section is the export routes.
  routeSource.indexOf('  // todo XXX once we have a real API in place')) + '\nreturn streamJsonBoardExport;')(
  (res, result) => { res.statusCode = result.code; res.end(JSON.stringify(result.data)); }, { error() {} });
function response() {
  const res = new EventEmitter();
  res.body = ''; res.headersSent = false;
  res.setHeader = () => {};
  res.write = chunk => { res.headersSent = true; res.body += chunk; return true; };
  res.end = chunk => { if (chunk) res.body += chunk; res.ended = true; };
  res.destroy = () => { res.destroyed = true; };
  return res;
}
(async () => {
  try {
    for (const excludeAttachments of [false, true]) {
      const res = response();
      const exporter = { ...writer, _boardId: 'board1', _scope: {}, _excludeAttachments: excludeAttachments,
        hasField: () => true, hasScope: () => false, _scopedCardSelector: async () => ({ boardId: 'board1' }),
        // #6946: no ?archived=false here, so the archive filters pass through.
        _liveOnly: s => s, _liveAttachments: async s => s };
      await route(res, exporter);
      assert.equal(res.destroyed, undefined);
      assert.equal(res.ended, true);
      const board = JSON.parse(res.body);
      assert.equal(board.cards[0].description, 'Meteor 3');
      assert.equal(board.comments[0].text, 'Comment');
      for (const key of ['lists', 'swimlanes', 'customFields', 'cards', 'comments', 'activities', 'checklists', 'checklistItems', 'subtaskItems', 'rules', 'triggers', 'actions', 'users']) {
        assert.ok(Array.isArray(board[key]), key);
      }
      assert.equal(board.attachments.length, 2);
      assert.equal(gridReads, 1, 'metadata-only export never opens the GridFS stream');
      if (excludeAttachments) {
        for (const attachment of board.attachments) assert.equal(attachment.file, undefined);
      } else {
        assert.deepEqual(Buffer.from(board.attachments[0].file, 'base64'), bytes);
        assert.deepEqual(Buffer.from(board.attachments[1].file, 'base64'), gridBytes);
      }
      console.log('ok: complete JSON with HTML cards, attachments excluded =', excludeAttachments);
    }
    assert.deepEqual(fieldExportChecks.map(c => c.boardId), ['board1', 'board1'],
      'every JSON export consults the admin-only custom field guard for its board');
    {
      const exporter = { ...writer, _boardId: 'board1', _attachmentId: 'attachment2' };
      const single = response();
      await route(single, exporter);
      assert.equal(JSON.parse(single.body).file, gridBytes.toString('base64'));
      gridLength = gridBytes.length + 1;
      const incomplete = response();
      await route(incomplete, exporter);
      assert.equal(incomplete.destroyed, true, 'an incomplete file must not finish as a valid download');
      assert.equal(gridAborts, 1);
      gridLength = gridBytes.length;
      const disconnected = response();
      disconnected.write = chunk => {
        if (chunk !== '"') return true;
        queueMicrotask(() => disconnected.emit('close'));
        return false;
      };
      await assert.rejects(exporter.buildStream(disconnected), /Export response closed/);
      assert.equal(gridAborts, 2, 'a disconnected client releases the GridFS cursor');
      for (const event of ['close', 'drain', 'error']) assert.equal(disconnected.listenerCount(event), 0);
      await assert.rejects(writeWithBackpressure({ destroyed: true }, 'data'), /Export response closed/);
      gridReadEnabled = false;
      const before = gridReads;
      const denied = response();
      await route(denied, exporter);
      assert.equal(JSON.parse(denied.body).file, null, 'disabled reads never fall back to stale disk bytes');
      assert.equal(gridReads, before);
      gridReadEnabled = true;
    }
    {
      refuseFieldExport = true;
      const res = response();
      const exporter = { ...writer, _boardId: 'board1', _scope: {}, _excludeAttachments: true,
        hasField: () => true, hasScope: () => false, _scopedCardSelector: async () => ({ boardId: 'board1' }),
        // #6946: no ?archived=false here, so the archive filters pass through.
        _liveOnly: s => s, _liveAttachments: async s => s };
      await route(res, exporter);
      refuseFieldExport = false;
      assert.equal(res.statusCode, 500);
      assert.deepEqual(JSON.parse(res.body), { error: 'Export failed' });
      assert.doesNotMatch(res.body, /Roadmap|Meteor 3/, 'a refused export writes no board data');
      console.log('ok: a refused admin-only field check aborts the export before any board data');
    }
    for (const partial of [false, true]) {
      const res = response();
      await route(res, { async buildStream(r) { if (partial) r.write('{"cards":['); throw new Error('read failed'); } });
      if (partial) { assert.equal(res.destroyed, true); assert.equal(res.ended, undefined); }
      else { assert.equal(res.statusCode, 500); assert.deepEqual(JSON.parse(res.body), { error: 'Export failed' }); }
      console.log('ok: export failure does not finish a successful download, partial =', partial);
    }
    assert.equal(sanitizeInput('<svg onload=alert(1)><script>alert(1)</script></svg>Safe'), 'Safe');
    assert.equal(sanitizeInput('Plain 日本語'), 'Plain 日本語');
    const colored = '<span style="color:red">Warning</span>';
    for (const [source, xml] of [['wordpress', '<rss><channel/></rss>'], ['blogger', '<feed><entry/></feed>']]) {
      const context = { direction: 'import', source: `import:${source}` };
      assert.equal(secureTransfer(xml, context), xml);
      assert.throws(() => secureTransfer(xml, { ...context, maxString: xml.length - 1 }), /string limit exceeded/);
      assert.deepEqual(secureTransfer({ tasks: [{ title: colored }] }, context), { tasks: [{ title: 'Warning' }] });
    }
    assert.deepEqual(secureTransfer([{ description: colored, title: colored }], {
      direction: 'export', source: 'export:jira-api',
    }), [{ description: colored, title: 'Warning' }]);
    assert.deepEqual(secureTransfer([{ description: colored }], {
      direction: 'export', source: 'export:wekan',
    }), [{ description: 'Warning' }]);
    const customValues = [{ customFieldValues: [{ name: 'Acceptance notes', value: colored }] }];
    assert.deepEqual(secureTransfer(customValues, { direction: 'export', source: 'export:jira-api' }), customValues);
    assert.deepEqual(secureTransfer(customValues, { direction: 'export', source: 'export:wekan' }),
      [{ customFieldValues: [{ name: 'Acceptance notes', value: 'Warning' }] }]);
    assert.equal(sanitizeInput('<span style="color:red;position:fixed">One</span><span style="position:fixed">Two</span>',
      { allowJiraTextColor: true }), '<span style="color:red">One</span>Two');
    const inlineMarks = '<u class="discard">Underlined</u> H<sub>2</sub>O x<sup>2</sup> <cite>Handbook</cite>';
    const cleanMarks = '<u>Underlined</u> H<sub>2</sub>O x<sup>2</sup> ';
    for (const jiraCloud of [false, true]) {
      assert.deepEqual(secureTransfer([{ description: inlineMarks, title: inlineMarks }], {
        direction: 'export', source: 'export:jira-api', jiraCloud,
      }), [{
        description: cleanMarks + (jiraCloud ? 'Handbook' : '<cite>Handbook</cite>'),
        title: 'Underlined H2O x2 Handbook',
      }]);
    }
    const quote = '> **Review** <script>discard()</script>\n>\n> More';
    for (const jiraCloud of [false, true]) {
      const [result] = secureTransfer([{ description: quote, title: quote }], {
        direction: 'export', source: 'export:jira-api', jiraCloud,
      });
      assert.equal(result.description, '> **Review** \n>\n> More');
      assert.match(result.title, /^&gt;/);
    }
    const quotedMacro = '> <!-- jira-quote:block -->\n>\n> <u>Safe</u>';
    const [wikiQuote] = secureTransfer([{ description: quotedMacro }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: false,
    });
    assert.equal(wikiQuote.description, quotedMacro);
    const [cloudQuote] = secureTransfer([{ description: quotedMacro }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    });
    assert.doesNotMatch(cloudQuote.description, /jira-quote/);
    const { jiraCloudDescription, jiraDataCenterDescription } = require('../models/lib/jiraDescriptionWriteBack');
    const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
    assert.equal(jiraCloudDescription(cloudQuote.description, null).content[0].type, 'blockquote');
    assert.equal(jiraDataCenterDescription(wikiQuote.description, null, jiraWikiToMarkdown), '{quote}\n+Safe+\n{quote}');
    for (const wiki of [
      'Before.\nbq. +Review+ the changes.\nAfter.',
      '{color:teal}\n+Review+ the changes.\n\n* First\n* Second\n{color}',
      '{panel:title=Plan}  +Review+ {panel}',
    ]) {
      const description = jiraWikiToMarkdown(wiki);
      const [result] = secureTransfer([{ description }], {
        direction: 'export', source: 'export:jira-api', jiraCloud: false,
      });
      assert.equal(jiraDataCenterDescription(result.description, null, jiraWikiToMarkdown), wiki);
    }
    const [exportedBreaks] = secureTransfer([{
      description: '<u>First</u><br data-jira-hard-break-text="true"><br>Second',
      environment: '<br onclick="discard()">',
    }], { direction: 'export', source: 'export:jira-api', jiraCloud: false });
    assert.equal(exportedBreaks.description, '<u>First</u><br /><br />Second');
    assert.equal(exportedBreaks.environment, '<br />');
    const forcedBreak = '\\\\';
    assert.equal(jiraDataCenterDescription(exportedBreaks.description, null, jiraWikiToMarkdown),
      '+First+' + forcedBreak + forcedBreak + 'Second');
    assert.equal(jiraDataCenterDescription(exportedBreaks.environment, null, jiraWikiToMarkdown), forcedBreak);
    for (const color of ['teal', '#b0d', 'navy', 'fuchsia']) {
      const wiki = `{color:${color}}+Review+{color}`;
      const description = jiraWikiToMarkdown(wiki);
      const [dataCenter] = secureTransfer([{ description }], {
        direction: 'export', source: 'export:jira-api', jiraCloud: false,
      });
      assert.equal(jiraDataCenterDescription(dataCenter.description, null, jiraWikiToMarkdown), wiki);
      const [cloud] = secureTransfer([{ description }], {
        direction: 'export', source: 'export:jira-api', jiraCloud: true,
      });
      assert.equal(cloud.description, '<u>Review</u>');
    }
    const anchoredWiki = '[Build|#検証]\n\n{anchor:検証}+Review+';
    const anchoredMarkdown = jiraWikiToMarkdown(anchoredWiki);
    const [exportedAnchor] = secureTransfer([{ description: anchoredMarkdown,
      title: '<span data-jira-anchor="build"></span>Title' }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: false,
    });
    assert.equal(exportedAnchor.title, 'Title');
    assert.equal(jiraDataCenterDescription(exportedAnchor.description, null, jiraWikiToMarkdown), anchoredWiki);
    const [unsafeAnchor] = secureTransfer([{
      description: '<span data-jira-anchor="build" onclick="discard()"></span>Review',
    }], { direction: 'export', source: 'export:jira-api', jiraCloud: false });
    assert.equal(unsafeAnchor.description, 'Review');
    const url = 'https://example.test/guide_(new)?q=1&copy;=2';
    const linkMarkdown = '[Guide](<https://example.test/guide_(new)?q=1&amp;copy;=2>) <u>Notes</u>';
    for (const jiraCloud of [false, true]) {
      const [result] = secureTransfer([{ description: linkMarkdown }], {
        direction: 'export', source: 'export:jira-api', jiraCloud,
      });
      assert.equal(result.description, linkMarkdown);
      if (jiraCloud) {
        const [link] = jiraCloudDescription(result.description, null).content[0].content;
        assert.equal(link.marks[0].attrs.href, url);
      } else {
        const wiki = jiraDataCenterDescription(result.description, null, jiraWikiToMarkdown);
        assert.equal(wiki, `[Guide|${url}] +Notes+`);
      }
    }
    const [unsafeUrl] = secureTransfer([{ description: '[Bad](<javascript:alert(1)>) <u>Notes</u>' }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    });
    assert.doesNotMatch(unsafeUrl.description, /javascript:/i);
    const panel = '<!-- jira-panel:title%3DNotes -->\n\n<u>Safe</u>\n\n<!-- /jira-panel -->';
    for (const jiraCloud of [false, true]) {
      const [result] = secureTransfer([{ description: panel, title: panel }], {
        direction: 'export', source: 'export:jira-api', jiraCloud,
      });
      assert.equal(result.description, jiraCloud ? '<u>Safe</u>' : panel);
      assert.equal(result.title, 'Safe');
    }
    for (const tableMarker of ['<!-- jira-adf-table:%7B%22width%22%3A900%7D -->', '<!-- jira-adf-table-body:null -->']) {
      const markedTable = tableMarker + '\n\n| <u>Heading</u> |\n| --- |';
      for (const jiraCloud of [false, true]) {
        const [result] = secureTransfer([{ description: markedTable, title: markedTable }], {
          direction: 'export', source: 'export:jira-api', jiraCloud,
        });
        assert.equal(result.description, jiraCloud ? markedTable : '| <u>Heading</u> |\n| --- |');
        assert.equal(result.title, '| Heading |\n| --- |');
      }
    }
    const cellMarker = '<!-- jira-adf-cell:%7B%22colwidth%22%3A%5B240%5D%7D -->';
    const markedCell = '| ' + cellMarker + '<u>Heading</u> |\n| --- |';
    const [exportedCell] = secureTransfer([{ description: markedCell, title: markedCell }],
      { direction: 'export', source: 'export:jira-api', jiraCloud: true });
    assert.equal(exportedCell.description, markedCell);
    assert.equal(exportedCell.title, '| Heading |\n| --- |');
    const structuredTable = '<div data-jira-adf-table="%7B%22width%22%3A900%7D"></div>\n\n' +
      '| <span data-jira-adf-cell="%7B%22colwidth%22%3A%5B240%5D%7D"></span>Heading |\n| --- |';
    const [exportedTable] = secureTransfer([{ description: structuredTable, title: structuredTable }],
      { direction: 'export', source: 'export:jira-api', jiraCloud: true });
    assert.equal(exportedTable.description, structuredTable);
    assert.equal(exportedTable.title, '| Heading |\n| --- |');
    const cloudPanel = '<div data-jira-panel="custom" data-jira-panel-id="custom%201" data-jira-panel-overrides="%7B%22panelColor%22%3A%22%23deebff%22%7D">\n\nText\n\n</div>';
    const [exportedPanel] = secureTransfer([{
      description: cloudPanel.replace('<div ', '<div class="discard" '), title: cloudPanel,
    }], { direction: 'export', source: 'export:jira-api', jiraCloud: true });
    assert.equal(exportedPanel.description, cloudPanel);
    assert.equal(exportedPanel.title, 'Text');
    const highlight = '<span style="background-color:#fedec8">Marked</span>';
    assert.deepEqual(secureTransfer([{ description: highlight, title: highlight }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    }), [{ description: highlight, title: 'Marked' }]);
    assert.deepEqual(secureTransfer([{ description: highlight }], {
      direction: 'export', source: 'export:jira-api',
    }), [{ description: 'Marked' }]);
    const date = '<time datetime="2023-07-26T04:14:39.000Z">2023-07-26</time>';
    const untrustedDate = date.replace('<time ', '<time onclick="alert(1)" ');
    assert.deepEqual(secureTransfer([{ description: untrustedDate, title: date }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    }), [{ description: date, title: '2023-07-26' }]);
    assert.deepEqual(secureTransfer([{ description: date }], {
      direction: 'export', source: 'export:jira-api',
    }), [{ description: '2023-07-26' }]);
    const status = '<span data-jira-status="yellow/%7B%7D">Needs \\*review\\* &amp; testing</span>';
    const unsafeStatus = status.replace('<span ', '<span onclick="alert(1)" ');
    const [exportedStatus] = secureTransfer([{ description: unsafeStatus, title: status }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    });
    assert.equal(exportedStatus.description, status);
    assert.equal(exportedStatus.title, 'Needs \\*review\\* &amp; testing');
    assert.deepEqual(jiraCloudDescription(exportedStatus.description, null).content[0].content[0], {
      type: 'status', attrs: { color: 'yellow', text: 'Needs *review* & testing' },
    });
    const mention = '<span data-jira-mention="%7B%22id%22%3A%22jira%3A123%22%7D">&#64;Alex</span>';
    const [exportedMention] = secureTransfer([{ description: mention }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    });
    assert.deepEqual(jiraCloudDescription(exportedMention.description, null).content[0].content[0], {
      type: 'mention', attrs: { id: 'jira:123', text: '@Alex' },
    });
    const emoji = '<span data-jira-emoji="%7B%22shortName%22%3A%22%3Awave%3A%22%7D">👋</span>';
    const [exportedEmoji] = secureTransfer([{ description: emoji }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    });
    assert.deepEqual(jiraCloudDescription(exportedEmoji.description, null).content[0].content[0], {
      type: 'emoji', attrs: { shortName: ':wave:', text: '👋' },
    });
    const expand = '<details data-jira-expand="true" data-jira-expand-id="main-details" ontoggle="alert(1)"><summary>Notes &amp; checks</summary>\n\n**Ready**\n\n</details>';
    const [exportedExpand] = secureTransfer([{ description: expand }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    });
    assert.doesNotMatch(exportedExpand.description, /ontoggle/);
    assert.deepEqual(jiraCloudDescription(exportedExpand.description, null).content[0], {
      type: 'expand', attrs: { title: 'Notes & checks', localId: 'main-details' }, content: [{
        type: 'paragraph', content: [{ type: 'text', text: 'Ready', marks: [{ type: 'strong' }] }],
      }],
    });
    const nested = '| Notes |\n| --- |\n| <details data-jira-expand="nested" data-jira-expand-id="table-details" ontoggle="alert(1)"><summary>Checks</summary><span data-jira-cell-block="p">**Ready**</span></details> |';
    const [exportedNested] = secureTransfer([{ description: nested }], {
      direction: 'export', source: 'export:jira-api', jiraCloud: true,
    });
    assert.doesNotMatch(exportedNested.description, /ontoggle/);
    const table = jiraCloudDescription(exportedNested.description, null).content[0];
    assert.deepEqual(table.content[1].content[0].content[0], {
      type: 'nestedExpand', attrs: { title: 'Checks', localId: 'table-details' }, content: [{
        type: 'paragraph', content: [{ type: 'text', text: 'Ready', marks: [{ type: 'strong' }] }],
      }],
    });
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const { parseJira, adfPlainText } = await import('../models/lib/externalParsers.js');
    const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
    const taskDoc = { type: 'doc', version: 1, content: [{ type: 'taskList', attrs: { localId: 'tasks' }, content: [
      { type: 'taskItem', attrs: { localId: 'item', state: 'DONE' }, content: [{ type: 'text', text: 'Ready' }] },
    ] }] };
    taskDoc.content.push({ type: 'table', content: [{ type: 'tableRow', content: [
      { type: 'tableHeader', content: [{ type: 'taskList', attrs: { localId: 'more' }, content: [
        { type: 'taskItem', attrs: { localId: 'next', state: 'TODO' }, content: [{ type: 'text', text: 'Next' }] },
      ] }] },
    ] }] });
    const taskText = jiraTextToMarkdown(taskDoc, adfPlainText);
    const dirtyTask = taskText.replace('<span ', '<span onclick="bad()" ') + '<script>bad()</script>';
    const jsonExport = { direction: 'export', source: 'export:jira' };
    // Standalone formatting must not depend on a task or panel elsewhere
    // in the description to survive a JSON transfer.
    const roundTripJira = value => {
      const [item] = secureTransfer([{ description: value }], jsonExport);
      const file = formatters.jira({ board: { title: 'Board' }, lists: [], swimlanes: [],
        items: [{ ...item, cardId: '1', title: 'Issue', listTitle: 'Doing' }] });
      const checked = secureTransfer(JSON.parse(JSON.stringify(file)), jsonExport);
      return parseJira(secureTransfer(checked, { direction: 'import', source: 'import:jira' })).tasks[0].description;
    };
    for (const [markup, expected] of [
      [untrustedDate, date], [highlight, highlight], [structuredTable, structuredTable],
      [inlineMarks, cleanMarks + '<cite>Handbook</cite>'], [quotedMacro, quotedMacro], [panel, panel],
      [colored, colored], ['<hr data-jira-rule-id="line">', '<hr data-jira-rule-id="line" />'],
      ['First<br data-jira-hard-break-text="true">Second', 'First<br data-jira-hard-break-text="true" />Second'],
      ['<blockquote data-jira-quote-id="q">Quote</blockquote>', '<blockquote data-jira-quote-id="q">Quote</blockquote>'],
    ]) assert.equal(roundTripJira(markup), expected);
    assert.equal(jiraDataCenterDescription(roundTripJira(quotedMacro), null, jiraWikiToMarkdown),
      '{quote}\n+Safe+\n{quote}');
    assert.equal(jiraCloudDescription(roundTripJira(date), null).content[0].content[0].type, 'date');
    assert.equal(roundTripJira('<u onclick="discard()">Keep</u><script>discard()</script>'), '<u>Keep</u>');
    const items = secureTransfer([{ cardId: '1', title: dirtyTask, listTitle: 'Doing', description: dirtyTask,
      comments: [{ text: dirtyTask }], customFields: { 'Jira environment': dirtyTask, Unrelated: dirtyTask } }], jsonExport);
    assert.equal(items[0].description, taskText);
    assert.doesNotMatch(items[0].title + items[0].customFields.Unrelated, /<|bad/);
    const file = formatters.jira({ board: { title: 'Board' }, lists: [], swimlanes: [], items });
    const issue = secureTransfer(file.issues[0], jsonExport);
    assert.equal(issue.fields.description, taskText);
    assert.equal(issue.fields.environment, taskText);
    assert.equal(issue.fields.comment.comments[0].body, taskText);
    const checkedFile = secureTransfer(JSON.parse(JSON.stringify(file)), jsonExport);
    for (const [source, jiraImportPath] of [['import:jira', undefined], ['import:scoped', ''], ['import:scoped', '/scopedApiDocument']]) {
      const wrapped = jiraImportPath === '/scopedApiDocument';
      const uploaded = structuredClone(checkedFile);
      assert.equal(uploaded.issues[0].fields.description, taskText);
      if (wrapped) uploaded.issues[0].fields.description = dirtyTask;
      uploaded.issues[0].fields.summary = dirtyTask;
      const checked = secureTransfer(wrapped ? { scopedApiDocument: uploaded } : uploaded,
        { direction: 'import', source, jiraImportPath });
      const document = wrapped ? checked.scopedApiDocument : checked;
      const fields = document.issues[0].fields;
      assert.doesNotMatch(fields.summary, /<|bad/);
      assert.equal(fields.description, taskText);
      assert.equal(fields.environment, taskText);
      assert.equal(fields.comment.comments[0].body, taskText);
      const parsed = parseJira(document);
      assert.deepEqual(jiraCloudDescription(parsed.tasks[0].description, null), taskDoc);
    }
    const richName = 'Notes / ~details';
    const richItems = secureTransfer([{ cardId: '2', title: 'Review', listTitle: 'Doing',
      customFields: { [richName]: dirtyTask, Plain: dirtyTask },
      customFieldTypes: { [richName]: 'jiraRichText', Plain: 'jiraSingleLine' },
    }], jsonExport);
    assert.equal(richItems[0].customFields[richName], taskText);
    assert.doesNotMatch(richItems[0].customFields.Plain, /<|bad/);
    const richFile = formatters.jira({ board: { title: 'Board' }, lists: [], swimlanes: [], items: richItems });
    const fieldId = Object.keys(richFile.names).find(id => richFile.names[id] === richName);
    const plainId = Object.keys(richFile.names).find(id => richFile.names[id] === 'Plain');
    const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
    const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
    const render = read('server/lib/renderExternalExport.js');
    const streamJsonExport = new Function('require', 'JSON_PAGED', 'ARRAY_PLACE',
      render.slice(render.indexOf('async function streamJsonExport('), render.indexOf('// The workbooks written')) +
      '\nreturn streamJsonExport;')(name => {
      if (name === '/models/lib/externalExporters') return { formatters, async *externalExportPages() {
        yield { board: { title: 'Board' }, lists: [], swimlanes: [], items: richItems };
      } };
      if (name === '/server/lib/secureTransfer') return { secureTransfer };
      if (name === '/models/lib/adminOnlyCustomFields') return { containsFields: () => false };
      throw new Error(name);
    }, { jira: { path: ['issues'] } }, '__wekan_paged_array__');
    let body = '';
    await streamJsonExport({ setHeader() {}, write(text) { body += text; return true; },
      end(text) { body += text; } }, 'board', 'jira', []);
    assert.equal(JSON.parse(body).issues[0].fields[fieldId], taskText);
    const exportedFile = secureTransfer(JSON.parse(JSON.stringify(richFile)), jsonExport);
    assert.equal(exportedFile.issues[0].fields[fieldId], taskText);
    for (const [markup, expected] of [[dirtyTask, taskText], [untrustedDate, date], [quotedMacro, quotedMacro]]) {
      const upload = structuredClone(exportedFile);
      upload.issues[0].fields[fieldId] = markup;
      upload.issues[0].fields[plainId] = dirtyTask;
      const imported = secureTransfer(upload, { direction: 'import', source: 'import:jira' });
      assert.equal(jiraIssueExtras(imported.issues[0], { ...imported, markdown: true }).custom_fields[richName], expected);
      assert.doesNotMatch(imported.issues[0].fields[plainId], /<|bad/);
      const scoped = secureTransfer({ scopedApiDocument: upload }, { direction: 'import',
        source: 'import:scoped', jiraImportPath: '/scopedApiDocument' });
      const restored = scopedExternalDocument(scoped.scopedApiDocument);
      const notes = restored.customFields.find(field => field.name === richName);
      assert.equal(restored.cards[0].customFields.find(field => field._id === notes._id).value, expected);
    }
    delete richFile.wekanTextFormat;
    assert.doesNotMatch(secureTransfer(richFile, { direction: 'import', source: 'import:jira' })
      .issues[0].fields[fieldId], /<|bad/);
    const raw = { issues: [{ fields: { description: dirtyTask } }] };
    assert.doesNotMatch(secureTransfer(raw, { direction: 'import', source: 'import:jira' })
      .issues[0].fields.description, /<|bad/);
    const codeText = { type: 'text', text: '\n  echo "<done>" | cat\n  url(foo)\n' };
    const paragraph = { type: 'paragraph', content: [{ type: 'text', text: '<b>ordinary</b>' }] };
    const jira = { issues: [{ fields: { description: { type: 'doc', version: 1, content: [
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [
        { type: 'codeBlock', content: [codeText] }, paragraph,
      ] }] }] },
    ] } } }] };
    const readCell = board => board.issues[0].fields.description.content[0].content[0].content[0];
    const imported = secureTransfer(jira, { direction: 'import', source: 'import:jira' });
    assert.deepEqual(readCell(imported).content[0].content[0], codeText);
    assert.equal(readCell(imported).content[1].content[0].text, 'ordinary');
    const scopedPayload = { scopedApiDocument: jira };
    const scopedImport = secureTransfer(scopedPayload, {
      direction: 'import', source: 'import:scoped', jiraImportPath: '/scopedApiDocument',
    });
    assert.deepEqual(readCell(scopedImport.scopedApiDocument).content[0].content[0], codeText);
    const unrelatedScoped = secureTransfer(scopedPayload, { direction: 'import', source: 'import:scoped' });
    assert.doesNotMatch(readCell(unrelatedScoped.scopedApiDocument).content[0].content[0].text, /<done>/);
    const otherImport = secureTransfer(jira, { direction: 'import', source: 'import:other' });
    assert.doesNotMatch(readCell(otherImport).content[0].content[0].text, /<done>|url\(foo\)/);
    const invalid = structuredClone(jira);
    readCell(invalid).content[0].type = 'paragraph';
    const invalidImport = secureTransfer(invalid, { direction: 'import', source: 'import:jira' });
    assert.doesNotMatch(readCell(invalidImport).content[0].content[0].text, /<done>|url\(foo\)/);
    console.log('ok: server sanitizer removes active markup and preserves plain text');
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
