'use strict';

// A Jira Server / Data Center export, as OpenProject's Jira Migrator reads
// one (REST API v2: /rest/api/2/search?fields=*all&expand=changelog), imported
// into WeKan:
//
//   * a description and a comment are Jira WIKI MARKUP strings there, not
//     Cloud's ADF objects, and become Markdown (models/lib/jiraWikiMarkup.js):
//     kept as typed, `# step` was a heading, `*bold*` italic, and {code},
//     [text|url], h2. and ||tables|| showed as typed;
//   * people are keyed by their username (`name`), and the reporter, creator
//     and comment authors are offered for mapping, not only assignees;
//   * an attachment is downloaded with Basic USERNAME:PASSWORD, or - with no
//     username - a Data Center personal access token as Bearer.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const load = rel => import(pathToFileURL(path.join(root, rel)).href);

(async () => {
  const { jiraWikiToMarkdown, jiraTextToMarkdown } = await load('models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await load('models/lib/externalParsers.js');
  const { jiraIssueExtras } = await load('models/lib/jiraIssueExtras.js');
  const { jiraGetMembersToMap } = await load('models/lib/jiraMembersMapper.js');
  const { attachmentSignIn, attachmentAuthFields } = require('../models/lib/importAttachmentAuth.js');
  const md = jiraWikiToMarkdown;

  // --- Wiki markup -> Markdown ------------------------------------------------
  assert.equal(md('h1. Release plan'), '# Release plan');
  assert.equal(md('h3. Steps'), '### Steps');
  assert.equal(md('# first\n# second\n## nested'), '1. first\n1. second\n   1. nested');
  assert.equal(md('* one\n** two\n*# mixed'), '- one\n   - two\n   1. mixed');
  assert.equal(md('- dash item'), '- dash item');
  assert.equal(md('This is *bold* and _italic_.'), 'This is **bold** and _italic_.');
  assert.equal(md('*a*'), '**a**');
  assert.equal(md('was -removed- now'), 'was ~~removed~~ now');
  assert.equal(md('+underlined+ text'), 'underlined text');
  assert.equal(md('x^2^ and H~2~O'), 'x<sup>2</sup> and H<sub>2</sub>O');
  assert.equal(md('Use {{npm ci}} here'), 'Use `npm ci` here');
  assert.equal(md('See [the docs|https://example.com/a] now'), 'See [the docs](https://example.com/a) now');
  assert.equal(md('Go to [https://example.com]'), 'Go to <https://example.com>');
  assert.equal(md('Ask [~jsmith] please'), 'Ask @jsmith please');
  assert.equal(md('!screenshot.png|thumbnail!'), '![screenshot.png](screenshot.png)');
  assert.equal(md('{color:red}Warning{color} text'), 'Warning text');
  assert.equal(md('bq. A quote'), '> A quote');
  assert.equal(md('{quote}\nline one\nline two\n{quote}'), '> line one\n> line two');
  assert.equal(md('line one\\\\line two'), 'line one  \nline two');
  assert.equal(md('above\n----\nbelow'), 'above\n---\nbelow');
  assert.equal(md('{code:java}\nint x = 1 * 2 * 3;\n# not a list\n{code}'), '```java\nint x = 1 * 2 * 3;\n# not a list\n```');
  assert.equal(md('{code:title=Main.java|borderStyle=solid}\nmain();\n{code}'), '```\nmain();\n```');
  assert.equal(md('{noformat}\n*raw* h1. text\n{noformat}'), '```\n*raw* h1. text\n```');
  assert.equal(md('||Name||Value||\n|a|1|\n|b|*2*|'), '| Name | Value |\n| --- | --- |\n| a | 1 |\n| b | **2** |');
  assert.equal(md('|C:\\temp\\|x|'), '|  |  |\n| --- | --- |\n| C:\\\\temp\\\\ | x |', 'a backslash in a cell cannot end it');
  assert.equal(md('|no|header|'), '|  |  |\n| --- | --- |\n| no | header |');
  assert.equal(md('{panel:title=Note}\nInside\n{panel}'), 'Inside');
  assert.equal(md('line\r\nnext'), 'line\nnext');

  // Negative: what is not wiki markup is left as it is.
  assert.equal(md('2*3*4 = 24'), '2*3*4 = 24', 'a * inside a word is no bold');
  assert.equal(md('pages 10-20 and 30-40'), 'pages 10-20 and 30-40', 'a range is no deletion');
  assert.equal(md('a well-known re-run'), 'a well-known re-run');
  assert.equal(md('**already markdown**'), '**already markdown**');
  assert.equal(md('snake_case_name'), 'snake_case_name');
  assert.equal(md('cd ~/repos and ~/tmp'), 'cd ~/repos and ~/tmp', 'a home directory is no subscript');
  assert.equal(md('2^10 = 1024'), '2^10 = 1024', 'one ^ is no superscript');
  assert.equal(md('[not a link]'), '[not a link]');
  assert.equal(md('[x|javascript:alert(1)]'), '[x|javascript:alert(1)]', 'only web and mail addresses become links');
  assert.equal(md('{{a ` b}}'), '``a ` b``', 'inline code with a backtick in it');
  assert.equal(md('{code}\n```\n{code}'), '````\n```\n````', 'a fence longer than the code it holds');
  assert.equal(md('Price!: 5! no'), 'Price!: 5! no', 'two ! are no image');
  assert.equal(md(''), '');
  assert.equal(md(null), '');
  assert.equal(md(undefined), '');

  // Cloud's ADF still goes through adfPlainText, unchanged.
  const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '*not bold* # here' }] }] };
  assert.equal(jiraTextToMarkdown(adf, adfPlainText), '*not bold* # here');
  assert.equal(jiraTextToMarkdown('*bold*', adfPlainText), '**bold**');

  // --- A Jira Server v2 issue --------------------------------------------------
  const server = name => ({ self: `https://jira.example.org/rest/api/2/user?username=${name}`, name, key: `JIRAUSER1${name.length}`, displayName: name.toUpperCase(), emailAddress: `${name}@example.org` });
  const issue = {
    key: 'OPS-7',
    fields: {
      summary: 'Rotate certificates',
      description: 'h2. Steps\n# Renew\n# Deploy *today*',
      reporter: server('rita'),
      creator: server('carl'),
      assignee: server('anna'),
      comment: { comments: [
        { author: server('carl'), body: 'Done with {{certbot}}, see [log|https://ci.example.org/7]', created: '2026-11-20T10:00:00.000+0000' },
        { author: server('wendy'), body: 'Thanks!', created: '2026-11-20T11:00:00.000+0000' },
      ] },
      attachment: [{ filename: 'cert.png', content: 'https://jira.example.org/secure/attachment/10100/cert.png' }],
    },
  };
  const extras = jiraIssueExtras(issue, { importedKeys: new Set(['OPS-7']) });
  assert.equal(extras.comments[0].text, 'Done with `certbot`, see [log](https://ci.example.org/7)');
  assert.equal(extras.comments[0].author, 'carl', 'a Server user is keyed by username');
  assert.deepEqual(extras.attachments, [{ name: 'cert.png', url: 'https://jira.example.org/secure/attachment/10100/cert.png' }]);
  assert.deepEqual(extras.unsupported, []);

  const people = jiraGetMembersToMap({ issues: [issue, { fields: { assignee: server('anna') } }, { fields: {} }, null] });
  assert.deepEqual(people.map(p => p.id), ['anna', 'rita', 'carl', 'wendy'], 'assignee, reporter, creator and comment authors, once each');
  assert.deepEqual(people[3], { id: 'wendy', username: 'wendy', fullName: 'WENDY', wekanId: null });
  // Cloud keeps the account id as the key.
  assert.deepEqual(jiraGetMembersToMap({ issues: [{ fields: { reporter: { accountId: 'a1', displayName: 'Ann' } } }] }).map(p => p.id), ['a1']);
  assert.deepEqual(jiraGetMembersToMap(null), []);

  // --- Signing in for the attachment files ------------------------------------
  const basic = (u, p) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;
  const url = 'https://jira.example.org';
  assert.equal(attachmentSignIn('jira', { url, username: 'anna', token: 'pw' }).headers.Authorization, basic('anna', 'pw'));
  assert.equal(attachmentSignIn('jira', { url, username: 'ann@example.org', token: 'api' }).headers.Authorization, basic('ann@example.org', 'api'));
  assert.equal(attachmentSignIn('jira', { url, token: 'NjQ2MDk1' }).headers.Authorization, 'Bearer NjQ2MDk1', 'a Data Center personal access token');
  assert.deepEqual(attachmentAuthFields('jira'), { url: true, username: true }, 'the page still asks for the username');
  // Negative: still no sign-in without a token or an address, and the other
  // sources that need a username still need one.
  assert.equal(attachmentSignIn('jira', { url, username: 'anna' }), null);
  assert.equal(attachmentSignIn('jira', { token: 'x' }), null);
  assert.equal(attachmentSignIn('deck', { url, token: 'x' }), null);
  assert.equal(attachmentSignIn('jira', { url: 'https://acme.atlassian.net', token: 'x' }), null, 'Cloud still needs the email');
  assert.equal(attachmentSignIn('jira', { url: 'https://ACME.Atlassian.NET', token: 'x' }), null);

  // --- Everywhere: no Jira text reaches a card unconverted ----------------------
  for (const rel of ['models/jiraCreator.js', 'models/lib/jiraIssueExtras.js']) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.doesNotMatch(src, /adfPlainText\((?:fields\.description|c\.body|comment\.body)\)/, `${rel}: a body through adfPlainText alone`);
  }
  assert.match(fs.readFileSync(path.join(root, 'models/jiraCreator.js'), 'utf8'), /description: jiraTextToMarkdown\(fields\.description, adfPlainText\)/);

  console.log('jiraServerImport: ok');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
