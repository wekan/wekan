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
  assert.equal(md('- dash item'), '+ dash item');
  assert.equal(md('This is *bold* and _italic_.'), 'This is **bold** and _italic_.');
  assert.equal(md('*a*'), '**a**');
  assert.equal(md('was -removed- now'), 'was ~~removed~~ now');
  assert.equal(md('+underlined+ text'), '<u>underlined</u> text');
  assert.equal(md('x^2^ and H~2~O'), 'x<sup>2</sup> and H<sub>2</sub>O');
  assert.equal(md('Use {{npm ci}} here'), 'Use `npm ci` here');
  assert.equal(md('See [the docs|https://example.com/a] now'), 'See [the docs](https://example.com/a) now');
  assert.equal(md('Go to [https://example.com]'), 'Go to <https://example.com>');
  assert.equal(md('Ask [~jsmith] please'), 'Ask @jsmith please');
  assert.equal(md('!screenshot.png|thumbnail!'), '![screenshot.png](screenshot.png "jira-image-options:thumbnail")');
  assert.equal(md('{color:red}Warning{color} text'), '<span style="color:red">Warning</span> text');
  assert.equal(md('bq. A quote'), '> A quote');
  assert.equal(md('{quote}\nline one\nline two\n{quote}'), '> line one\n> line two');
  assert.equal(md('line one\\\\line two'), 'line one<br>line two');
  assert.equal(md('above\n----\nbelow'), 'above\n<!-- jira-wiki-rule:1:1 -->\n---\nbelow');
  assert.equal(md('{code:java}\nint x = 1 * 2 * 3;\n# not a list\n{code}'), '```java\nint x = 1 * 2 * 3;\n# not a list\n```');
  assert.equal(md('{code:title=Main.java|borderStyle=solid}\nmain();\n{code}'), '```text jira-macro:title%3DMain.java%7CborderStyle%3Dsolid\nmain();\n```');
  assert.equal(md('{noformat}\n*raw* h1. text\n{noformat}'), '```noformat\n*raw* h1. text\n```');
  assert.equal(md('||Name||Value||\n|a|1|\n|b|*2*|'), '| Name | Value |\n| --- | --- |\n| a | 1 |\n| b | **2** |');
  assert.equal(md('|C:\\temp\\|x|'), '<!-- jira-wiki-table:0:0:body -->\n\n|  |  |\n| --- | --- |\n| C:\\\\temp\\\\ | x |', 'a backslash in a cell cannot end it');
  assert.equal(md('|no|header|'), '<!-- jira-wiki-table:0:0:body -->\n\n|  |  |\n| --- | --- |\n| no | header |');
  assert.equal(md('{panel:title=Note}\nInside\n{panel}'),
    '<!-- jira-panel:title%3DNote -->\n\nInside\n\n<!-- /jira-panel -->');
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

  // Unmarked cloud text keeps its existing representation.
  const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '*not bold* # here' }] }] };
  assert.equal(jiraTextToMarkdown(adf, adfPlainText), '\\*not bold\\* \\# here');
  const marked = (text, ...marks) => ({ type: 'text', text, marks });
  const richAdf = { type: 'doc', content: [{ type: 'paragraph', content: [
    marked(' Bold ', { type: 'strong' }), marked('both', { type: 'em' }, { type: 'strong' }),
    marked(' gone', { type: 'strike' }), marked(' a`b', { type: 'code' }),
    marked(' docs [link]', { type: 'link', attrs: { href: 'https://example.org/(guide)' } }),
    marked(' unsafe', { type: 'link', attrs: { href: 'javascript:void(0)' } }),
  ] }] };
  assert.equal(jiraTextToMarkdown(richAdf, adfPlainText),
    ' **Bold** ***both*** ~~gone~~`` a`b`` [docs \\[link\\]](<https://example.org/(guide)>) unsafe');
  const blocksAdf = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [marked('Build notes', { type: 'strong' })] },
    { type: 'codeBlock', attrs: { language: 'js' }, content: [marked('\nconst fence = "```";\n', { type: 'strong' })] },
    { type: 'paragraph', content: [marked('Done.')] },
  ] };
  assert.equal(jiraTextToMarkdown(blocksAdf, adfPlainText),
    '## **Build notes**\n\n\n````js\n\nconst fence = "```";\n````\n\nDone.');
  assert.equal(jiraTextToMarkdown('*bold*', adfPlainText), '**bold**');

  const { jiraCloudDescription, jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const cloudEdit = '## **Build notes**\n\nStart with *review*, ~~old~~ and [docs](https://example.org/guide).\n\nThen merge.\n\n```js\nconst ready = true;\n```';
  const outgoing = jiraCloudDescription(cloudEdit, { ...blocksAdf, version: 1 });
  assert.equal(outgoing.content[0].attrs.level, 2);
  assert.deepEqual(outgoing.content[0].content[0].marks, [{ type: 'strong' }]);
  assert.equal(outgoing.content[3].attrs.language, 'js');
  assertEquivalentDescription(cloudEdit, jiraTextToMarkdown(outgoing, adfPlainText));
  assert.equal(jiraCloudDescription('', outgoing), null);
  const codeFirst = '- ~~~js\n  const ready = true;\n  ~~~\n- Check the result';
  const codeList = jiraCloudDescription(codeFirst, null);
  assert.deepEqual(codeList.content[0].content[0].content, [
    { type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text: 'const ready = true;\n' }] },
  ]);
  assertEquivalentDescription(codeFirst, jiraTextToMarkdown(codeList, adfPlainText));
  assert.deepEqual(jiraCloudDescription(codeFirst, codeList), codeList);
  const zeroBased = '0. First\n1. Second';
  const zeroList = jiraCloudDescription(zeroBased, null);
  assert.equal(zeroList.content[0].attrs.order, 0);
  assert.equal(jiraTextToMarkdown(zeroList, adfPlainText), zeroBased);
  assert.deepEqual(jiraCloudDescription(zeroBased, zeroList), zeroList);
  for (const markdown of [
    '- Parent\n\n  0. Child',
    '999999999. First\n1. Second',
    '- First\n\n+ Second\n\n- Third',
    '- Parent\n  1. First\n  4) Second\n  1. Third',
    '- Parent\n  - First\n  + Second',
  ]) {
    const adf = jiraCloudDescription(markdown, null);
    const canonical = jiraTextToMarkdown(adf, adfPlainText);
    assertEquivalentDescription(markdown, canonical);
    assert.deepEqual(jiraCloudDescription(canonical, adf), adf);
  }
  for (const [markdown, parent] of [
    ['- First\n\n+ Second', doc => doc],
    ['- Parent\n  1. First\n  4) Second', doc => doc.content[0].content[0]],
  ]) {
    const adf = jiraCloudDescription(markdown, null);
    const padded = structuredClone(adf);
    parent(padded).content.splice(-1, 0, { type: 'paragraph' }, { type: 'paragraph', content: [] });
    assert.deepEqual(jiraCloudDescription(jiraTextToMarkdown(padded, adfPlainText), padded), adf);
  }
  assert.throws(() => jiraDataCenterDescription(zeroBased, null, jiraWikiToMarkdown), /does not support/);
  const paddedCodeList = structuredClone(codeList);
  paddedCodeList.content[0].content[0].content.unshift({ type: 'paragraph' });
  assertEquivalentDescription(codeFirst, jiraTextToMarkdown(paddedCodeList, adfPlainText));
  for (const markdown of ['- First\n-', '1.', '-\n  - Nested']) {
    const adf = jiraCloudDescription(markdown, null);
    const canonical = jiraTextToMarkdown(adf, adfPlainText);
    assertEquivalentDescription(markdown, canonical);
    assert.deepEqual(jiraCloudDescription(canonical, adf), adf);
    assert.throws(() => jiraDataCenterDescription(markdown, null, jiraWikiToMarkdown), /does not support/);
  }
  assert.throws(() => jiraDataCenterDescription(codeFirst, null, jiraWikiToMarkdown), /does not support/);
  const titledLink = '[Runbook](https://example.test/guide "Review &quot;today&quot; &amp; deploy")';
  const titledAdf = jiraCloudDescription(titledLink, null);
  const mark = titledAdf.content[0].content[0].marks[0];
  assert.deepEqual(mark.attrs, { href: 'https://example.test/guide', title: 'Review "today" & deploy' });
  assertEquivalentDescription(titledLink, jiraTextToMarkdown(titledAdf, adfPlainText));
  assert.deepEqual(jiraCloudDescription(titledLink, titledAdf), titledAdf);
  const styledLink = '[**Open** the `runbook`](https://example.test/guide "Review")';
  const styledAdf = jiraCloudDescription(styledLink, null);
  const converted = jiraTextToMarkdown(styledAdf, adfPlainText);
  assertEquivalentDescription(styledLink, converted);
  assert.deepEqual(jiraCloudDescription(converted, styledAdf), styledAdf);
  assert.throws(() => jiraDataCenterDescription(titledLink, null, jiraWikiToMarkdown), /does not support/);
  const literalBrackets = 'Use \\[~reviewer\\] and **\\[draft\\]**.';
  const escapedBrackets = 'Use \\[~reviewer\\] and *\\[draft\\]*.';
  assert.equal(jiraDataCenterDescription(literalBrackets, escapedBrackets, jiraWikiToMarkdown), escapedBrackets);
  assertEquivalentDescription(literalBrackets, jiraWikiToMarkdown(escapedBrackets));
  assert.equal(jiraWikiToMarkdown('{{\\[draft\\]}}'), '`\\[draft\\]`');
  assert.throws(() => jiraCloudDescription('New text', { version: 1, type: 'doc', content: [{ type: 'mediaSingle' }] }), /does not support/);
  assert.throws(() => jiraCloudDescription('> > Nested quote', null), /does not support/);
  assert.throws(() => assertEquivalentDescription('\\*literal\\*', '*literal*'), /does not support/);
  const indices = 'H<sub>2</sub>O and x<sup>2</sup>.';
  const adfIndices = jiraCloudDescription(indices, null);
  const scriptMarks = adfIndices.content[0].content.flatMap(node => node.marks || []);
  assert.deepEqual(scriptMarks, ['sub', 'sup'].map(type => ({ type: 'subsup', attrs: { type } })));
  assertEquivalentDescription(indices, jiraTextToMarkdown(adfIndices, adfPlainText));
  assert.deepEqual(jiraCloudDescription(indices, adfIndices), adfIndices);
  assert.equal(jiraDataCenterDescription(indices, 'H~2~O and x^2^.', jiraWikiToMarkdown), 'H~2~O and x^2^.');
  for (const invalid of ['H<sub id="x">2</sub>', 'x<sup>2</sub>', 'x<sup>2', 'x<sup><sub>2</sub></sup>']) {
    assert.throws(() => jiraCloudDescription(invalid, null), /does not support/);
  }

  const colored = 'Read <span style="color:#97a0af">**this**</span>.';
  const coloredAdf = jiraCloudDescription(colored, null);
  assert.deepEqual(coloredAdf.content[0].content[1].marks,
    [{ type: 'textColor', attrs: { color: '#97a0af' } }, { type: 'strong' }]);
  assertEquivalentDescription(colored, jiraTextToMarkdown(coloredAdf, adfPlainText));
  assert.deepEqual(jiraCloudDescription(colored, coloredAdf), coloredAdf);
  for (const invalid of [
    '<span style="color:#97a0af;background:url(test)">text</span>',
    '<span style="color:#97a0af">[link](https://example.org)</span>',
    '<span style="color:#97a0af">`code`</span>',
  ]) assert.throws(() => jiraCloudDescription(invalid, null), /does not support/);

  for (const color of ['red', '#97a0af']) {
    const wiki = `Read {color:${color}}Warning{color}.`;
    const markdown = `Read <span style="color:${color}">Warning</span>.`;
    assert.equal(jiraWikiToMarkdown(wiki), markdown);
    assert.equal(jiraDataCenterDescription(markdown, wiki, jiraWikiToMarkdown), wiki);
  }

  const mixedColorWiki = 'Read {color:red}this *urgent* text{color}.';
  const mixedColorMarkdown = 'Read <span style="color:red">this **urgent** text</span>.';
  assert.equal(jiraWikiToMarkdown(mixedColorWiki), mixedColorMarkdown);
  assert.equal(jiraDataCenterDescription(mixedColorMarkdown, mixedColorWiki, jiraWikiToMarkdown), mixedColorWiki);

  const highlighted = 'Read <span style="background-color:#fedec8">**this**</span>.';
  const highlightedAdf = jiraCloudDescription(highlighted, null);
  assert.deepEqual(highlightedAdf.content[0].content[1].marks,
    [{ type: 'backgroundColor', attrs: { color: '#fedec8' } }, { type: 'strong' }]);
  assertEquivalentDescription(highlighted, jiraTextToMarkdown(highlightedAdf, adfPlainText));
  assert.deepEqual(jiraCloudDescription(highlighted, highlightedAdf), highlightedAdf);
  assert.throws(() => jiraCloudDescription('<span style="background-color:#fedec8">`code`</span>', null), /does not support/);
  assert.throws(() => jiraDataCenterDescription(highlighted, null, jiraWikiToMarkdown), /does not support/);

  const coloredLinkWiki = 'Read {color:red}[the guide|https://example.org]{color}.';
  const coloredLinkMarkdown = 'Read <span style="color:red">[the guide](https://example.org)</span>.';
  assert.equal(jiraWikiToMarkdown(coloredLinkWiki), coloredLinkMarkdown);
  assert.equal(jiraDataCenterDescription(coloredLinkMarkdown, coloredLinkWiki, jiraWikiToMarkdown), coloredLinkWiki);
  assert.throws(() => jiraCloudDescription(coloredLinkMarkdown.replace('red', '#ff0000'), null), /does not support/);

  const coloredCodeWiki = 'Read {color:red}the {{--help}} flag{color}.';
  const coloredCodeMarkdown = 'Read <span style="color:red">the `--help` flag</span>.';
  assert.equal(jiraWikiToMarkdown(coloredCodeWiki), coloredCodeMarkdown);
  assert.equal(jiraDataCenterDescription(coloredCodeMarkdown, coloredCodeWiki, jiraWikiToMarkdown), coloredCodeWiki);
  assert.throws(() => jiraCloudDescription(coloredCodeMarkdown.replace('red', '#ff0000'), null), /does not support/);

  const underlined = 'Use <u>underlined text</u> and C++.';
  const underlinedAdf = jiraCloudDescription(underlined, null);
  assert.deepEqual(underlinedAdf.content[0].content.flatMap(node => node.marks || []), [{ type: 'underline' }]);
  assertEquivalentDescription(underlined, jiraTextToMarkdown(underlinedAdf, adfPlainText));
  assert.deepEqual(jiraCloudDescription(underlined, underlinedAdf), underlinedAdf);
  assert.equal(jiraDataCenterDescription(underlined, '+old text+', jiraWikiToMarkdown), 'Use +underlined text+ and C++.');
  for (const invalid of ['<u id="x">text</u>', '<u>missing close', '<u>line\nnext</u>', '<u><u>nested</u></u>']) {
    assert.throws(() => jiraCloudDescription(invalid, null), /does not support/);
  }

  const citation = 'Read <cite>Project handbook</cite>.';
  const citationWiki = jiraDataCenterDescription(citation, 'See ??Old title??.', jiraWikiToMarkdown);
  assert.equal(citationWiki, 'Read ??Project handbook??.');
  assertEquivalentDescription(citation, jiraWikiToMarkdown(citationWiki));
  const question = '<cite>Why?</cite>';
  assertEquivalentDescription(question, jiraWikiToMarkdown(jiraDataCenterDescription(question, null, jiraWikiToMarkdown)));
  assert.throws(() => jiraCloudDescription(citation, null), /does not support/);
  assert.throws(() => jiraDataCenterDescription('<cite id="x">Title</cite>', null, jiraWikiToMarkdown), /does not support/);
  assert.throws(() => jiraDataCenterDescription('<cite>Unclosed', null, jiraWikiToMarkdown), /does not support/);

  const noformat = '{noformat}\n\n  *literal*\n\n{noformat}';
  const noformatMarkdown = jiraWikiToMarkdown(noformat);
  assert.equal(noformatMarkdown, '```noformat\n\n  *literal*\n\n```');
  assert.equal(jiraDataCenterDescription(noformatMarkdown, noformat, jiraWikiToMarkdown), noformat);
  const literalMacros = '{noformat}\n{code:js}\n*literal*\n{code}\n{noformat}';
  assert.equal(jiraDataCenterDescription(jiraWikiToMarkdown(literalMacros), literalMacros, jiraWikiToMarkdown), literalMacros);
  assert.throws(() => jiraDataCenterDescription('New text', '{noformat:borderStyle=dashed}\nold\n{noformat}', jiraWikiToMarkdown), /does not support/);
  assert.throws(() => jiraDataCenterDescription('```noformat\n{noformat}\n```', null, jiraWikiToMarkdown), /does not support/);

  const forcedBreak = 'first\\\\second';
  const forcedBreakMarkdown = 'first  \nsecond';
  assert.equal(jiraDataCenterDescription(forcedBreakMarkdown, forcedBreak, jiraWikiToMarkdown), forcedBreak);
  assertEquivalentDescription(forcedBreakMarkdown, jiraWikiToMarkdown(forcedBreak));
  const breakToken = '\\\\';
  for (const wiki of [
    breakToken, breakToken + 'first' + breakToken.repeat(2) + 'second' + breakToken,
    '* first' + breakToken + 'second',
    '||Steps||\n|first' + breakToken + 'second|',
  ]) {
    const imported = jiraWikiToMarkdown(wiki);
    assert.ok(imported.includes('<br>'));
    assert.equal(jiraDataCenterDescription(imported, wiki, jiraWikiToMarkdown), wiki);
  }
  assert.equal(jiraDataCenterDescription('first\nsecond', null, jiraWikiToMarkdown), 'first\nsecond');
  assert.equal(jiraCloudDescription(forcedBreakMarkdown, null).content[0].content[1].type, 'hardBreak');

  const parenthesizedLink = '[Guide](<https://example.test/guide)>)';
  const parenthesizedWikiLink = '[Guide|https://example.test/guide)]';
  assert.equal(jiraDataCenterDescription(parenthesizedLink, null, jiraWikiToMarkdown), parenthesizedWikiLink);
  assert.equal(jiraWikiToMarkdown(parenthesizedWikiLink), parenthesizedLink);
  assert.equal(jiraDataCenterDescription(parenthesizedLink, parenthesizedWikiLink, jiraWikiToMarkdown), parenthesizedWikiLink);

  const dataCenterEdit = '## Status\n\nUse **bold**, *italic*, ~~old~~ and `inline`.';
  const wiki = jiraDataCenterDescription(dataCenterEdit, 'Earlier *text*', jiraWikiToMarkdown);
  assert.equal(wiki, 'h2. Status\n\nUse *bold*, _italic_, -old- and {{inline}}.');
  assertEquivalentDescription(dataCenterEdit, jiraWikiToMarkdown(wiki));
  assert.equal(jiraDataCenterDescription('', wiki, jiraWikiToMarkdown), null);
  assert.throws(() => jiraDataCenterDescription('Replacement', '{include:source}', jiraWikiToMarkdown), /does not support/);

  const listEdit = '3. **Prepare**\n   - Build\n   - Test\n4. Publish';
  const cloudList = jiraCloudDescription(listEdit, null);
  assert.equal(cloudList.content[0].attrs.order, 3);
  assert.equal(cloudList.content[0].content[0].content[1].type, 'bulletList');
  assertEquivalentDescription(listEdit, jiraTextToMarkdown(cloudList, adfPlainText));
  assert.equal(jiraCloudDescription('', cloudList), null);
  const wikiList = '# *Prepare*\n#* Build\n#* Test\n# Publish';
  const parsedList = jiraWikiToMarkdown(wikiList);
  assert.equal(jiraDataCenterDescription(parsedList, wikiList, jiraWikiToMarkdown), wikiList);
  assert.throws(() => jiraDataCenterDescription(listEdit, null, jiraWikiToMarkdown), /does not support/);
  const richList = '- Build\n\n  Check the logs.\n\n  ```js\n  const ready = true;\n  ```\n- Verify';
  const listAdf = jiraCloudDescription(richList, null);
  assert.deepEqual(listAdf.content[0].content[0].content.map(block => block.type), ['paragraph', 'paragraph', 'codeBlock']);
  assertEquivalentDescription(richList, jiraTextToMarkdown(listAdf, adfPlainText));
  assert.deepEqual(jiraCloudDescription(richList, listAdf), listAdf);
  assert.throws(() => jiraDataCenterDescription(richList, null, jiraWikiToMarkdown), /does not support/);

  const quotation = '> Build **first**.\n>\n> Then review.';
  const cloudQuote = jiraCloudDescription(quotation, null);
  assert.equal(cloudQuote.content[0].type, 'blockquote');
  assertEquivalentDescription(quotation, jiraTextToMarkdown(cloudQuote, adfPlainText));
  assert.equal(jiraCloudDescription('', cloudQuote), null);
  const wikiQuote = '{quote}\nBuild *first*.\n\nThen review.\n{quote}';
  assert.equal(jiraDataCenterDescription(quotation, wikiQuote, jiraWikiToMarkdown), wikiQuote);
  assertEquivalentDescription(quotation, jiraWikiToMarkdown(wikiQuote));
  const richQuote = '> Steps\n>\n> 1. Build\n>    - Verify\n>\n> ```js\n> const ready = true;\n> ```';
  const richWiki = '{quote}\nSteps\n\n# Build\n#* Verify\n\n{code:js}\nconst ready = true;\n{code}\n{quote}';
  assertEquivalentDescription(richQuote, jiraWikiToMarkdown(richWiki));
  assert.equal(jiraDataCenterDescription(richQuote, richWiki, jiraWikiToMarkdown), richWiki);
  const quotedBlocks = '> ## Review\n>\n> ---\n>\n> | Result |\n> | --- |\n> | Pass |';
  const quotedBlocksWiki = '{quote}\nh2. Review\n\n----\n\n||Result||\n|Pass|\n{quote}';
  assert.equal(jiraDataCenterDescription(quotedBlocks, quotedBlocksWiki, jiraWikiToMarkdown), quotedBlocksWiki);
  assertEquivalentDescription(quotedBlocks, jiraWikiToMarkdown(quotedBlocksWiki));
  assert.throws(() => jiraCloudDescription(quotedBlocks, null), /does not support/);
  assert.throws(() => jiraDataCenterDescription('Replace', '{quote}\n{include:original}\n{quote}', jiraWikiToMarkdown), /does not support/);

  const separated = 'Before\n\n---\n\nAfter';
  const cloudRule = jiraCloudDescription(separated, null);
  assert.deepEqual(cloudRule.content[1], { type: 'rule' });
  assertEquivalentDescription(separated, jiraTextToMarkdown(cloudRule, adfPlainText));
  assert.equal(jiraCloudDescription('', cloudRule), null);
  const wikiRule = 'Before\n\n----\n\nAfter';
  assert.equal(jiraDataCenterDescription(separated, wikiRule, jiraWikiToMarkdown), wikiRule);
  assertEquivalentDescription(separated, jiraWikiToMarkdown(wikiRule));

  const descriptionTable = '| Item | State |\n| --- | --- |\n| **Build** | [Guide](https://example.org/guide) |\n| Review | |';
  const cloudTable = jiraCloudDescription(descriptionTable, null);
  assert.equal(cloudTable.content[0].content[0].content[0].type, 'tableHeader');
  assert.equal(cloudTable.content[0].content[1].content[0].type, 'tableCell');
  assertEquivalentDescription(descriptionTable, jiraTextToMarkdown(cloudTable, adfPlainText));
  assert.equal(jiraCloudDescription('', cloudTable), null);
  const pathTable = structuredClone(cloudTable);
  pathTable.content[0].content[1].content[0].content[0].content = [
    { type: 'text', text: String.raw`folder\|label` },
  ];
  assert.match(jiraTextToMarkdown(pathTable, adfPlainText), /\| folder\\\\\\\|label \|/);
  const multilineTable = structuredClone(cloudTable);
  multilineTable.content[0].content[1].content[0].content[0].content = [
    { type: 'text', text: 'Build' },
    { type: 'hardBreak' },
    { type: 'text', text: 'Verify' },
  ];
  const multilineMarkdown = jiraTextToMarkdown(multilineTable, adfPlainText);
  assert.match(multilineMarkdown, /Build<br>Verify/);
  assert.deepEqual(jiraCloudDescription(multilineMarkdown, multilineTable), multilineTable);
  const wikiTable = '||Item||State||\n|*Build*|[Guide|https://example.org/guide]|\n|Review| |';
  assert.equal(jiraDataCenterDescription(descriptionTable, wikiTable, jiraWikiToMarkdown), wikiTable);
  assertEquivalentDescription(descriptionTable, jiraWikiToMarkdown(wikiTable));
  const diagram = '![Build diagram](<https://example.org/build(1).png>)';
  const wikiDiagram = '!https://example.org/build(1).png|alt=Build diagram!';
  assert.equal(jiraDataCenterDescription(diagram, wikiDiagram, jiraWikiToMarkdown), wikiDiagram);
  assertEquivalentDescription(diagram, jiraWikiToMarkdown(wikiDiagram));
  assert.equal(jiraDataCenterDescription('![Build diagram](build.png)', null, jiraWikiToMarkdown),
    '!build.png|alt=Build diagram!');
  assert.equal(jiraDataCenterDescription('![build.png](build.png)', '!build.png!', jiraWikiToMarkdown), '!build.png!');
  assert.throws(() => jiraCloudDescription(diagram, null), /does not support/);
  assert.throws(() => jiraDataCenterDescription(diagram, '!build.png|thumbnail!', jiraWikiToMarkdown),
    /does not support/);
  assert.throws(() => jiraDataCenterDescription('![Build](https://example.org/build.png "Tooltip")',
    null, jiraWikiToMarkdown), /does not support/);
  const mergedTable = structuredClone(cloudTable);
  mergedTable.content[0].content[0].content[0].attrs = { colspan: 2 };
  assert.throws(() => jiraCloudDescription('', mergedTable), /does not support/);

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

  // --- Affected versions, watchers, worklogs, votes, web links ------------------
  const { jiraTimeEntries } = require('../models/lib/jiraTimeEntries.js');
  const { linkImportedImages } = await load('models/lib/jiraWikiMarkup.js');
  const rich = {
    key: 'OPS-9',
    watchers: [server('anna'), server('wendy'), server('anna')],
    remotelinks: [
      { object: { url: 'https://ci.invalid/build/9', title: 'Build [9]' } },
      { object: { url: 'javascript:alert(1)', title: 'bad' } },
      { object: { title: 'no address' } },
    ],
    fields: {
      versions: [{ name: '2.0' }],
      fixVersions: [{ name: '2.1' }],
      votes: { votes: 3, hasVoted: false, voters: [server('leo'), server('leo')] },
      worklog: { startAt: 0, maxResults: 20, total: 3, worklogs: [
        { author: server('anna'), timeSpentSeconds: 5400, started: '2026-11-20T09:00:00.000+0000', comment: 'Fixed *it*' },
        { author: server('zoe'), timeSpentSeconds: 1800, started: '2026-11-21T09:00:00.000+0000' },
        { author: server('anna'), timeSpentSeconds: 0, started: '2026-11-22T09:00:00.000+0000' },
      ] },
    },
  };
  const more = jiraIssueExtras(rich, { importedKeys: new Set(['OPS-9']) });
  assert.ok(more.tags.includes('affects:2.0') && more.tags.includes('version:2.1'));
  assert.deepEqual(more.watchers, ['anna', 'wendy']);
  assert.deepEqual(more.remoteLinks, [{ title: 'Build [9]', url: 'https://ci.invalid/build/9' }], 'web addresses only, with the original title');
  assert.equal(more.custom_fields['Jira votes'], 3);
  assert.deepEqual(more.voters, ['leo']);
  assert.deepEqual(more.worklogs.map(w => [w.seconds, w.day, w.author, w.note]),
    [[5400, '2026-11-20', 'anna', 'Fixed **it**'], [1800, '2026-11-21', 'zoe', '']]);
  assert.deepEqual(more.unsupported, [
    { path: '/issues/OPS-9/worklog', reason: "1 worklog entries are not in the export; the issue's total time spent is kept" },
    { path: '/issues/OPS-9/remotelinks/1', reason: 'Invalid Jira web link.' },
    { path: '/issues/OPS-9/remotelinks/2', reason: 'Invalid Jira web link.' },
  ]);
  // Watchers also from GET /issue/<key>/watchers' { watchers: [] } and fields.watches.
  assert.deepEqual(jiraIssueExtras({ key: 'A', watchers: { watchers: [server('rita')] }, fields: {} }).watchers, ['rita']);
  assert.deepEqual(jiraIssueExtras({ key: 'A', fields: { watches: { watchCount: 1, watchers: [server('carl')] } } }).watchers, ['carl']);
  // Negative: no votes, no watchers, no worklog: nothing invented.
  const bare = jiraIssueExtras({ key: 'B', fields: { votes: { votes: 0 }, watches: { watchCount: 2 } } });
  assert.deepEqual([bare.watchers, bare.worklogs, bare.remoteLinks, bare.custom_fields], [[], [], [], { 'Jira watcher count': 2 }]);

  // Time entries: the mapped author's own, the unmapped one's name in the
  // note, and the rest of the card's time spent as one undated entry.
  assert.deepEqual(jiraTimeEntries(more.worklogs, { anna: 'wekanAnna' }, 2.5), [
    { hours: 1.5, date: '2026-11-20', source: 'manual', jiraStartedAt: '2026-11-20T09:00:00.000+0000', userId: 'wekanAnna', note: 'Fixed **it**' },
    { hours: 0.5, date: '2026-11-21', source: 'manual', jiraStartedAt: '2026-11-21T09:00:00.000+0000', note: 'ZOE:' },
    { hours: 0.5, date: null, source: 'legacy' },
  ]);
  assert.deepEqual(jiraTimeEntries(more.worklogs, {}, 2).map(e => e.hours), [1.5, 0.5], 'no rest when they add up');
  for (const seconds of [1, 3]) {
    const shortLogs = Array.from({ length: 60 }, () => ({ seconds, day: '2026-12-01' }));
    const total = 60 * seconds / 3600;
    const entries = jiraTimeEntries(shortLogs, {}, total);
    const { sumHours } = require('../models/lib/timeEntries');
    assert.equal(entries.length, shortLogs.length);
    assert.ok(entries.every(entry => entry.source === 'manual' && entry.date === '2026-12-01'));
    assert.equal(sumHours(entries), Math.round(total * 10000) / 10000);
    const partial = jiraTimeEntries(shortLogs, {}, total + 1);
    assert.deepEqual(partial.at(-1), { hours: 1, date: null, source: 'legacy' });
  }
  assert.deepEqual(jiraTimeEntries([], {}, 5), [], 'negative: no worklog, no entries');
  assert.deepEqual(jiraTimeEntries([{ seconds: 3600 * 2000 }], {}, 0), [], 'negative: over the entry maximum');
  // The members to map include the watchers and the worklog authors.
  assert.deepEqual(jiraGetMembersToMap({ issues: [rich] }).map(p => p.id), ['anna', 'wendy', 'leo', 'zoe']);

  // An image of the markup shows the imported file of that name.
  assert.equal(linkImportedImages('a ![cert.png](cert.png) b ![x.png](x.png)', { 'cert.png': '/cdn/storage/attachments/F1' }),
    'a ![cert.png](/cdn/storage/attachments/F1) b ![x.png](x.png)');
  assert.equal(linkImportedImages('![constructor](constructor)', {}), '![constructor](constructor)', 'negative: no inherited names');
  assert.equal(linkImportedImages(undefined, {}), undefined);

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

  // --- WeKan's own Jira export is Markdown: a round trip keeps it -------------
  const { jiraTextIsMarkdown } = await load('models/lib/jiraWikiMarkup.js');
  const { parseJira } = await load('models/lib/externalParsers.js');
  const markdownText = '# Heading\n- item *em*';
  assert.equal(jiraTextToMarkdown(markdownText, adfPlainText, { markdown: true }), markdownText);
  assert.equal(jiraTextIsMarkdown({ wekanTextFormat: 'markdown', issues: [] }), true);
  assert.equal(jiraTextIsMarkdown({ issues: [] }), false, 'negative: a real Jira export is wiki markup');
  assert.equal(jiraTextIsMarkdown([]), false);
  const own = { wekanTextFormat: 'markdown', issues: [{ key: 'W-1', fields: { summary: 's', description: markdownText,
    comment: { comments: [{ body: markdownText, author: { name: 'x' } }] } } }] };
  assert.equal(parseJira(own).tasks[0].description, markdownText, 'List Sync and import read the export back as it was');
  assert.equal(jiraIssueExtras(own.issues[0], { markdown: true }).comments[0].text, markdownText);
  assert.equal(parseJira({ issues: own.issues }).tasks[0].description, '1. Heading\n+ item **em**', 'a Server export is converted');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const exported = formatters.jira({ board: { title: 'Board' }, items: [
    { cardId: 'card', title: 'Issue', description: markdownText, createdAt: '2028-01-02T03:00:00Z', customFields: { 'Jira watcher count': 0, 'Jira source status': 'Awaiting review', 'Jira source status category': 'indeterminate', 'Jira source creation time': '2028-01-01T04:05:06+0200', 'Jira source update time': '2028-01-03T00:00:00Z',
      'Jira status category changed time': '2028-01-02T03:04:05.001-0800',
      'Jira aggregate original estimate (seconds)': 3600, 'Jira aggregate remaining estimate (seconds)': 0,
      'Jira aggregate time spent (seconds)': 3600, 'Jira progress elapsed (seconds)': 0,
      'Jira aggregate progress elapsed (seconds)': 50, 'Jira aggregate progress total (seconds)': 100, 'Jira aggregate progress (%)': 50 } },
  ] });
  assert.equal(exported.wekanTextFormat, 'markdown');
  assert.deepEqual(exported.issues[0].fields.watches, { watchCount: 0 });
  assert.equal(exported.issues[0].fields.status.name, 'Awaiting review');
  assert.deepEqual(exported.issues[0].fields.status.statusCategory, { key: 'indeterminate' });
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira source status category'], 'indeterminate');
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira source status'], 'Awaiting review');
  assert.equal(exported.issues[0].fields.created, '2028-01-01T04:05:06+0200');
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira source update time'], '2028-01-03T00:00:00Z');
  assert.equal(exported.issues[0].fields.aggregatetimeoriginalestimate, 3600);
  assert.equal(exported.issues[0].fields.aggregatetimeestimate, 0);
  assert.equal(exported.issues[0].fields.aggregatetimespent, 3600);
  assert.deepEqual(exported.issues[0].fields.progress, { progress: 0 });
  assert.deepEqual(exported.issues[0].fields.aggregateprogress, { progress: 50, total: 100, percent: 50 });
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira progress elapsed (seconds)'], 0);
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira aggregate progress total (seconds)'], 100);
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira aggregate progress (%)'], 50);
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira aggregate remaining estimate (seconds)'], 0);
  assert.equal(exported.issues[0].fields.statuscategorychangedate, '2028-01-02T03:04:05.001-0800');
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira status category changed time'], '2028-01-02T03:04:05.001-0800');
  assert.equal(jiraIssueExtras(exported.issues[0]).custom_fields['Jira watcher count'], 0);
  assert.equal(parseJira(exported).tasks[0].description, markdownText);

  // --- Everywhere: no Jira text reaches a card unconverted ----------------------
  for (const rel of ['models/jiraCreator.js', 'models/lib/jiraIssueExtras.js', 'models/lib/externalParsers.js']) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.doesNotMatch(src, /adfPlainText\((?:fields\.description|c\.body|comment\.body)\)/, `${rel}: a body through adfPlainText alone`);
  }
  // Jira's XML view also supplies already-rendered Markdown.
  assert.match(fs.readFileSync(path.join(root, 'models/jiraCreator.js'), 'utf8'), /description: this.includeDescription \? jiraTextToMarkdown\(fields\.description, adfPlainText,\s*\{ markdown: jiraTextIsMarkdown\(data\) \|\| data\?\.jiraXmlExport === true, baseUrl: jiraWikiBaseUrl\(issue\) \}\)/);

  console.log('jiraServerImport: ok');
})().catch(error => {
  console.error(error);
  process.exit(1);
});

require('node:test').test('single-character Jira wiki effects survive description write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = 'Grade *A*, -B-, +C+.';
  const markdown = 'Grade **A**, ~~B~~, <u>C</u>.';
  assert.equal(jiraWikiToMarkdown(previous), markdown);
  assert.equal(jiraWikiToMarkdown('Calculate 2*3*4 or a-b-c.'), 'Calculate 2*3*4 or a-b-c.');
  const updated = markdown.replace('Grade', 'Review');
  const wiki = jiraDataCenterDescription(updated, previous, jiraWikiToMarkdown);
  assert.equal(wiki, previous.replace('Grade', 'Review'));
  assertEquivalentDescription(updated, jiraWikiToMarkdown(wiki));
});

require('node:test').test('Jira Data Center writes mixed-format captions as a single link', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const readWiki = value => jiraWikiToMarkdown(value, { baseUrl: 'https://jira.example.test' });
  const links = [
    '[Read *this* and _that_|HELP-14#plan]',
    '[See +the plan+ now|#plan]',
    '[Open -obsolete- records|https://jira.example.test/records]',
    '[Read *this*|#plan][and _that_|#plan]',
  ];
  for (const link of links) {
    const wiki = 'Before editing. ' + link;
    const edited = readWiki(wiki).replace('Before', 'After');
    const written = jiraDataCenterDescription(edited, wiki, readWiki);
    assert.equal(written, 'After editing. ' + link);
    assertEquivalentDescription(edited, readWiki(written));
  }
});

require('node:test').test('Jira Data Center preserves bracketed URL and email links after editing', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const links = [
    '[https://example.org/guide_(latest)]',
    '[mailto:reviewer@example.org]',
    '[mailto:reviewer@example.org?subject=Review]',
    '[ftp://example.org/archives]',
    '[Archives|ftp://example.org/archives]',
  ];
  for (const link of links) {
    const wiki = 'Read ' + link;
    const markdown = jiraWikiToMarkdown(wiki).replace('Read', 'Review');
    const written = jiraDataCenterDescription(markdown, wiki, jiraWikiToMarkdown);
    assert.equal(written, 'Review ' + link);
    assertEquivalentDescription(markdown, jiraWikiToMarkdown(written));
  }
});

require('node:test').test('Jira Data Center preserves formatted link captions on write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = 'Read [*Guide*|https://example.org/guide] and [+FAQ+|https://example.org/faq].';
  const markdown = 'Review [**Guide**](https://example.org/guide) and [<u>FAQ</u>](https://example.org/faq).';
  const wiki = jiraDataCenterDescription(markdown, previous, jiraWikiToMarkdown);
  assert.equal(wiki, previous.replace('Read', 'Review'));
  assertEquivalentDescription(markdown, jiraWikiToMarkdown(wiki));
});

require('node:test').test('adjacent Jira Cloud runs with the same marks stay formatted after editing', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const marks = [{ type: 'strong' }];
  const previous = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Read ' },
    { type: 'text', text: 'run', marks },
    { type: 'text', text: 'book', marks },
  ] }] };
  const markdown = jiraTextToMarkdown(previous, adfPlainText);
  assert.equal(markdown, 'Read **runbook**');
  const edited = markdown.replace('Read', 'Review');
  const updated = jiraCloudDescription(edited, previous);
  assert.deepEqual(updated.content[0].content[1], { type: 'text', text: 'runbook', marks });
  assertEquivalentDescription(edited, jiraTextToMarkdown(updated, adfPlainText));

  const unordered = structuredClone(previous);
  unordered.content[0].content[1].marks = [{ type: 'strong' }, { type: 'em' }];
  unordered.content[0].content[2].marks = [{ type: 'em' }, { type: 'strong' }];
  const unorderedMarkdown = jiraTextToMarkdown(unordered, adfPlainText);
  assert.equal(unorderedMarkdown, 'Read ***runbook***');
  const editedUnordered = unorderedMarkdown.replace('runbook', 'playbook');
  const editedRun = jiraCloudDescription(editedUnordered, unordered).content[0].content[1];
  assert.equal(editedRun.text, 'playbook');
  assert.deepEqual(editedRun.marks.map(mark => mark.type).sort(), ['em', 'strong']);

  const mixed = structuredClone(previous);
  mixed.content[0].content[2].marks = [{ type: 'strong' }, { type: 'em' }];
  const mixedMarkdown = jiraTextToMarkdown(mixed, adfPlainText);
  assert.equal(mixedMarkdown, 'Read <strong>run</strong><strong><em>book</em></strong>');
  const editedMixed = mixedMarkdown.replace('book', 'notes');
  const [, run, notes] = jiraCloudDescription(editedMixed, mixed).content[0].content;
  assert.deepEqual(run, { type: 'text', text: 'run', marks: [{ type: 'strong' }] });
  assert.deepEqual(notes, { type: 'text', text: 'notes', marks: [{ type: 'strong' }, { type: 'em' }] });
});

require('node:test').test('unmarked Jira Cloud text round-trips literal Markdown punctuation', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const text = '# Literal *stars*, \`ticks\`, [labels], <tags> &copy;';
  const adf = { version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
  const markdown = jiraTextToMarkdown(adf, adfPlainText);
  assert.deepEqual(jiraCloudDescription(markdown, adf), adf);
});

require('node:test').test('Jira Cloud paragraph text round-trips list and rule markers', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const content = ['1. Checklist title', '2) Literal number', '+ Added', '- Removed', '---', '===']
    .map(text => ({ type: 'paragraph', content: [{ type: 'text', text }] }));
  const adf = { version: 1, type: 'doc', content };
  assert.deepEqual(jiraCloudDescription(jiraTextToMarkdown(adf, adfPlainText), adf), adf);
});

require('node:test').test('Jira Cloud hard breaks round-trip without changing paragraph structure', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const adf = { version: 1, type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'First line' },
    { type: 'hardBreak' },
    { type: 'text', text: 'Second line' },
  ] }] };
  const markdown = jiraTextToMarkdown(adf, adfPlainText);
  assert.equal(markdown, 'First line  \nSecond line');
  assert.deepEqual(jiraCloudDescription(markdown, adf), adf);
  adf.content[0].content.splice(2, 0, { type: 'hardBreak' });
  const consecutive = jiraTextToMarkdown(adf, adfPlainText);
  assert.equal(consecutive, 'First line<br><br>Second line');
  assert.deepEqual(jiraCloudDescription(consecutive, adf), adf);
  const heading = { ...adf, content: [{ ...adf.content[0], type: 'heading', attrs: { level: 2 },
    content: adf.content[0].content.filter((_, index) => index !== 2),
  }] };
  const headingMarkdown = jiraTextToMarkdown(heading, adfPlainText);
  assert.equal(headingMarkdown, '## First line<br>Second line');
  assert.deepEqual(jiraCloudDescription(headingMarkdown, heading), heading);
});

require('node:test').test('Jira Cloud keeps breaks at paragraph and list item boundaries', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = { type: 'paragraph', content: [
    { type: 'hardBreak' }, { type: 'text', text: 'Build' }, { type: 'hardBreak' },
  ] };
  for (const content of [
    [{ type: 'paragraph', content: [{ type: 'hardBreak' }] }, paragraph],
    [{ type: 'bulletList', content: [{ type: 'listItem', content: [paragraph] }] }],
  ]) {
    const adf = { version: 1, type: 'doc', content };
    assert.deepEqual(jiraCloudDescription(jiraTextToMarkdown(adf, adfPlainText), adf), adf);
  }
});

require('node:test').test('Jira Data Center preserves emphasis on monospace snippets', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraCloudDescription, jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const wiki = 'Use *{{--help}}* or _{{version}}_.';
  const tick = String.fromCharCode(96);
  const markdown = 'Use **' + tick + '--help' + tick + '** or *' + tick + 'version' + tick + '*.';
  const updated = jiraDataCenterDescription(markdown, wiki, jiraWikiToMarkdown);
  assert.equal(updated, wiki);
  assertEquivalentDescription(markdown, jiraWikiToMarkdown(updated));
  assert.throws(() => jiraCloudDescription(markdown, null), /does not support/);
});

require('node:test').test('Jira Data Center writes literal backslashes without creating line breaks', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const markdown = 'Review C:\\Build\\Logs or \\\\server\\share.';
  const wiki = 'Review C:&#92;Build&#92;Logs or &#92;server&#92;share.';
  assert.equal(jiraDataCenterDescription(markdown, null, jiraWikiToMarkdown), wiki);
  assertEquivalentDescription(markdown, jiraWikiToMarkdown(wiki));
  assert.equal(jiraDataCenterDescription(markdown, wiki, jiraWikiToMarkdown), wiki);
});

require('node:test').test('Jira Cloud URL cards stay clickable and retain their ADF type on write-back', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const url = 'https://example.test/guide?q=build&view=1';
  const inlineCard = { type: 'inlineCard', attrs: { url } };
  const adf = { version: 1, type: 'doc', content: [{
    type: 'paragraph', content: [{ type: 'text', text: 'Read ' }, inlineCard],
  }] };
  const markdown = jiraTextToMarkdown(adf, adfPlainText);
  assert.match(markdown, /"jira-inline-card"/);
  const updated = jiraCloudDescription(markdown.replace('Read', 'Review'), adf);
  assert.deepEqual(updated.content[0].content[1], inlineCard);
  const legacy = 'Review <' + url + '>';
  assert.deepEqual(jiraCloudDescription(legacy, adf).content[0].content[1], inlineCard);
  assertEquivalentDescription(legacy, jiraTextToMarkdown(updated, adfPlainText));
  assert.deepEqual(jiraCloudDescription(markdown, null), adf);
  const withLocalId = { ...inlineCard, attrs: { url, localId: 'ref α' } };
  adf.content[0].content[1] = withLocalId;
  adf.content[0].content.push({ type: 'text', text: ' or ' }, {
    type: 'text', text: 'guide', marks: [{ type: 'link', attrs: { href: url } }],
  });
  const marked = jiraTextToMarkdown(adf, adfPlainText);
  assert.deepEqual(jiraCloudDescription(marked, null), adf);
  assert.deepEqual(jiraCloudDescription(marked, adf), adf);
  assert.throws(() => assertEquivalentDescription(marked, marked.replace('ref%20%CE%B1', 'another')), /formatting/);
  const dataCard = { ...inlineCard, attrs: { data: { name: 'Guide' } } };
  adf.content[0].content[1] = dataCard;
  assert.throws(() => jiraCloudDescription('Review', adf), /does not support/);
});

require('node:test').test('Jira Cloud dates stay distinct from literal dates and retain their exact timestamp', async () => {
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const date = { type: 'date', attrs: { timestamp: '1690344879000', localId: 'milestone α' } };
  const doc = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'On ' }, date, { type: 'text', text: ' (2023-07-26)' },
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /<time datetime="2023-07-26T04:14:39.000Z" data-jira-date-id="milestone%20%CE%B1">2023-07-26<\/time>/);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  const edited = sanitizeInput(markdown.replace('On', 'Reviewed on'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  assert.throws(() => jiraCloudDescription(markdown.replace('milestone%20%CE%B1', 'changed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('milestone%20%CE%B1', '%GG'), null), /formatting/);
  const updated = jiraCloudDescription(edited, doc);
  assertEquivalentDescription(edited, jiraTextToMarkdown(updated, adfPlainText));
  assert.deepEqual(updated.content[0].content, [
    { type: 'text', text: 'Reviewed on ' }, date, { type: 'text', text: ' (2023-07-26)' },
  ]);
  assert.throws(() => jiraCloudDescription(markdown.replace('2023-07-26</time>', '2023-07-27</time>'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('2023-07-26T', '2023-02-31T'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown, { ...doc, content: [
    { type: 'paragraph', content: [{ ...date, attrs: { timestamp: 'does not parse' } }] },
  ] }), /formatting/);
});

require('node:test').test('Jira Cloud status badges retain metadata and read the edited label', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const status = { type: 'status', attrs: { text: 'Needs *review* & <check>', color: '#AABBCC', localId: 'a"b', style: 'subtle' } };
  const doc = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Build: ' }, status,
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /<span data-jira-status="#AABBCC\//);
  assert.doesNotMatch(markdown, /<check>/);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  const edited = markdown.replace('Needs', 'Ready for');
  const updated = jiraCloudDescription(edited, doc);
  assert.deepEqual(updated.content[0].content[1], { ...status, attrs: { ...status.attrs, text: 'Ready for *review* & <check>' } });
  assertEquivalentDescription(edited, jiraTextToMarkdown(updated, adfPlainText));
  assert.throws(() => jiraCloudDescription(markdown.replace('#AABBCC', 'invalid'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('a%5C%22b', 'different-id'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('a%5C%22b', ''), null), /formatting/);
  assert.throws(() => jiraCloudDescription('Build: plain text', doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replaceAll('%7B', '%ZZ'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription('<span data-jira-status="yellow/%5B%5D">Label</span>', null), /formatting/);
  const table = { ...doc, content: [{ type: 'table', content: [{ type: 'tableRow', content: [
    { type: 'tableHeader', content: [{ type: 'paragraph', content: [
      { type: 'status', attrs: { color: 'red', text: 'A|B' } },
    ] }] },
  ] }] }] };
  assert.deepEqual(jiraCloudDescription(jiraTextToMarkdown(table, adfPlainText), table), table);
});

require('node:test').test('Jira Cloud retains table display settings through a cell edit', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const attrs = { layout: 'align-start', width: 900, displayMode: 'fixed', isNumberColumnEnabled: true };
  const cell = (type, text) => ({ type, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const doc = { type: 'doc', version: 1, content: [{ type: 'table', attrs, content: [
    { type: 'tableRow', content: [cell('tableHeader', 'Result')] },
    { type: 'tableRow', content: [cell('tableCell', 'Ready')] },
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  const edited = markdown.replace('Ready', 'Done');
  const written = jiraCloudDescription(edited, doc);
  assert.deepEqual(written.content[0].attrs, attrs);
  assert.deepEqual(jiraCloudDescription(edited, null), written);
  const legacy = edited.replace(/<div data-jira-adf-table="([^"]+)"><\/div>/, '<!-- jira-adf-table:$1 -->');
  assert.deepEqual(jiraCloudDescription(legacy, doc), written);
  assertEquivalentDescription(legacy, jiraTextToMarkdown(written, adfPlainText));
  assertEquivalentDescription(edited, jiraTextToMarkdown(written, adfPlainText));
  assert.throws(() => jiraCloudDescription(edited.replace(/^<div data-jira-adf-table="[^"]+"><\/div>\n\n/m, ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(edited.replace('900', '0'), null), /formatting/);
});

require('node:test').test('Jira Cloud edits preserve tables with no header row', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const row = text => ({ type: 'tableRow', content: [{
    type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  }] });
  for (const attrs of [undefined, {}, { layout: 'full-width', isNumberColumnEnabled: true }]) {
    const table = { type: 'table', ...(attrs === undefined ? {} : { attrs }), content: [row('Ready'), row('Next row')] };
    const previous = { type: 'doc', version: 1, content: [table] };
    const edited = jiraTextToMarkdown(previous, adfPlainText).replace('Ready', 'Done');
    const written = jiraCloudDescription(edited, previous);
    assert.deepEqual(written.content[0], { ...table, content: [row('Done'), row('Next row')] });
    assertEquivalentDescription(edited, jiraTextToMarkdown(written, adfPlainText));
    assert.throws(() => jiraCloudDescription(edited.replace('|  |', '| A real header |'), previous), /formatting/);
    assert.throws(() => jiraCloudDescription(edited.replace(/^<div data-jira-adf-table-body="[^"]+"><\/div>\n\n/m, ''), previous), /formatting/);
  }
});

require('node:test').test('Jira Cloud edits preserve rectangular table cell attributes', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const cell = (type, text, attrs) => ({ type, attrs, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const head = { colwidth: [240], background: '#E6FCFF', localId: 'check-heading' };
  const body = { colwidth: [240], background: 'rgb(255, 0, 0)', rowspan: 1, colspan: 1, localId: 'result' };
  const table = { type: 'table', content: [
    { type: 'tableRow', content: [cell('tableHeader', 'Check', head)] },
    { type: 'tableRow', content: [cell('tableCell', 'Ready', body)] },
  ] };
  const doc = { type: 'doc', version: 1, content: [table] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  const edited = markdown.replace('Ready', 'Done');
  const written = jiraCloudDescription(edited, doc);
  assert.deepEqual(written.content[0].content[0].content[0], cell('tableHeader', 'Check', head));
  assert.deepEqual(written.content[0].content[1].content[0], cell('tableCell', 'Done', body));
  const withAddedRow = jiraCloudDescription(edited + '\n| Added row |', doc);
  assert.equal(withAddedRow.content[0].content[2].content[0].content[0].content[0].text, 'Added row');
  assertEquivalentDescription(edited, jiraTextToMarkdown(written, adfPlainText));
  assert.throws(() => jiraCloudDescription(edited.replace(/<span data-jira-adf-cell="[^"]+"><\/span>/g, ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(edited.replace('%5B240%5D', '%5B0%5D'), null), /formatting/);
});

require('node:test').test('Jira Cloud restores merged table cells and rejects text in covered positions', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const cell = (type, text, attrs) => ({ type, ...(attrs ? { attrs } : {}),
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const a = { colspan: 2, colwidth: [200, 0] };
  const b = { rowspan: 2, background: '#ABC' };
  const table = { type: 'table', content: [
    { type: 'tableRow', content: [cell('tableHeader', 'Deployment', a)] },
    { type: 'tableRow', content: [cell('tableCell', 'Ready', b), cell('tableCell', 'Tuesday')] },
    { type: 'tableRow', attrs: { localId: 'wednesday-α' }, content: [cell('tableCell', 'Wednesday')] },
  ] };
  const doc = { type: 'doc', version: 1, content: [table] };
  const imported = jiraTextToMarkdown(doc, adfPlainText);
  const edited = sanitizeInput(imported.replace('Ready', 'Done'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const restored = jiraCloudDescription(edited, doc);
  const expected = structuredClone(doc);
  expected.content[0].content[1].content[0].content[0].content[0].text = 'Done';
  assert.deepEqual(restored, expected);
  assertEquivalentDescription(edited, jiraTextToMarkdown(restored, adfPlainText));
  assert.throws(() => jiraCloudDescription(edited.replace('|  | <span data-jira-row-id=', '| New cell | <span data-jira-row-id='), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(edited.replace('wednesday-%CE%B1', 'changed'), doc), /formatting/);
  const marker = '<span data-jira-row-id="wednesday-%CE%B1"></span>';
  assert.throws(() => jiraCloudDescription(edited.replace('|  | ' + marker, '| ' + marker + ' | '), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(edited.replace('%22rowspan%22%3A2', '%22rowspan%22%3A3'), null), /formatting/);
  assert.throws(() => jiraCloudDescription(edited.replace('%22colspan%22%3A2', '%22colspan%22%3A1001'), null), /formatting/);
});

require('node:test').test('Jira Cloud mentions preserve the account id and optional labels', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const mentions = [
    { id: 'jira:account', text: '@board_members <&>', userType: 'APP', accessLevel: '', localId: 'mention-α' },
    { id: 'all', userType: 'SPECIAL', accessLevel: 'DEFAULT' },
    { id: 'abc', text: '' },
    { id: 'def', text: '@unknown' },
  ].map(attrs => ({ type: 'mention', attrs }));
  const doc = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: mentions }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.doesNotMatch(markdown, /@board_members/);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  const updated = jiraCloudDescription(markdown.replace('board\\_members', 'Alex'), doc);
  assert.deepEqual(updated.content[0].content[0], { ...mentions[0], attrs: { ...mentions[0].attrs, text: '@Alex <&>' } });
  assert.throws(() => jiraCloudDescription(markdown.replace('DEFAULT', 'UNKNOWN'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replaceAll('mention-%CE%B1', 'changed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replaceAll('mention-%CE%B1', '%00'), null), /formatting/);
});

require('node:test').test('Jira Cloud emoji preserve Unicode and custom IDs on write-back', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const emoji = [
    { shortName: ':thumbsup::skin-tone-2:', id: '1f44d', text: '👍🏽', localId: 'emoji-α' },
    { shortName: ':jira-custom:', id: 'jira-custom-id' },
    { shortName: ':empty:', text: '' },
    { shortName: ':atlassian:', id: 'atlassian-example', text: ':atlassian:' },
  ].map(attrs => ({ type: 'emoji', attrs }));
  const doc = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: emoji }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, />👍🏽<\/span>/);
  assert.match(markdown, />:jira-custom:<\/span>/);
  assert.deepEqual(jiraCloudDescription(markdown, doc), doc);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  assert.throws(() => jiraCloudDescription(markdown.replace('emoji-%CE%B1', 'changed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('shortName', 'unknown'), doc), /formatting/);
});

require('node:test').test('Jira Data Center write-back keeps blank lines surrounding the description', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = '\nBefore *review*\n\n';
  const imported = jiraWikiToMarkdown(previous);
  const edit = imported.replace('Before', 'After');
  const updated = jiraDataCenterDescription(edit, previous, jiraWikiToMarkdown);
  assert.equal(updated, '\nAfter *review*\n\n');
  assertEquivalentDescription(edit, jiraWikiToMarkdown(updated));
  assert.equal(jiraDataCenterDescription(edit, previous.replaceAll('\n', '\r\n'), jiraWikiToMarkdown), updated);
  assert.equal(jiraDataCenterDescription('', previous, jiraWikiToMarkdown), null);
  assert.equal(jiraDataCenterDescription('New', '\n\n', jiraWikiToMarkdown), 'New');
  assert.throws(() => jiraDataCenterDescription(edit, '\n{include:original}\n', jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira Cloud expandable sections keep their title and editable blocks', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const doc = { type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Before' }] },
    { type: 'expand', attrs: { title: 'Notes <&> \\*' }, content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Verify it', marks: [{ type: 'strong' }] }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Next' }] },
      { type: 'panel', attrs: { panelType: 'custom', localId: 'panel-提示', panelColor: '#deebff',
        panelIcon: ':wave:', panelIconId: '1f44b', panelIconText: '👋' }, content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Review panel' }] },
      ] },
      { type: 'blockquote', attrs: { localId: 'expand-quote' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Review quote' }] }] },
      { type: 'blockCard', attrs: { url: 'https://example.test/guide?build=4&mode=preview',
        localId: 'docs card' } },
    ] },
    { type: 'expand', attrs: { localId: '部署-24' }, content: [{ type: 'paragraph' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'After' }] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /<summary>Notes &lt;&amp;&gt;/);
  assert.deepEqual(jiraCloudDescription(markdown, doc), doc);
  assert.match(markdown, /data-jira-expand-id="%E9%83%A8%E7%BD%B2-24"/);
  assert.throws(() => jiraCloudDescription(markdown.replace(' data-jira-expand-id="%E9%83%A8%E7%BD%B2-24"', ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('%E9%83%A8%E7%BD%B2-24', '%zz'), doc), /formatting/);
  const edited = markdown.replace('Verify it', 'Checked').replaceAll('Review', 'Edited');
  const updated = jiraCloudDescription(edited, doc);
  const expected = structuredClone(doc);
  expected.content[1].content[0].content[0].text = 'Checked';
  expected.content[1].content[2].content[0].content[0].text = 'Edited panel';
  expected.content[1].content[3].content[0].content[0].text = 'Edited quote';
  assert.deepEqual(updated, expected);
  assertEquivalentDescription(edited, jiraTextToMarkdown(updated, adfPlainText));
  assert.match(markdown, /jira-block-card:docs%20card/);
  assert.throws(() => jiraCloudDescription(markdown.replace('jira-block-card:docs%20card', 'jira-block-card'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('</details>', ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('</div>', ''), doc), /formatting/);
  const unsupportedPanel = structuredClone(doc);
  unsupportedPanel.content[1].content[2].attrs.panelIcon = 123;
  assert.throws(() => jiraCloudDescription(markdown.replace(' data-jira-panel-id="panel-%E6%8F%90%E7%A4%BA"', ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown, unsupportedPanel), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace(/ data-jira-panel-overrides="[^"]+"/, ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('%23deebff', '%23ff0000'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('%23deebff', '%zz'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('data-jira-expand=', 'onclick='), doc), /formatting/);
});

require('node:test').test('Jira Cloud write-back edits untitled expandable sections without attributes', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const card = { type: 'blockCard', attrs: { url: 'https://example.test/guide' } };
  const doc = { type: 'doc', version: 1, content: [{ type: 'expand', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Before editing' }] }, card,
  ] }] };
  const edited = jiraTextToMarkdown(doc, adfPlainText).replace('Before editing', 'After editing');
  const updated = jiraCloudDescription(edited, doc);
  assert.deepEqual(updated.content, [{ type: 'expand', attrs: {}, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'After editing' }] }, card,
  ] }]);
  assertEquivalentDescription(edited, jiraTextToMarkdown(updated, adfPlainText));
  for (const attrs of [null, [], { title: 3 }]) {
    const invalid = { ...doc, content: [{ ...doc.content[0], attrs }] };
    assert.throws(() => jiraCloudDescription(edited, invalid), /formatting/);
  }
});

require('node:test').test('Jira Cloud table cells retain headings, multiple paragraphs and hard breaks', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const text = value => ({ type: 'text', text: value });
  const doc = { type: 'doc', version: 1, content: [{ type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableHeader', content: [
      { type: 'heading', attrs: { level: 2 }, content: [text('Notes')] },
    ] }] },
    { type: 'tableRow', content: [{ type: 'tableCell', content: [
      { type: 'paragraph', content: [text('First | record'), { type: 'hardBreak' }, text('Continuation')] },
      { type: 'heading', attrs: { level: 3 }, content: [text('Next')] },
      { type: 'paragraph', content: [{ ...text('Before'), marks: [{ type: 'strong' }] }] },
      { type: 'paragraph' },
    ] }] },
  ] }] };
  const imported = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(imported, /data-jira-cell-block="h2"/);
  assert.match(imported, /data-jira-cell-block="h3"/);
  assert.deepEqual(jiraCloudDescription(imported, doc), doc);
  assert.deepEqual(jiraCloudDescription(imported, null), doc);
  const edited = imported.replace('Before', 'After');
  const written = jiraCloudDescription(edited, doc);
  assert.equal(written.content[0].content[1].content[0].content[2].content[0].text, 'After');
  assertEquivalentDescription(edited, jiraTextToMarkdown(written, adfPlainText));
  assert.throws(() => jiraCloudDescription(edited.replace('data-jira-cell-block="h3"', 'data-jira-cell-block="h9"'), doc), /formatting/);
});

require('node:test').test('Jira Cloud description edits retain media groups within table cells', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const image = id => ({ type: 'media', attrs: { id, type: 'file', collection: 'jira' } });
  const doc = { type: 'doc', version: 1, content: [{ type: 'table', content: [
    { type: 'tableRow', content: [
      { type: 'tableHeader', content: [paragraph('Review'), { type: 'mediaSingle', content: [image('first')] }] },
      { type: 'tableHeader', content: [paragraph('Notes')] },
    ] },
    { type: 'tableRow', content: [
      { type: 'tableCell', content: [{ type: 'mediaGroup', content: [image('second'), image('third')] }] },
      { type: 'tableCell', content: [paragraph('Ready'), { type: 'nestedExpand', attrs: { title: 'Evidence' }, content: [
        { type: 'mediaSingle', content: [image('nested')] },
        { type: 'mediaGroup', content: [image('nested-one'), image('nested-two')] },
        { type: 'panel', attrs: { panelType: 'note' }, content: [
          paragraph('Details'), { type: 'mediaSingle', content: [image('panel')] },
        ] },
        { type: 'blockquote', content: [
          { type: 'mediaGroup', content: [image('quote-one'), image('quote-two')] },
        ] },
      ] }] },
    ] },
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /\[Jira table media 1\]/);
  assert.match(markdown, /\[Jira table media 2\]/);
  assert.match(markdown, /\[Jira disclosure media 2\]/);
  assert.match(markdown, /\[Jira table panel media 1\]/);
  assert.match(markdown, /\[Jira table quote media 1\]/);
  const updated = sanitizeInput(markdown.replace('Ready', 'Done'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const expected = structuredClone(doc);
  expected.content[0].content[1].content[1].content[0] = paragraph('Done');
  assert.deepEqual(jiraCloudDescription(updated, doc), expected);
  assertEquivalentDescription(updated, jiraTextToMarkdown(expected, adfPlainText));
  assert.throws(() => jiraCloudDescription(updated.replace('table media 1', 'table media 2'), doc), /formatting/);
  const moved = updated.replace('<span data-jira-cell-block="p">`[Jira table media 2]`</span>', '') +
    '\n\n`[Jira table media 2]`';
  assert.throws(() => jiraCloudDescription(moved, doc), /formatting/);
  assert.throws(() => jiraCloudDescription(updated.replace('disclosure media 1', 'table media 1'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(updated.replace('table panel media 1', 'table quote media 1'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(updated.replace('`[Jira disclosure media 2]`', 'Removed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown, null), /formatting/);
  const portable = jiraCloudDescription(markdown, null, { mediaReferencesAsText: true });
  assert.equal(portable.content[0].content[1].content[0].content[0].content[0].text, '[Jira table media 2]');
});

require('node:test').test('Jira Cloud retains media in nested list items and table lists', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const image = id => ({ type: 'mediaSingle', content: [{ type: 'media', attrs: { id, type: 'file', collection: 'jira' } }] });
  const list = prefix => ({ type: 'bulletList', content: [{ type: 'listItem', content: [
    paragraph('Review'), image(prefix + 'first'),
    { type: 'orderedList', attrs: { order: 4 }, content: [{ type: 'listItem', content: [
      paragraph('Verify'), image(prefix + 'nested'),
    ] }] },
    image(prefix + 'last'),
  ] }] });
  const doc = { type: 'doc', version: 1, content: [list('root-'),
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [list('table-')] }] }] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /\[Jira list media 3\]/);
  assert.match(markdown, /\[Jira table list media 3\]/);
  const updated = sanitizeInput(markdown.replace('Review', 'Edited'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const expected = structuredClone(doc);
  expected.content[0].content[0].content[0] = paragraph('Edited');
  assert.deepEqual(jiraCloudDescription(updated, doc), expected);
  assertEquivalentDescription(updated, jiraTextToMarkdown(expected, adfPlainText));
  assert.throws(() => jiraCloudDescription(updated.replace('table list media 1', 'table list media 2'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(updated.replace('list media 2', 'quote media 2'), doc), /formatting/);
  assert.doesNotThrow(() => jiraCloudDescription(updated, null, { mediaReferencesAsText: true }));
});

require('node:test').test('Jira Cloud description edits preserve media inside panels', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const image = id => ({ type: 'media', attrs: { id, type: 'file', collection: 'jira' } });
  const panel = { type: 'panel', attrs: { panelType: 'info' }, content: [
    paragraph('Review'), { type: 'mediaSingle', content: [image('first')] },
  ] };
  const doc = { type: 'doc', version: 1, content: [panel,
    { type: 'expand', attrs: { title: 'Details' }, content: [
      { type: 'panel', attrs: { panelType: 'note' }, content: [
        { type: 'mediaGroup', content: [image('second'), image('third')] },
      ] },
    ] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  const updated = sanitizeInput(markdown.replace('Review', 'Done'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const expected = structuredClone(doc);
  expected.content[0].content[0] = paragraph('Done');
  assert.deepEqual(jiraCloudDescription(updated, doc), expected);
  assertEquivalentDescription(updated, jiraTextToMarkdown(expected, adfPlainText));
  assert.throws(() => jiraCloudDescription(updated.replace('panel media 1', 'panel media 2'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(updated.replace('panel media 1', 'quote media 1'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(updated, null), /formatting/);
  const exported = jiraCloudDescription(updated, null, { mediaReferencesAsText: true });
  assert.equal(exported.content[0].content[1].content[0].text, '[Jira panel media 1]');
});

require('node:test').test('Jira Cloud description edits preserve media inside blockquotes', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const image = id => ({ type: 'mediaSingle', attrs: { layout: 'center' },
    content: [{ type: 'media', attrs: { id, type: 'file', collection: 'jira' } }] });
  const group = { type: 'mediaGroup', content: [...image('second').content, ...image('another').content] };
  const quote = { type: 'blockquote', content: [paragraph('Review'), image('first'), group] };
  const labeled = { type: 'blockquote', attrs: { localId: 'quoted-result' }, content: [paragraph('Result'), image('third')] };
  const doc = { type: 'doc', version: 1, content: [
    paragraph('Summary'), quote, { type: 'expand', attrs: { title: 'Details' }, content: [labeled] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /<blockquote>\n\nReview\n\n`\[Jira quote media 1\]`/);
  assert.match(markdown, /\[Jira quote media 3\]/);
  const updated = jiraCloudDescription(markdown.replace('Summary', 'Updated'), doc);
  assert.deepEqual(updated, { ...doc, content: [paragraph('Updated'), ...doc.content.slice(1)] });
  assertEquivalentDescription(markdown.replace('Summary', 'Updated'), jiraTextToMarkdown(updated, adfPlainText));
  for (const changed of [
    markdown.replace('[Jira quote media 1]', '[Jira quote media 2]'),
    markdown.replace('<blockquote>', '').replace('</blockquote>', ''),
    markdown.replace('`[Jira quote media 2]`', 'Removed'),
  ]) {
    assert.throws(() => jiraCloudDescription(changed, doc), /formatting/);
  }
  assert.throws(() => jiraCloudDescription(markdown, null), /formatting/);
  const sanitized = sanitizeInput(markdown, { allowJiraTextColor: true, allowJiraCloudNodes: true });
  assert.deepEqual(jiraCloudDescription(sanitized, doc), doc);
  assert.doesNotThrow(() => jiraCloudDescription(sanitized, null, { mediaReferencesAsText: true }));
});

require('node:test').test('Jira Data Center preserves same-issue attachment references through text edits', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const wiki = 'Review [^Test results (2026).pdf] and [^tilinpäätös_v2.xlsx].';
  const imported = sanitizeInput(jiraWikiToMarkdown(wiki), { allowJiraTextColor: true });
  assert.equal(imported, wiki);
  const edited = imported.replace('Review', 'Inspect');
  const written = jiraDataCenterDescription(edited, wiki, jiraWikiToMarkdown);
  assert.equal(written, edited);
  assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  for (const wiki of [
    'Review *one [^results.pdf] and [^notes.txt]*.',
    'Review _[^results.pdf] for the outcome_.',
    'Review -[^results.pdf]- and {color:red}[^notes.txt]{color}.',
  ]) {
    const markdown = sanitizeInput(jiraWikiToMarkdown(wiki), { allowJiraTextColor: true });
    const updated = jiraDataCenterDescription(markdown.replace('Review', 'Inspect'), wiki, jiraWikiToMarkdown);
    assert.equal(updated, wiki.replace('Review', 'Inspect'));
    assertEquivalentDescription(markdown.replace('Review', 'Inspect'), jiraWikiToMarkdown(updated));
  }
  const table = '||Document||\n|[^results.pdf]|';
  assert.equal(jiraDataCenterDescription(jiraWikiToMarkdown(table), table, jiraWikiToMarkdown), table);
  assert.equal(jiraDataCenterDescription('Use `[^paper.pdf]`.', null, jiraWikiToMarkdown), 'Use {{[^paper.pdf]}}.');
  assert.equal(jiraDataCenterDescription('Use \\[^paper.pdf\\].', null, jiraWikiToMarkdown), 'Use \\[^paper.pdf\\].');
  assert.equal(jiraDataCenterDescription('Use [^../paper.pdf].', null, jiraWikiToMarkdown), 'Use \\[^../paper.pdf\\].');
});

require('node:test').test('Jira Data Center preserves alternate dash list markers during edits', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const wiki of ['- Build\n- Verify', '* Plan\n- Build\n# Verify', '* Plan\n\n- Build\n\n* Verify']) {
    const markdown = jiraWikiToMarkdown(wiki).replace('Build', 'Compile');
    const written = jiraDataCenterDescription(markdown, wiki, jiraWikiToMarkdown);
    assert.equal(written, wiki.replace('Build', 'Compile'));
    assertEquivalentDescription(markdown, jiraWikiToMarkdown(written));
  }
  assert.throws(() => jiraDataCenterDescription('- Compile', '- Build', jiraWikiToMarkdown), /formatting/);
  assert.throws(() => jiraDataCenterDescription('+ Build\n  - Verify', null, jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira Data Center preserves image options in wiki table cells', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription } = await import('../models/lib/jiraDescriptionWriteBack.js');
  const wiki = '||Diagram||Notes||\n|!diagram.png|thumbnail, alt=Build diagram, border=2, bordercolor=navy, title=Build preview!|Before|';
  const markdown = jiraWikiToMarkdown(wiki);
  assert.match(markdown, /!\[Build diagram\]\(diagram\.png "jira-image-options:/);
  assert.equal(jiraDataCenterDescription(markdown.replace('Before', 'After'), wiki, jiraWikiToMarkdown),
    wiki.replace('Before', 'After'));
  assert.throws(() => jiraDataCenterDescription(markdown.replace('thumbnail', 'border'), wiki, jiraWikiToMarkdown),
    /formatting/);
});

require('node:test').test('Jira Data Center preserves supported image attributes through description edits', async () => {
  const { jiraWikiToMarkdown, linkImportedImages } = await import('../models/lib/jiraWikiMarkup.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const wiki = 'Review !diagram.png|thumbnail, align=right, vspace=4, width=320, height=240, alt=Build diagram, border=0, bordercolor=#0af, title=Build preview! today.';
  const markdown = sanitizeInput(jiraWikiToMarkdown(wiki), { allowJiraTextColor: true });
  const edited = markdown.replace('Review', 'Inspect');
  const updated = jiraDataCenterDescription(edited, wiki, jiraWikiToMarkdown);
  assert.equal(updated, wiki.replace('Review', 'Inspect'));
  assertEquivalentDescription(edited, jiraWikiToMarkdown(updated));
  assert.match(linkImportedImages(markdown, { 'diagram.png': '/files/diagram' }), /\(\/files\/diagram "jira-image-options:/);
  assert.throws(() => jiraDataCenterDescription(edited.replace(/ "jira-image-options:[^"]+"/, ''), wiki, jiraWikiToMarkdown), /formatting/);
  for (const options of ['width=0', 'height=20,height=40', 'align=unknown', 'onload=x', 'thumbnail=true', 'border=-1', 'bordercolor=inherit', 'title=<b>unsafe</b>']) {
    const invalid = `![diagram.png](diagram.png "jira-image-options:${encodeURIComponent(options)}")`;
    assert.throws(() => jiraDataCenterDescription(invalid, null, jiraWikiToMarkdown), /formatting/);
  }
  assert.throws(() => jiraDataCenterDescription('![diagram.png](https://example.test/diagram.png "jira-image-options:thumbnail")',
    null, jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira Data Center round-trips image attachment filenames with Unicode and spaces', async () => {
  const { jiraWikiToMarkdown, linkImportedImages } = await import('../models/lib/jiraWikiMarkup.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const filename = 'Kuva ää (2).png';
  const encoded = 'Kuva%20%C3%A4%C3%A4%20%282%29.png';
  for (const wiki of [
    `Before !${filename}! after.`,
    `||Image||Notes||\n|!${filename}|thumbnail, width=320!|Before|`,
  ]) {
    const markdown = sanitizeInput(jiraWikiToMarkdown(wiki), { allowJiraTextColor: true });
    assert.ok(markdown.includes(encoded));
    const localEdit = markdown.replace('Before', 'Reviewed');
    const written = jiraDataCenterDescription(localEdit, wiki, jiraWikiToMarkdown);
    assert.equal(written, wiki.replace('Before', 'Reviewed'));
    assertEquivalentDescription(localEdit, jiraWikiToMarkdown(written));
    const linked = linkImportedImages(markdown, { [filename]: '/files/stored-image' });
    assert.ok(linked.includes('(/files/stored-image'));
    assert.ok(!linked.includes(encoded));
  }
  assert.throws(() => jiraDataCenterDescription('![Image](..%2FKuva.png)', null, jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira imports resolve file references while preserving code and ambiguous references', async () => {
  const { jiraWikiToMarkdown, linkImportedJiraAttachments } = await import('../models/lib/jiraWikiMarkup.js');
  const markdown = jiraWikiToMarkdown('Review *[^Test results.txt]*; {{[^Test results.txt]}}; [^missing.txt].');
  assert.equal(linkImportedJiraAttachments(markdown, { 'Test results.txt': '/files/report', 'missing.txt': null }),
    'Review **[Test results.txt](/files/report)**; `[^Test results.txt]`; [^missing.txt].');
  const literal = 'Example \\[^Test results.txt] and [^Test results.txt](https://example.test).';
  assert.equal(linkImportedJiraAttachments(literal, { 'Test results.txt': '/files/report' }), literal);
});

require('node:test').test('Jira Data Center preserves linked wiki images in descriptions and tables', async () => {
  const { jiraWikiToMarkdown, linkImportedImages } = await import('../models/lib/jiraWikiMarkup.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const target = 'https://example.test/guide_(latest)';
  const linked = `[!Kuva ää.png|thumbnail, alt=Build preview!|${target}]`;
  for (const wiki of [
    `Before [!https://example.test/diagram.png!|${target}].`,
    `||Image||Notes||\n|${linked}|Before|`,
  ]) {
    const markdown = sanitizeInput(jiraWikiToMarkdown(wiki), { allowJiraTextColor: true });
    assert.match(markdown, /\[!\[/);
    const edited = markdown.replace('Before', 'Reviewed');
    const written = jiraDataCenterDescription(edited, wiki, jiraWikiToMarkdown);
    assert.equal(written, wiki.replace('Before', 'Reviewed'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  }
  assert.ok(linkImportedImages(jiraWikiToMarkdown(linked), { 'Kuva ää.png': '/files/image' })
    .includes('[![Build preview](/files/image'));
  assert.throws(() => jiraDataCenterDescription('[text ![diagram.png](diagram.png)](https://example.test)', null, jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira URL destinations retain literal entity-like query text', async () => {
  const { jiraTextToMarkdown, jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const href = 'https://example.test/guide?q=1&copy;=2&view=3';
  const image = 'https://example.test/logo.png?q=1&copy;=2';
  const markdownIt = require('markdown-it')();
  const document = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Guide', marks: [{ type: 'link', attrs: { href } }] },
  ] }] };
  const cloud = jiraTextToMarkdown(document, adfPlainText);
  assert.equal(jiraCloudDescription(cloud, document).content[0].content[0].marks[0].attrs.href, href);
  const wiki = `[Guide|${href}]

!${image}|alt=Logo!`;
  const converted = jiraWikiToMarkdown(wiki);
  const renamed = converted.replace('Guide', 'Runbook');
  const written = jiraDataCenterDescription(renamed, wiki, jiraWikiToMarkdown);
  assert.match(written, /\[Runbook\|https:\/\/example\.test\/guide\?q=1&copy;=2&view=3\]/);
  assertEquivalentDescription(renamed, jiraWikiToMarkdown(written));
  assert.match(markdownIt.render(converted), /src="https:\/\/example\.test\/logo\.png\?q=1&amp;copy;=2"/);
});

require('node:test').test('Jira Cloud retains explicit hard break text through sanitization', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const literalBreak = { type: 'hardBreak', attrs: { text: '\n' } };
  const doc = { type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [literalBreak] },
    { type: 'paragraph', content: [
      { type: 'text', text: 'Before' }, literalBreak, { type: 'hardBreak' }, { type: 'text', text: 'After' },
    ] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'First' }, literalBreak, { type: 'text', text: 'Second' }] },
    ] }] }] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  const sanitized = sanitizeInput(markdown, { allowJiraTextColor: true, allowJiraCloudNodes: true });
  assert.deepEqual(jiraCloudDescription(sanitized, doc), doc);
  assertEquivalentDescription(sanitized, markdown);
  assert.throws(() => jiraCloudDescription(markdown.replace('text="true"', 'text="false"'), null), /formatting/);
  const invalid = structuredClone(doc);
  invalid.content[0].content[0].attrs.text = 'not a break';
  assert.throws(() => jiraCloudDescription(markdown, invalid), /formatting/);
});

require('node:test').test('Jira Cloud round-trips list and item IDs in nested lists and table cells', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const item = (localId, ...content) => ({ type: 'listItem', attrs: { localId }, content });
  const nested = { type: 'orderedList', attrs: { order: 4, localId: 'stages-α' }, content: [
    item('nested-item', paragraph('Verify')),
  ] };
  const doc = { type: 'doc', version: 1, content: [
    { type: 'bulletList', attrs: { localId: 'pipeline' }, content: [
      item('first-item', paragraph('Build'), nested),
      item('empty-lead', { type: 'paragraph', content: [] }, { ...nested, attrs: { order: 4, localId: 'empty-nested' } }),
      item('code-item', { type: 'codeBlock', content: [{ type: 'text', text: 'review();\n' }] }),
    ] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [
      { ...nested, attrs: { order: 4, localId: 'table-list' }, content: [item('table-item', paragraph('Release'))] },
    ] }] }] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  const sanitized = sanitizeInput(markdown.replace('Build', 'Compile'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const expected = structuredClone(doc);
  expected.content[0].content[0].content[0] = paragraph('Compile');
  assert.deepEqual(jiraCloudDescription(sanitized, doc), expected);
  assert.throws(() => jiraCloudDescription(markdown.replace('table-item', 'changed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replaceAll('first-item', '%00'), null), /formatting/);
});

require('node:test').test('Jira Cloud retains paragraph and heading IDs across Markdown and tables', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const text = text => ({ type: 'text', text });
  const doc = { type: 'doc', version: 1, content: [
    { type: 'heading', attrs: { level: 2, localId: 'title-α' }, content: [text('Overview')] },
    { type: 'paragraph', attrs: { localId: 'empty' }, content: [] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [
      { type: 'paragraph', attrs: { localId: 'list item' }, content: [text('Review')] },
    ] }] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [
      { type: 'paragraph', attrs: { localId: 'table row' }, content: [text('Release')] },
    ] }] }] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  const edited = sanitizeInput(markdown.replace('Overview', 'Plan'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const updated = jiraCloudDescription(edited, doc);
  assert.equal(updated.content[0].content[0].text, 'Plan');
  assertEquivalentDescription(edited, jiraTextToMarkdown(updated, adfPlainText));
  assert.throws(() => jiraCloudDescription(markdown.replace('table%20row', 'changed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('title-%CE%B1', '%GG'), null), /formatting/);
});

require('node:test').test('Jira Cloud preserves horizontal rules and their local IDs through export sanitization', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const doc = { type: 'doc', version: 1, content: [
    paragraph('Before'),
    { type: 'rule', attrs: { localId: 'draft α' } },
    paragraph('After'),
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [
      paragraph('Checklist'), { type: 'rule', attrs: { localId: 'cell rule' } },
      paragraph('Notes'), { type: 'rule' },
    ] }] }] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  const sanitized = sanitizeInput(markdown.replace('Before', 'Reviewed'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const updated = jiraCloudDescription(sanitized, doc);
  assert.deepEqual(updated, { ...doc, content: [paragraph('Reviewed'), ...doc.content.slice(1)] });
  assertEquivalentDescription(sanitized, jiraTextToMarkdown(updated, adfPlainText));
  assert.throws(() => jiraCloudDescription(markdown.replace('cell%20rule', 'changed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('draft%20%CE%B1', '%GG'), null), /formatting/);
});

require('node:test').test('Jira Cloud code fences preserve the final newline without a local ID', async () => {
  const { jiraTextToMarkdown, jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const blocks = ['const x = 1;', 'const y = 2;\n', 'ordinary text'].map((text, index) => ({
    type: 'codeBlock', ...(index < 2 ? { attrs: { language: 'js' } } : {}), content: [{ type: 'text', text }],
  }));
  const doc = { type: 'doc', version: 1, content: blocks };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  assert.deepEqual(jiraCloudDescription(markdown, doc), doc);
  assert.throws(() => assertEquivalentDescription(markdown, markdown.replace('js jira-code-no-eol', 'js')), /formatting/);
  const wiki = jiraDataCenterDescription(markdown, null, jiraWikiToMarkdown);
  assert.match(wiki, /\{code:js\}\nconst x = 1;\{code\}/);
});

require('node:test').test('Jira Cloud code fences preserve local IDs and literal code endings', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const block = (attrs, text) => ({ type: 'codeBlock', attrs, content: [{ type: 'text', text }] });
  const doc = { type: 'doc', version: 1, content: [
    block({ language: 'javascript', localId: 'draft α', uniqueId: 'revision α' }, 'const value = "```";'),
    block({ uniqueId: 'plain-code' }, 'second line\n'),
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  const updated = jiraCloudDescription(markdown.replace('value', 'result'), doc);
  assert.deepEqual(updated.content, [
    block({ language: 'javascript', localId: 'draft α', uniqueId: 'revision α' }, 'const result = "```";'),
    doc.content[1],
  ]);
  assertEquivalentDescription(markdown, jiraTextToMarkdown(doc, adfPlainText));
  assert.throws(() => assertEquivalentDescription(markdown,
    markdown.replace('draft%20%CE%B1', 'changed')), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('draft%20%CE%B1', 'changed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('revision%20%CE%B1', 'changed'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('draft%20%CE%B1', '%GG'), null), /formatting/);
});

require('node:test').test('Jira Cloud table cells retain literal code and its language through export sanitization', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const code = '\n  const value = "<script>" | 2;\n\n\tconsole.log(value, "\\|", "&lt;", "javascript:");\n';
  const block = { type: 'codeBlock', attrs: { language: 'TypeScript', localId: 'table code', uniqueId: 'table revision', wrap: false, hideLineNumbers: true }, content: [{ type: 'text', text: code }] };
  const doc = { type: 'doc', version: 1, content: [{ type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableCell', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Example' }] }, block, { type: 'codeBlock' },
    ] }] },
  ] }] };
  const imported = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(imported, /data-jira-cell-block="code-TypeScript~table%20code"/);
  assert.match(imported, /data-jira-code-unique-id="table%20revision"/);
  assert.deepEqual(jiraCloudDescription(imported, null), doc);
  assert.throws(() => jiraCloudDescription(imported.replace('false:true', 'true:true'), doc), /formatting/);
  const edited = imported.replace('console.log', 'console.warn');
  const sanitized = sanitizeInput(edited, { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const written = jiraCloudDescription(sanitized, doc);
  assert.deepEqual(written.content[0].content[0].content[0].content[1], {
    ...block, content: [{ type: 'text', text: code.replace('console.log', 'console.warn') }],
  });
  assertEquivalentDescription(edited, jiraTextToMarkdown(written, adfPlainText));
  assert.throws(() => jiraCloudDescription(edited.replace('console.warn', '**formatted**'), doc), /formatting/);
});

require('node:test').test('Jira Cloud table lists retain nesting, numbering, and formatted item blocks', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const doc = { type: 'doc', version: 1, content: [{ type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableHeader', content: [paragraph('Checks')] }] },
    { type: 'tableRow', content: [{ type: 'tableCell', content: [
      paragraph('Before'),
      { type: 'orderedList', attrs: { order: 4 }, content: [
        { type: 'listItem', content: [paragraph('Build | verify'), { type: 'bulletList', content: [
          { type: 'listItem', content: [paragraph('Inspect'), {
            type: 'codeBlock', content: [{ type: 'text', text: 'a | b\n  <literal>' }],
          }] },
        ] }] },
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Record', marks: [{ type: 'strong' }] }] }] },
      ] },
      { type: 'orderedList', content: [{ type: 'listItem', content: [paragraph('Independent list')] }] },
    ] }] },
  ] }] };
  const imported = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(imported, /<ol start="4"><li>/);
  assert.deepEqual(jiraCloudDescription(imported, null), doc);
  const edited = sanitizeInput(imported.replace('Inspect', 'Review'), { allowJiraTextColor: true, allowJiraCloudNodes: true });
  const written = jiraCloudDescription(edited, doc);
  const expected = structuredClone(doc);
  expected.content[0].content[1].content[0].content[1].content[0].content[1].content[0].content[0] = paragraph('Review');
  assert.deepEqual(written, expected);
  assertEquivalentDescription(edited, jiraTextToMarkdown(written, adfPlainText));
  for (const invalid of [edited.replace('<li>', ''), edited.replace('start="4"', 'start="-4"')]) {
    assert.throws(() => jiraCloudDescription(invalid, doc), /formatting/);
  }
});

require('node:test').test('Jira Cloud table disclosures retain their title, formatting, and neighboring paragraphs', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const doc = { type: 'doc', version: 1, content: [{ type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableHeader', content: [paragraph('Notes')] }] },
    { type: 'tableRow', content: [{ type: 'tableCell', content: [
      paragraph('Before | after'),
      { type: 'nestedExpand', attrs: { title: 'See *checks* & <logs>', localId: 'table | "checks"' }, content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Gate' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Review', marks: [{ type: 'strong' }] }] },
        { type: 'rule', attrs: { localId: 'disclosure divider' } },
        { type: 'panel', attrs: { panelType: 'tip' }, content: [
          paragraph('Read the checklist'), { type: 'rule', attrs: { localId: 'panel divider' } },
        ] },
      ] },
      { type: 'panel', attrs: { panelType: 'custom', localId: 'table-panel', panelColor: '#deebff', panelIconText: '👋' },
        content: [paragraph('Confirm | then deploy')] },
      { type: 'rule' },
      { type: 'blockquote', attrs: { localId: 'table | quote' }, content: [paragraph('Quoted | text'),
        { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('Checklist')] }] },
      ] },
      paragraph('End'),
    ] }] },
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /<details data-jira-expand="nested" data-jira-expand-id="table%20%7C%20%22checks%22">/);
  assert.deepEqual(jiraCloudDescription(markdown, doc), doc);
  assert.match(markdown, /data-jira-panel="custom" data-jira-panel-id="table-panel"/);
  assert.throws(() => jiraCloudDescription(markdown.replace('</div>', ''), doc), /formatting/);
  const expected = structuredClone(doc);
  const expectedCell = expected.content[0].content[1].content[0];
  expectedCell.content[1].content[1].content[0].text = 'Reviewed';
  expectedCell.content[2].content[0].content[0].text = 'Confirmed | then deploy';
  expectedCell.content[4].content[0].content[0].text = 'Edited | text';
  const edited = markdown.replace('Review', 'Reviewed').replace('Confirm ', 'Confirmed ').replace('Quoted ', 'Edited ');
  assert.deepEqual(jiraCloudDescription(edited, doc), expected);
  assert.throws(() => jiraCloudDescription(markdown.replace('</blockquote>', ''), doc), /formatting/);
  assert.match(markdown, /data-jira-quote-id="table%20%7C%20quote"/);
  assert.throws(() => jiraCloudDescription(markdown.replace('table%20%7C%20quote', 'other'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('</details>', ''), doc), /formatting/);
});

require('node:test').test('Jira Cloud writes existing inline media back without exposing or inventing metadata', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const image = { type: 'mediaInline', attrs: { id: 'existing-inline-image', collection: '', type: 'image', alt: 'Diagram' },
    marks: [{ type: 'annotation', attrs: { id: 'existing-note', annotationType: 'inlineComment' } }] };
  const file = { type: 'mediaInline', attrs: { id: 'existing-inline-file', collection: 'existing-collection', occurrenceKey: 'key' } };
  const paragraph = (...content) => ({ type: 'paragraph', content });
  const text = value => ({ type: 'text', text: value });
  const doc = { type: 'doc', version: 1, content: [
    paragraph(text('Before '), image, text(' after.')),
    { type: 'table', content: [{ type: 'tableRow', content: [
      { type: 'tableHeader', content: [paragraph(text('Open '), file)] },
    ] }] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /`\[Jira inline media 1\]`/);
  assert.match(markdown, /`\[Jira inline media 2\]`/);
  assert.doesNotMatch(markdown, /existing-inline|existing-note|existing-collection/);
  const edited = markdown.replace('Before', 'Reviewed');
  const written = jiraCloudDescription(edited, doc);
  assert.deepEqual(written.content[0].content, [text('Reviewed '), image, text(' after.')]);
  assert.deepEqual(written.content[1], doc.content[1]);
  assertEquivalentDescription(edited, jiraTextToMarkdown(written, adfPlainText));
  assert.throws(() => jiraCloudDescription(edited.replace('`[Jira inline media 1]`', ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(edited.replace('media 2', 'media 1'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(edited, null), /formatting/);
  const copied = jiraCloudDescription(edited, null, { mediaReferencesAsText: true });
  assert.equal(copied.content[0].content[1].type, 'text');
});

require('node:test').test('editing a Jira Cloud disclosure preserves its media blocks', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const media = { type: 'mediaSingle', attrs: { layout: 'center' }, content: [
    { type: 'media', attrs: { id: 'existing-media-id', type: 'file', collection: 'jira' } },
  ] };
  const mediaGroup = { type: 'mediaGroup', content: [
    { type: 'media', attrs: { id: 'existing-group-item', type: 'file', collection: 'jira' } },
  ] };
  const doc = { type: 'doc', version: 1, content: [{ type: 'expand', attrs: { title: 'Checks' }, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Before' }] }, media,
    { type: 'paragraph', content: [{ type: 'text', text: 'After' }] }, mediaGroup,
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /\[Jira media 1\]/);
  assert.deepEqual(jiraCloudDescription(markdown, doc), doc);
  const updated = jiraCloudDescription(markdown.replace('Before', 'Reviewed'), doc);
  assert.equal(updated.content[0].content[0].content[0].text, 'Reviewed');
  assert.deepEqual(updated.content[0].content[1], media);
  assert.deepEqual(updated.content[0].content[3], mediaGroup);
  assert.throws(() => jiraCloudDescription(markdown.replace('[Jira media 1]', '[Jira media 2]'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace(/`\[Jira media 1\]`/, ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown, null), /formatting/);
});

require('node:test').test('Jira Cloud write-back keeps top-level media separate from disclosure media', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const file = id => ({ type: 'media', attrs: { id, type: 'file', collection: 'jira' } });
  const image = { type: 'mediaSingle', attrs: { layout: 'wide' }, content: [file('header')] };
  const group = { type: 'mediaGroup', content: [file('report'), file('appendix')] };
  const disclosure = { type: 'expand', attrs: { title: 'Checks' }, content: [
    { type: 'mediaSingle', attrs: { layout: 'center' }, content: [file('disclosure')] },
  ] };
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const doc = { type: 'doc', version: 1, content: [image, paragraph('Before'), disclosure, group] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /^`\[Jira media 1\]`\n\nBefore/);
  assert.match(markdown, /<\/details>\n\n+`\[Jira media 2\]`/);
  const edited = markdown.replace('Before', 'Reviewed');
  const updated = jiraCloudDescription(edited, doc);
  assert.deepEqual(updated.content, [image, paragraph('Reviewed'), disclosure, group]);
  assertEquivalentDescription(edited, jiraTextToMarkdown(updated, adfPlainText));
  assert.throws(() => jiraCloudDescription(markdown.replace(/`\[Jira media 2\]`/, ''), doc), /formatting/);
  assert.throws(() => jiraCloudDescription('', doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown, null), /formatting/);
});

require('node:test').test('Jira Data Center color blocks retain nested panels and quotes during write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const panel = '{panel:title=Context}\nOriginal panel\n{panel}';
  const quote = '{quote}\nOriginal quote\n\n{code}\n{color:red}{quote}{panel}\n{code}\n{quote}';
  const color = content => '{color:teal}\n' + content + '\n{color}';
  for (const wiki of [
    color(panel + '\n\n' + quote),
    color('{panel:title=Context}\n' + quote + '\n{panel}'),
    '{panel:title=Context}\n' + color(quote) + '\n{panel}',
    '{quote}\nContext\n\n' + color(panel) + '\n{quote}',
  ]) {
    const imported = jiraWikiToMarkdown(wiki);
    assert.match(imported, /<!-- jira-color-block:teal(?::join-after)? -->/);
    assert.match(imported, /<!-- jira-panel:title%3DContext -->/);
    const edited = imported.replaceAll('Original', 'Revised');
    const written = jiraDataCenterDescription(edited, wiki, jiraWikiToMarkdown);
    assert.equal(written, wiki.replaceAll('Original', 'Revised'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  }
});

require('node:test').test('Jira Data Center write-back preserves single-line quotes inside a quote macro', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const wiki = '{quote}\nContext\n\nbq. Original *note*\n\n{noformat}\n{quote}\n{noformat}\n{quote}';
  const imported = jiraWikiToMarkdown(wiki);
  assert.match(imported, /^> > Original \*\*note\*\*$/m);
  const edited = imported.replace('Original', 'Revised');
  const written = jiraDataCenterDescription(edited, wiki, jiraWikiToMarkdown);
  assert.equal(written, wiki.replace('Original', 'Revised'));
  assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  assert.throws(() => jiraDataCenterDescription('> Context\n>\n> > > Three levels', null, jiraWikiToMarkdown), /formatting/);
  assert.throws(() => jiraDataCenterDescription('> Context\n>\n> > First\n> >\n> > Second', null, jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('editing a Jira Data Center quote preserves its code and noformat options', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const source = '{quote}\nSteps\n\n{code:js|title=Run|borderStyle=solid|borderWidth=2px|borderColor=#ccc}\nmain();\n{code}\n\n' +
    '{noformat:borderStyle=dashed|titleBGColor=#F7D6C1|bgColor=#FFFFCE}\nOutput\n{noformat}\n{quote}';
  const markdown = jiraWikiToMarkdown(source);
  assert.match(markdown, /js jira-macro:js%7Ctitle%3DRun%7CborderStyle%3Dsolid/);
  assert.equal(jiraDataCenterDescription(markdown.replace('Steps', 'Steps verified'), source, jiraWikiToMarkdown),
    source.replace('Steps', 'Steps verified'));
  assert.throws(() => jiraDataCenterDescription(markdown.replace('%3Dsolid', '%3Ddashed'), source, jiraWikiToMarkdown), /formatting/);
  assert.throws(() => jiraDataCenterDescription(markdown.replace('%23ccc', 'invalid'), source, jiraWikiToMarkdown), /formatting/);
  assert.throws(() => jiraDataCenterDescription('New text', source, jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira Data Center preserves panel options and nested literal blocks when editing the body', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = '{panel:title=Notes|borderStyle=solid}\nOriginal text\n\n' +
    '{code:js|title=Example}\nconst ready = true;\n{code}\n\n' +
    '{noformat:title=Output}\nReady\n{noformat}\n{panel}';
  const imported = jiraWikiToMarkdown(previous);
  const updated = imported.replace('Original text', '**Edited** text');
  const written = jiraDataCenterDescription(updated, previous, jiraWikiToMarkdown);
  assert.equal(written, previous.replace('Original text', '*Edited* text'));
  assertEquivalentDescription(updated, jiraWikiToMarkdown(written));
  assert.throws(() => jiraDataCenterDescription(updated.replace('Notes', 'Other'), previous, jiraWikiToMarkdown),
    /does not support this formatting/);
  assert.throws(() => jiraDataCenterDescription(updated.replace('<!-- /jira-panel -->', ''), previous, jiraWikiToMarkdown),
    /does not support this formatting/);
});

require('node:test').test('Jira Data Center preserves indented code macros and lists touching prose', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const before = 'Before\n # First step\n {code:java}\n  run();\n{code}\nDone';
  const edit = jiraWikiToMarkdown(before).replace('Before', 'After');
  const output = jiraDataCenterDescription(edit, before, jiraWikiToMarkdown);
  assert.equal(output, before.replace('Before', 'After'));
  assertEquivalentDescription(edit, jiraWikiToMarkdown(output));
});

require('node:test').test('Jira Data Center preserves spaced prose next to literal blocks', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const before = 'Before\n +Check the log+ \t\n{noformat}\n  log entry\n{noformat}\n Next step ';
  const edit = jiraWikiToMarkdown(before).replace('Before', 'After');
  const written = jiraDataCenterDescription(edit, before, jiraWikiToMarkdown);
  assert.equal(written, before.replace('Before', 'After'));
  assertEquivalentDescription(edit, jiraWikiToMarkdown(written));
});

require('node:test').test('Jira Data Center preserves indentation inside multiline panels', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const before = '{panel:bgColor=#e7f4fa}\n  Before\n \t{panel}\n\n!Preview image.png|thumbnail!';
  const edit = jiraWikiToMarkdown(before).replace('Before', 'After');
  const written = jiraDataCenterDescription(edit, before, jiraWikiToMarkdown);
  assert.equal(written, before.replace('Before', 'After'));
  assertEquivalentDescription(edit, jiraWikiToMarkdown(written));
});

require('node:test').test('Jira Data Center preserves compact panels and their surrounding spaces', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const previous of ['{panel}Before{panel}', '{panel:title=Notes|borderStyle=dashed}  Before *review* {panel}']) {
    const imported = jiraWikiToMarkdown(previous);
    assert.match(imported, /<!-- jira-panel-inline:/);
    const edited = imported.replace('Before', 'After');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Before', 'After'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    assert.throws(() => jiraDataCenterDescription(edited.replace('After', 'After\n\nOutside'), previous, jiraWikiToMarkdown), /formatting/);
  }
  assert.throws(() => jiraDataCenterDescription('<!-- jira-panel-inline::%0A: -->\n\nBody\n\n<!-- /jira-panel -->',
    null, jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira Data Center preserves compact literal blocks inside panels and quotes', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const literal of [
    '{code}  a * b {code}',
    '{code:Java}run();{code}',
    '{code:js|title=Run}a ` b{code}',
    '{noformat}  [keep]  {noformat}',
    '{noformat:title=Run}  [keep]  {noformat}',
    '{code:js|title=Run}console.log("{quote}");{code}',
    '{noformat:title=Run}{quote}{noformat}',
  ]) {
    for (const previous of [
      `Before\n\n${literal}`,
      `{panel:title=Plan}\n{quote}\nBefore\n\n${literal}\n{quote}\n{panel}`,
    ]) {
      const imported = jiraWikiToMarkdown(previous);
      const edited = imported.replace('Before', '**After**');
      const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
      assert.equal(written, previous.replace('Before', '*After*'));
      assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
      assert.throws(() => jiraDataCenterDescription(edited.replace('jira-compact:', 'jira-other:'), previous,
        jiraWikiToMarkdown), /formatting/);
    }
  }
  const quotedLog = '{quote}\nBefore\n\n{noformat:title=Run}\n{quote}\n{noformat}\n{quote}';
  const importedLog = jiraWikiToMarkdown(quotedLog);
  assert.equal(jiraDataCenterDescription(importedLog.replace('Before', 'After'), quotedLog,
    jiraWikiToMarkdown), quotedLog.replace('Before', 'After'));
  assert.throws(() => jiraDataCenterDescription('> Literal {quote} outside a code block', null,
    jiraWikiToMarkdown), /formatting/);
  for (const previous of [
    '{quote}Before {{literal {quote} marker}}{quote}',
    '{quote}\nBefore {{literal {quote} marker}}\n{quote}',
    '{panel:title=Plan}\n{quote}\nBefore {{literal {quote} marker}}\n{quote}\n{panel}',
  ]) {
    const imported = jiraWikiToMarkdown(previous);
    assert.match(imported, /literal \{quote\} marker/);
    const edited = imported.replace('Before', 'After');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Before', 'After'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  }
  const existing = '{code:js}before();{code}';
  const markdown = jiraWikiToMarkdown(existing);
  assert.equal(jiraDataCenterDescription(markdown.replace('before();', 'after();'), existing, jiraWikiToMarkdown),
    '{code:js}after();{code}');
  assert.throws(() => jiraDataCenterDescription(markdown.replace('before();', 'before();\nafter();'), existing,
    jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira Data Center preserves multiline color sections in a panel or quote', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const [prefix, suffix] of [['', ''], ['{panel:title=Plan}\n', '\n{panel}'], ['{quote}\n', '\n{quote}']]) {
    const previous = `${prefix}{color:teal}\nBefore *review*.\n\n* First item\n* Second item\n{color}${suffix}`;
    const markdown = jiraWikiToMarkdown(previous);
    assert.match(markdown, /jira-color-block:teal/);
    const edited = markdown.replace('Before', 'After');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Before', 'After'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    assert.throws(() => jiraDataCenterDescription(edited.replace('jira-color-block:teal', 'jira-color-block:red'),
      previous, jiraWikiToMarkdown), /formatting/);
  }
  const inline = 'Read {color:#abc}the *plan*{color} and {color:olive}check it{color}.';
  assert.equal(jiraDataCenterDescription(jiraWikiToMarkdown(inline).replace('Read', 'Use'), inline, jiraWikiToMarkdown),
    inline.replace('Read', 'Use'));
});

require('node:test').test('Jira Data Center preserves named anchors and same-description links', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = 'See [#build] and [review steps|#build].\n\n' +
    '{quote}\n{anchor:build}\n\nBefore *review*.\n{quote}';
  const markdown = jiraWikiToMarkdown(previous);
  assert.match(markdown, /\[#build\]\(#jira-anchor-build\)/);
  assert.match(markdown, /<span data-jira-anchor="build"><\/span>/);
  const edited = markdown.replace('Before', 'After');
  const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
  assert.equal(written, previous.replace('Before', 'After'));
  assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  assert.throws(() => jiraDataCenterDescription(edited.replace('data-jira-anchor="build"', 'data-jira-anchor="other"'),
    previous, jiraWikiToMarkdown), /formatting/);
  assert.throws(() => jiraDataCenterDescription('<span data-jira-anchor="bad name"></span>',
    null, jiraWikiToMarkdown), /formatting/);
  const unicode = '[#検証]\n\n{anchor:検証}Before.';
  assert.equal(jiraDataCenterDescription(jiraWikiToMarkdown(unicode).replace('Before', 'After'),
    unicode, jiraWikiToMarkdown), unicode.replace('Before', 'After'));
});

require('node:test').test('Jira Data Center restores the outer color after a nested inline color', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const line = '{color:teal}Outside {color:#b0d}*inner*{color} and outside{color}.';
  for (const previous of [line, `{quote}\n${line}\n{quote}`, `{panel:title=Plan}\n${line}\n{panel}`]) {
    const markdown = jiraWikiToMarkdown(previous);
    assert.match(markdown, /<span style="color:teal">Outside <span style="color:#b0d">\*\*inner\*\*<\/span> and outside<\/span>/);
    const edited = markdown.replace('Outside', 'Outer').replace('inner', 'nested');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Outside', 'Outer').replace('inner', 'nested'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  }
  const same = '{color:red}Outer {color:red}inner{color} outer{color}';
  assert.equal(jiraDataCenterDescription(jiraWikiToMarkdown(same), same, jiraWikiToMarkdown), same);
});

require('node:test').test('Jira Data Center preserves nested multiline colors and the surrounding text', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const nested = '{color:red}\nBefore.\n\n{color:teal}\nInner {color:#b0d}*note*{color}.\n\n' +
    '* First item\n* Second item\n{color}\n\nAfter.\n{color}';
  for (const previous of [nested, `{quote}\n${nested}\n{quote}`, `{panel:title=Plan}\n${nested}\n{panel}`]) {
    const markdown = jiraWikiToMarkdown(previous);
    assert.match(markdown, /jira-color-block:red/);
    assert.match(markdown, /jira-color-block:teal/);
    const edited = markdown.replace('Before', 'Start').replace('After', 'End').replace('note', 'message');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Before', 'Start').replace('After', 'End').replace('note', 'message'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    const changedMarker = edited.replace('jira-color-block:teal', 'jira-color-block:green');
    assert.throws(() => jiraDataCenterDescription(changedMarker, previous, jiraWikiToMarkdown), /formatting/);
  }
});

require('node:test').test('Jira Data Center keeps panel formatting when panels and quotes are combined', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const previous of [
    '{quote}\n{panel:title=Notes|borderStyle=dashed} Before *review* {panel}\n{quote}',
    '{quote}\n{panel:title=Notes|borderStyle=dashed}\nBefore *review*\n{panel}\n{quote}',
    '{panel:title=Notes|borderStyle=dashed}\n{quote}\nBefore *review*\n\nKeep these details.\n{quote}\n{panel}',
  ]) {
    const imported = jiraWikiToMarkdown(previous);
    assert.match(imported, /jira-panel(?:-inline)?:title%3DNotes%7CborderStyle%3Ddashed/);
    const edited = imported.replace('Before', 'After');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Before', 'After'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    assert.throws(() => jiraDataCenterDescription(edited.replace('dashed', 'solid'), previous, jiraWikiToMarkdown), /formatting/);
  }
});

require('node:test').test('Jira Data Center preserves single-line quote delimiters in description write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const previous of [
    '{quote}Before *review*{quote}',
    '{quote}  Before *review* \t{quote}',
    '{quote}\nBefore *review*\n{quote}',
    '{panel:title=Plan}\n{quote}Before *review*{quote}\n{panel}',
  ]) {
    const markdown = jiraWikiToMarkdown(previous).replace('Before', 'After');
    const written = jiraDataCenterDescription(markdown, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Before', 'After'));
    assertEquivalentDescription(markdown, jiraWikiToMarkdown(written));
    const withoutMarker = markdown.replace(/^> <!-- jira-quote:.*\n>\n/m, '');
    assert.throws(() => jiraDataCenterDescription(withoutMarker, previous, jiraWikiToMarkdown), /formatting/);
  }
  const previous = '{quote}\nBefore *review*\n{quote}';
  const expanded = jiraWikiToMarkdown(previous).replace('Before', 'After') + '\n>\n> Another paragraph';
  const written = jiraDataCenterDescription(expanded, previous, jiraWikiToMarkdown);
  assert.equal(written, '{quote}\nAfter *review*\n\nAnother paragraph\n{quote}');
  const canonical = jiraWikiToMarkdown(written);
  assertEquivalentDescription(expanded, canonical);
  assert.equal(jiraDataCenterDescription(canonical.replace('Another', 'Second'), written, jiraWikiToMarkdown),
    written.replace('Another', 'Second'));
});

require('node:test').test('Jira Cloud panels retain their type and editable Markdown blocks', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const previous = { type: 'doc', version: 1, content: [{ type: 'panel', attrs: { panelType: 'warning' },
    content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Read this' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Before editing', marks: [{ type: 'strong' }] }] },
      { type: 'rule', attrs: { localId: 'panel-divider' } }],
  }] };
  const imported = jiraTextToMarkdown(previous, adfPlainText);
  assert.match(imported, /<div data-jira-panel="warning">/);
  const updated = imported.replace('Before editing', 'After editing');
  const exported = jiraCloudDescription(updated, previous);
  assert.equal(exported.content[0].attrs.panelType, 'warning');
  assert.deepEqual(exported.content[0].content[2], previous.content[0].content[2]);
  assert.equal(exported.content[0].content[1].content[0].text, 'After editing');
  assert.deepEqual(exported.content[0].content[1].content[0].marks, [{ type: 'strong' }]);
  assertEquivalentDescription(updated, jiraTextToMarkdown(exported, adfPlainText));
  assert.throws(() => jiraCloudDescription(updated.replace('warning', 'custom'), previous), /does not support/);
  assert.throws(() => jiraCloudDescription(updated.replace('</div>', ''), previous), /does not support/);
});

require('node:test').test('Jira wiki issue anchors use the REST issue instance and retain the original notation', async () => {
  const { jiraWikiBaseUrl, jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const self = 'https://jira.example.test/company/jira/rest/api/2/issue/HELP-12';
  const baseUrl = jiraWikiBaseUrl({ self });
  assert.equal(baseUrl, 'https://jira.example.test/company/jira');
  for (const invalid of ['https://jira.example.test/browse/HELP-12', 'file:///rest/api/2/issue/HELP-12',
    'https://user:pass@jira.example.test/rest/api/2/issue/HELP-12']) {
    assert.equal(jiraWikiBaseUrl({ self: invalid }), undefined);
  }

  const wiki = '[HELP-14#plan] and [*Go*|PRJ_2-7#résumé] and [#local]';
  assert.equal(jiraWikiToMarkdown(wiki, { baseUrl }),
    '[HELP-14#plan](<https://jira.example.test/company/jira/browse/HELP-14#plan> "jira-issue-anchor-unlabeled") and ' +
    '[**Go**](<https://jira.example.test/company/jira/browse/PRJ_2-7#r%C3%A9sum%C3%A9> "jira-issue-anchor") and ' +
    '[#local](#jira-anchor-local)');
  assert.ok(jiraWikiToMarkdown(wiki).includes('[HELP-14#plan]'));
  assert.ok(jiraWikiToMarkdown('|| [Go|HELP-14#plan] || Note ||', { baseUrl })
    .includes('[Go](<https://jira.example.test/company/jira/browse/HELP-14#plan> "jira-issue-anchor") | Note'));
  assert.equal(jiraWikiToMarkdown('{{[HELP-14#plan]}}', { baseUrl }), '\x60[HELP-14#plan]\x60');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { parseJira } = await import('../models/lib/externalParsers.js');
  const [task] = parseJira({ issues: [{ self, key: 'HELP-12', fields: { description: wiki },
    syncComments: [{ id: '1', body: wiki }] }] }).tasks;
  assert.equal(task.description, jiraWikiToMarkdown(wiki, { baseUrl }));
  assert.equal(task.comments[0].text, task.description);
  const readWiki = value => jiraWikiToMarkdown(value, { baseUrl });
  const changed = task.description.replace(' and ', ' plus ');
  const written = jiraDataCenterDescription(changed, wiki, readWiki);
  assert.equal(written, wiki.replace(' and ', ' plus '));
  assertEquivalentDescription(changed, readWiki(written));
  assert.throws(() => assertEquivalentDescription(changed.replace('jira.example.test', 'elsewhere.test'), readWiki(written)),
    /formatting/);
});

require('node:test').test('Jira Data Center keeps adjacent delimiters on multiline quote edits', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const body of ['Before\nSecond line', '\nBefore\nSecond line', 'Before\nSecond line\n']) {
    const quote = '{quote}' + body + '{quote}';
    for (const previous of [quote, '{panel:title=Plan}\n' + quote + '\n{panel}']) {
      const markdown = jiraWikiToMarkdown(previous);
      assert.match(markdown, /jira-quote:multiline:/);
      const edited = markdown.replace('Before', 'After');
      const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
      assert.equal(written, previous.replace('Before', 'After'));
      assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
      assert.throws(() => jiraDataCenterDescription(edited.replace(/jira-quote:multiline:[^ ]+/, 'jira-quote:block'),
        previous, jiraWikiToMarkdown), /formatting/);
    }
  }
});

require('node:test').test('Jira resolution names and timestamps survive JSON transfers independently of status', async () => {
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const timestamp = '2028-02-29T13:14:15.123456+0530';
  const input = { issues: [{ key: 'TEST-1', fields: { summary: 'Case', status: { name: 'Closed' },
    resolution: { id: '1', name: 'Duplicate' }, resolutiondate: timestamp } }] };
  const imported = jiraIssueExtras(input.issues[0]);
  assert.equal(imported.custom_fields['Jira resolution'], 'Duplicate');
  assert.equal(imported.custom_fields['Jira resolution timestamp'], timestamp);
  const output = formatters.jira({ board: { title: 'Board' }, items: [{ cardId: '1', title: 'Case',
    listTitle: 'Closed', customFields: imported.custom_fields }] });
  assert.deepEqual(output.issues[0].fields.resolution, { name: 'Duplicate' });
  assert.equal(output.issues[0].fields.status.name, 'Closed');
  assert.equal(output.issues[0].fields.resolutiondate, timestamp);
  assert.deepEqual(jiraIssueExtras(output.issues[0]).custom_fields, imported.custom_fields);
  input.issues[0].fields.resolutiondate = '2028-02-30T13:14:15Z';
  assert.equal(jiraIssueExtras(input.issues[0]).custom_fields['Jira resolution timestamp'], undefined);
});

require('node:test').test('Jira Data Center keeps adjacent prose outside paragraph quotes during write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const quote = 'Before.\nbq. Inner text.\nAfter.';
  for (const previous of [quote, `{quote}\n${quote}\n{quote}`, `{panel:title=Plan}\n${quote}\n{panel}`,
    'bq. Inner text.\nbq. Second quote.\nAfter.']) {
    const markdown = jiraWikiToMarkdown(previous);
    assert.match(markdown, /data-jira-quote-paragraph=/);
    assert.match(markdown, /Inner text\.\n(?:>\s*\n|\n)(?:> )?(?:After\.|> <div data-jira-quote-paragraph=)/);
    const edited = markdown.replace('Inner text.', 'Changed text.');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Inner text.', 'Changed text.'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    const changedMarker = edited.replace(/(data-jira-quote-paragraph="[01]:)[01]/, (_marker, prefix) => prefix + '2');
    assert.throws(() => jiraDataCenterDescription(changedMarker, previous, jiraWikiToMarkdown), /formatting/);
  }
});

require('node:test').test('Jira imports only selected source identity references and keeps WeKan usernames separate', async () => {
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const { redactImportedPersonFields } = await import('../models/lib/importExportSecurity.js');
  const issue = { fields: {
    assignee: { accountId: 'original-account', displayName: 'Local label' },
    reporter: { name: 'original-reporter', emailAddress: 'unneeded@example.test' },
    customfield_90001: 'transferred-identity',
  } };
  const names = { customfield_90001: 'Jira assignee' };
  const selected = { names, includePeopleReferences: true };
  assert.deepEqual(jiraIssueExtras(issue, selected).custom_fields, {
    'Jira assignee': 'original-account', 'Jira reporter': 'original-reporter',
  });
  assert.deepEqual(jiraIssueExtras(issue, { ...selected, markdown: true }).custom_fields, {
    'Jira assignee': 'transferred-identity',
  });
  assert.deepEqual(jiraIssueExtras(issue, { names }).custom_fields, {});
  const card = { customFields: [{ _id: 'people', value: 'original-account' }, { _id: 'other', value: 1 }],
    syncLastSource: { jiraAssignee: 'original-account', jiraAssigneeMapping: 'people', title: 'Card' } };
  redactImportedPersonFields(card, new Set(['people']));
  assert.deepEqual(card, { customFields: [{ _id: 'other', value: 1 }], syncLastSource: { title: 'Card' } });
});

require('node:test').test('Jira Data Center preserves adjacent quote macros in write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const quotes = [
    '{quote}\nFirst\n{quote}',
    '{quote}\nOriginal body\n\nSecond paragraph\n{quote}',
    '{quote} Compact {quote}',
    '{quote}Two lines\nwith one adjacent delimiter\n{quote}',
  ];
  for (const wiki of [
    quotes.join('\n'),
    quotes.join('\n\n'),
    '{panel:title=Context}\n' + quotes.join('\n') + '\n{panel}',
  ]) {
    const edited = jiraWikiToMarkdown(wiki).replace('Original', 'Revised');
    const written = jiraDataCenterDescription(edited, wiki, jiraWikiToMarkdown);
    assert.equal(written, wiki.replace('Original', 'Revised'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  }
});

require('node:test').test('Jira Data Center preserves prose adjacent to quote macros', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const quote of [
    '{quote} Original {quote}',
    '{quote}\nOriginal\n{quote}',
    '{quote}\nOriginal\n\nSecond paragraph\n{quote}',
    '{quote}Original\nSecond line\n{quote}',
  ]) {
    for (const [before, after] of [['\n', '\n'], ['\n', '\n\n'], ['\n\n', '\n']]) {
      const wiki = 'Before' + before + quote + after + 'After';
      const edited = jiraWikiToMarkdown(wiki).replace('Original', 'Revised');
      const written = jiraDataCenterDescription(edited, wiki, jiraWikiToMarkdown);
      assert.equal(written, wiki.replace('Original', 'Revised'));
      assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    }
  }
});

require('node:test').test('Jira Data Center preserves quote spacing beside other block macros', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const quote of ['{quote} Original {quote}', '{quote}\nOriginal\n\nSecond paragraph\n{quote}']) {
    for (const macro of ['{panel:title=Plan}\nText\n{panel}', '{color:red}\nText\n{color}', '{code:js}\nText\n{code}', '{quote} Other {quote}']) {
      for (const separator of ['', ' ', '\t  ', '\n', '\n\n']) {
        const wiki = [macro, quote, macro].join(separator);
        const edited = jiraWikiToMarkdown(wiki).replace('Original', 'Revised');
        assert.equal(jiraDataCenterDescription(edited, wiki, jiraWikiToMarkdown), wiki.replace('Original', 'Revised'));
      }
    }
  }
});

require('node:test').test('Jira Data Center preserves prose spacing around panels inside multiline quotes', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const before of ['\n', '\n\n']) for (const after of ['\n', '\n\n']) {
    for (const panel of ['{panel:title=Plan}\nOriginal text\n{panel}', '{panel} Original text {panel}']) {
      const wrapped = 'Before' + before + panel + after + 'After';
      for (const previous of [wrapped, '{quote}\n' + wrapped + '\n{quote}']) {
        const edited = jiraWikiToMarkdown(previous).replace('Original text', 'Changed text');
        const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
        assert.equal(written, previous.replace('Original text', 'Changed text'));
        assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
      }
    }
  }
});

require('node:test').test('Jira Data Center preserves prose spacing around multiline color blocks', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const before of ['\n', '\n\n']) for (const after of ['\n', '\n\n']) {
    const body = 'Before' + before + '{color:teal}\nOriginal text\n{color}' + after + 'After';
    for (const previous of [body, '{quote}\n' + body + '\n{quote}',
      '{panel:title=Plan}\n' + body + '\n{panel}', '{color:red}\n' + body + '\n{color}']) {
      const editable = jiraWikiToMarkdown(previous);
      const edited = editable.replace('Original text', 'Changed text');
      const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
      assert.equal(written, previous.replace('Original text', 'Changed text'));
      assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
      assert.throws(() => jiraDataCenterDescription(edited.replace('jira-color-block:teal', 'jira-color-block:green'),
        previous, jiraWikiToMarkdown), /formatting/);
    }
  }
});

require('node:test').test('Jira Data Center preserves prose spacing around literal macros', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const literals = [
    '{code:js}Original{code}', '{noformat}Original{noformat}',
    '{code}\nOriginal\n{code}', '{noformat}\nOriginal\n{noformat}',
    '{code:js|title=Sample}\nOriginal\n{code}',
  ];
  for (const literal of literals) {
    for (const before of ['\n', '\n\n']) for (const after of ['\n', '\n\n']) {
      const body = 'Before' + before + literal + after + 'After';
      for (const previous of [body, '{quote}\n' + body + '\n{quote}', '{panel}\n' + body + '\n{panel}']) {
        const edited = jiraWikiToMarkdown(previous).replace('Original', 'Changed');
        const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
        assert.equal(written, previous.replace('Original', 'Changed'));
        assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
      }
    }
  }
  const adjacent = 'Before\n{noformat}Original{noformat}\nAfter';
  assert.throws(() => jiraDataCenterDescription(jiraWikiToMarkdown(adjacent).replace(' jira-adjacency:join:join-after', ''),
    adjacent, jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira Data Center preserves line breaks between adjacent block macros', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const macros = [
    '{panel:title=Plan}\nOriginal\n{panel}',
    '{color:teal}\nOriginal\n{color}',
    '{code:js}\nOriginal\n{code}',
    '{noformat}\nOriginal\n{noformat}',
  ];
  for (const first of macros) for (const second of macros) {
    for (const separator of ['\n', '\n\n']) {
      const blocks = first + separator + second;
      for (const previous of [blocks, '{quote}\n' + blocks + '\n{quote}']) {
        const edited = jiraWikiToMarkdown(previous).replaceAll('Original', 'Changed');
        const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
        assert.equal(written, previous.replaceAll('Original', 'Changed'));
        assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
      }
    }
  }
});

require('node:test').test('Jira Cloud round-trips standalone URL Smart Links', async () => {
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraTextToMarkdown } = require('../models/lib/jiraWikiMarkup');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const card = { type: 'blockCard', attrs: {
    url: 'https://example.test/ångström_(work)?a=1&copy;=2',
    localId: 'link "α"',
  } };
  const doc = { type: 'doc', version: 1, content: [paragraph('Before'), card, paragraph('After')] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.deepEqual(jiraCloudDescription(markdown, null), doc);
  assert.deepEqual(jiraCloudDescription(markdown.replace('Before', 'Reviewed'), doc).content,
    [paragraph('Reviewed'), card, paragraph('After')]);
  const withoutId = { ...card, attrs: { url: card.attrs.url } };
  const withoutIdDoc = { ...doc, content: [withoutId] };
  assert.deepEqual(jiraCloudDescription(jiraTextToMarkdown(withoutIdDoc, adfPlainText), null), withoutIdDoc);
  const ordinary = '[Project](https://example.test/project "Project details")';
  assert.equal(jiraCloudDescription(ordinary, null).content[0].type, 'paragraph');
  for (const attrs of [{ url: 'https://example.test', data: {} }, { url: 'javascript:alert(1)' }]) {
    const unsupported = { ...doc, content: [{ type: 'blockCard', attrs }] };
    assert.throws(() => jiraCloudDescription('Edited', unsupported), /formatting/);
  }
});

require('node:test').test('Jira Data Center preserves spacing around a wiki table in a multiline quote', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const before of ['\n', '\n\n']) for (const after of ['\n', '\n\n']) {
    const original = 'Before' + before + '||Original||\n|Row|' + after + 'After';
    for (const previous of [original, '{quote}\n' + original + '\n{quote}']) {
      const edited = jiraWikiToMarkdown(previous).replace('Original', 'Changed');
      const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
      assert.equal(written, previous.replace('Original', 'Changed'));
      assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    }
  }
});

require('node:test').test('Jira Data Center edits headerless tables without creating a wiki header', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const table = '|Original|Second|\n|Row|Value|';
  for (const previous of [table, 'Before\n' + table + '\nAfter', '{quote}\nBefore\n' + table + '\nAfter\n{quote}']) {
    const markdown = jiraWikiToMarkdown(previous);
    const edited = markdown.replace('Original', 'Changed');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Original', 'Changed'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    assert.throws(() => jiraDataCenterDescription(edited.replace('|  |  |', '| Fake |  |'), previous, jiraWikiToMarkdown), /formatting/);
  }
});

require('node:test').test('Jira Data Center preserves header rows within wiki table bodies', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const firstRow of ['|First|Value|', '||First||Value||']) {
    const table = firstRow + '\n||Original section||Result||\n|Row|Pass|';
    for (const previous of [table, '{quote}\nBefore\n' + table + '\nAfter\n{quote}']) {
      const editable = jiraWikiToMarkdown(previous);
      assert.match(editable, /:headers=[01]10 -->/);
      const edited = editable.replace('Original section', 'Changed section');
      const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
      assert.equal(written, previous.replace('Original section', 'Changed section'));
      assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
      assert.throws(() => jiraDataCenterDescription(edited.replace(/^.*\| Row \| Pass \|.*$/m, ''), previous, jiraWikiToMarkdown),
        /formatting/);
    }
  }
});

require('node:test').test('Jira Data Center edits wiki tables with unequal row widths', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const firstRow of ['|First|Value|', '||First||Value||']) {
    const previous = '{quote}\nBefore\n' + firstRow + '\n||Original section||\n|Row|Pass|Extra|\nAfter\n{quote}';
    const markdown = jiraWikiToMarkdown(previous);
    assert.match(markdown, /:widths=2,1,3 -->/);
    const edited = markdown.replace('Original section', 'Changed section');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Original section', 'Changed section'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
    const paddedCellEdited = edited.replace('| Changed section |  |  |', '| Changed section | Added |  |');
    assert.notEqual(paddedCellEdited, edited);
    assert.throws(() => jiraDataCenterDescription(paddedCellEdited, previous, jiraWikiToMarkdown), /formatting/);
  }
});

require('node:test').test('Jira Data Center preserves literal pipes in wiki table code spans', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  for (const code of ['echo a | cat', 'a\\|b', 'a || b']) {
    const table = '||Code||Note||\n|{{' + code + '}}|Original|';
    const previous = '{quote}\nBefore\n' + table + '\nAfter\n{quote}';
    const editable = jiraWikiToMarkdown(previous);
    assert.ok(editable.includes('`' + code.replaceAll('|', '\\|') + '`'));
    const edited = editable.replace('Original', 'Changed');
    const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
    assert.equal(written, previous.replace('Original', 'Changed'));
    assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  }
});

require('node:test').test('Jira Data Center keeps wiki dashes distinct from rules and literal text', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = 'Before -- after --- end\n\n---\n\n----\n\nUnicode — and {{---}}';
  const markdown = jiraWikiToMarkdown(previous);
  assert.match(markdown, /Before <span data-jira-dash="en">–<\/span> after <span data-jira-dash="em">—<\/span> end/);
  assert.match(markdown, /\n\n<span data-jira-dash="em">—<\/span>\n\n---\n\nUnicode — and `---`/);
  const edited = markdown.replace('Before', 'Start');
  const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
  assert.equal(written, previous.replace('Before', 'Start'));
  assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
});

require('node:test').test('Jira Data Center preserves compact headings and adjoining prose in write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = 'Intro\nh2.Compact *heading*\nNext paragraph\n\nh3.  Another heading';
  const markdown = jiraWikiToMarkdown(previous);
  assert.match(markdown, /^Intro\n<!-- jira-wiki-heading::1:1 -->\n## Compact \*\*heading\*\*\nNext paragraph/m);
  const edited = markdown.replace('Compact', 'Updated');
  const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
  assert.equal(written, previous.replace('Compact', 'Updated'));
  assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  assert.throws(() => jiraDataCenterDescription(edited.replace('## Updated', 'Updated'), previous, jiraWikiToMarkdown), /formatting/);

  const quoted = '{quote}\n' + previous + '\n{quote}';
  const quotedEdit = jiraWikiToMarkdown(quoted).replace('Compact', 'Updated');
  assert.equal(jiraDataCenterDescription(quotedEdit, quoted, jiraWikiToMarkdown), quoted.replace('Compact', 'Updated'));
});

require('node:test').test('Jira Data Center keeps horizontal rules adjacent to prose in write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = 'Before\n----\nAfter\n\n----\nTail';
  const markdown = jiraWikiToMarkdown(previous);
  assert.match(markdown, /^Before\n<!-- jira-wiki-rule:1:1 -->\n---\nAfter/);
  const edited = markdown.replace('Before', 'Start');
  const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
  assert.equal(written, previous.replace('Before', 'Start'));
  assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  assert.throws(() => jiraDataCenterDescription(edited.replace('\n---\n', '\nText\n'), previous, jiraWikiToMarkdown), /formatting/);

  const quoted = '{quote}\n' + previous + '\n{quote}';
  const quotedEdit = jiraWikiToMarkdown(quoted).replace('Before', 'Start');
  assert.equal(jiraDataCenterDescription(quotedEdit, quoted, jiraWikiToMarkdown), quoted.replace('Before', 'Start'));
});

require('node:test').test('Jira Data Center keeps escaped braces as text during write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = String.raw`Use \{quote\} and \{code\} as examples, then {{\{literal\} example}}.`;
  const markdown = jiraWikiToMarkdown(previous);
  const open = '<span data-jira-escaped-brace="open">{</span>';
  const close = '<span data-jira-escaped-brace="close">}</span>';
  assert.equal(markdown, 'Use ' + open + 'quote' + close + ' and ' + open + 'code' + close +
    ' as examples, then `\\{literal\\} example`.');
  const edited = markdown.replace('Use', 'Review');
  const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
  assert.equal(written, previous.replace('Use', 'Review'));
  assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  assert.throws(() => jiraDataCenterDescription('Edited text', '{unknown}value{unknown}', jiraWikiToMarkdown), /formatting/);
});

require('node:test').test('Jira Data Center keeps escaped formatting punctuation during write-back', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const previous = String.raw`See \*stars\*, *a \+ b*, and \!chart.png\!.`;
  const markdown = jiraWikiToMarkdown(previous);
  assert.match(markdown, /<span data-jira-escaped-punctuation="\*">&#42;<\/span>stars/);
  assert.match(markdown, /\*\*a <span data-jira-escaped-punctuation="\+">&#43;<\/span> b\*\*/);
  assert.doesNotMatch(markdown, /!\[/);
  const edited = markdown.replace('See', 'Review');
  const written = jiraDataCenterDescription(edited, previous, jiraWikiToMarkdown);
  assert.equal(written, previous.replace('See', 'Review'));
  assertEquivalentDescription(edited, jiraWikiToMarkdown(written));
  assert.throws(() => jiraDataCenterDescription(edited.replace('">&#42;<', '">&#43;<'), previous, jiraWikiToMarkdown), /formatting/);
});


require('node:test').test('Jira checkbox and radio choices import as typed dropdowns', async () => {
  const { jiraIssueExtras, planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
  const base = 'com.atlassian.jira.plugin.system.customfieldtypes:';
  const data = {
    names: { customfield_10: 'Channel', customfield_11: 'Targets', customfield_12: 'Regions' },
    schema: {
      customfield_10: { type: 'option', custom: base + 'radiobuttons' },
      customfield_11: { type: 'array', items: 'option', custom: base + 'multicheckboxes' },
      customfield_12: { type: 'array', items: 'option', custom: base + 'multicheckboxes' },
    },
    issues: [{ key: 'PROJ-9', fields: { summary: 'Test choices', customfield_10: { id: '1', value: 'Beta' },
      customfield_11: [{ id: '2', value: 'Desktop' }, { id: '3', value: 'Mobile' }], customfield_12: null } }],
  };
  const task = jiraIssueExtras(data.issues[0], data);
  assert.deepEqual(task.custom_fields, { Channel: 'Beta', Targets: ['Desktop', 'Mobile'], Regions: [] });
  assert.deepEqual(task.custom_field_types, {
    Channel: 'jiraRadio', Targets: 'jiraCheckboxes', Regions: 'jiraCheckboxes',
  });
  const { fields } = planJiraCustomFields([task], data);
  assert.deepEqual(fields.map(field => [field.name, field.type, field.settings.dropdownItems.map(item => item.name)]), [
    ['Channel', 'dropdown', ['Beta']],
    ['Targets', 'dropdownMultiSelect', ['Desktop', 'Mobile']],
    ['Regions', 'dropdownMultiSelect', []],
  ]);
});

require('node:test').test('Jira custom labels import separately from issue labels', async () => {
  const { jiraIssueExtras, planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const labelSchema = { type: 'array', items: 'string',
    custom: 'com.atlassian.jira.plugin.system.customfieldtypes:labels' };
  const task = jiraIssueExtras({ key: 'PROJ-9', fields: { summary: 'Test labels', labels: ['ordinary'],
    customfield_10: ['desktop', 'mobile'], customfield_11: null, customfield_12: [{ value: 'desktop' }] } }, {
    names: { customfield_10: 'Targets', customfield_11: 'Regions', customfield_12: 'Malformed' },
    schema: { customfield_10: labelSchema, customfield_11: labelSchema, customfield_12: labelSchema },
  });
  assert.deepEqual(task.tags, []);
  assert.deepEqual(task.custom_fields, { Targets: ['desktop', 'mobile'], Regions: [] });
  assert.deepEqual(task.custom_field_types, { Targets: 'jiraLabels', Regions: 'jiraLabels' });
  const doc = formatters.jira({ board: { title: 'Board' }, items: [{
    cardId: 'card', title: 'Test labels', labels: ['ordinary'],
    customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
  }] });
  const reimported = jiraIssueExtras(doc.issues[0], doc);
  assert.deepEqual(doc.issues[0].fields.labels, ['ordinary']);
  assert.deepEqual(reimported.custom_fields, task.custom_fields);
  const { fields } = planJiraCustomFields([reimported], doc);
  assert.deepEqual(fields.map(field => [field.name, field.type, field.settings.jiraLabels]), [
    ['Targets', 'dropdownMultiSelect', true], ['Regions', 'dropdownMultiSelect', true],
  ]);
  assert.deepEqual(importedCustomFieldValues(reimported, fields), [
    { name: 'Targets', value: ['1', '2'] }, { name: 'Regions', value: [] },
  ]);
});

require('node:test').test('Jira URL fields retain their type through Jira JSON', async () => {
  const { jiraIssueExtras, planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const schema = { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:url' };
  const url = 'https://docs.example.test/reference?a=1';
  const task = jiraIssueExtras({ key: 'PROJ-9', fields: { summary: 'Test URLs', customfield_10: url,
    customfield_11: 'file:///local', customfield_12: 'https://user:pass@docs.example.test/reference' } }, {
    names: { customfield_10: 'Reference', customfield_11: 'Local path', customfield_12: 'Private link' },
    schema: { customfield_10: schema, customfield_11: schema, customfield_12: schema },
  });
  assert.deepEqual(task.custom_fields, { Reference: url });
  const doc = formatters.jira({ board: { title: 'Board' }, items: [{
    cardId: 'card', title: 'Test URLs', customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
  }] });
  const reimported = jiraIssueExtras(doc.issues[0], doc);
  assert.deepEqual(reimported.custom_fields, { Reference: url });
  assert.deepEqual(planJiraCustomFields([reimported], doc).fields, [
    { name: 'Reference', type: 'text', settings: { jiraUrl: true } },
  ]);
});

require('node:test').test('Jira cascading selections keep their branch in portable JSON and WeKan dropdowns', async () => {
  const { jiraIssueExtras, planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
  const { jiraCascadeSelection } = await import('../models/lib/jiraCascadingSelect.js');
  const { importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const metadata = { names: { customfield_10: 'Platform' }, schema: {
    customfield_10: { type: 'option-with-child', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:cascadingselect' },
  } };
  const branch = { value: 'Web', child: { value: 'Shared' } };
  const selections = [branch, { value: 'Desktop', child: { value: 'Shared' } },
    { value: 'Web › Shared' }, { value: 'Web' }, null];
  const tasks = selections.map((selection, index) => jiraIssueExtras({
    key: 'PROJ-' + (index + 1), fields: { summary: 'Test choices', customfield_10: selection },
  }, metadata));
  const { fields } = planJiraCustomFields(tasks, metadata);
  assert.deepEqual(fields, [{ name: 'Platform', type: 'dropdown', settings: { jiraCascade: true, dropdownItems: [
    { _id: '1', name: 'Web › Shared' }, { _id: '2', name: 'Desktop › Shared' },
    { _id: '3', name: 'Web \\› Shared' }, { _id: '4', name: 'Web' },
  ] } }]);
  assert.deepEqual(tasks.map(task => importedCustomFieldValues(task, fields)[0].value), ['1', '2', '3', '4', '']);
  assert.deepEqual(tasks.map(task => jiraCascadeSelection(task.custom_fields.Platform)), selections);
  const doc = formatters.jira({ board: { title: 'Board' }, items: selections.map((selection, index) => ({
    cardId: 'card-' + index, title: 'Card', customFields: { Platform: selection }, customFieldTypes: { Platform: 'jiraCascade' },
  })) });
  assert.deepEqual(doc.schema[Object.keys(doc.names)[0]], metadata.schema.customfield_10);
  assert.deepEqual(doc.issues.map(issue => jiraIssueExtras(issue, doc).custom_fields), tasks.map(task => task.custom_fields));
  const malformed = jiraIssueExtras({ key: 'PROJ-9', fields: { customfield_10: { value: 'Web', child: {} } } }, metadata);
  assert.equal(malformed.custom_fields.Platform, undefined);
});

require('node:test').test('Jira multiline custom fields keep their type and Markdown through JSON', async () => {
  const { jiraIssueExtras, planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const schema = { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' };
  const names = { customfield_10: 'Notes' };
  const metadata = { names, schema: { customfield_10: schema } };
  const inputs = [
    '*Ready*\n\nSecond paragraph',
    { type: 'doc', version: 1, content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Ready', marks: [{ type: 'strong' }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Second paragraph' }] },
    ] },
    null,
  ];
  const tasks = inputs.map(value => jiraIssueExtras({ key: 'PROJ-9', fields: { customfield_10: value } }, metadata));
  const { fields } = planJiraCustomFields(tasks, metadata);
  assert.deepEqual(fields, [{ name: 'Notes', type: 'text', settings: { jiraRichText: true } }]);
  assert.deepEqual(tasks.map(task => importedCustomFieldValues(task, fields)[0].value), [
    '**Ready**\n\nSecond paragraph', '**Ready**\n\nSecond paragraph', '',
  ]);
  const doc = formatters.jira({ board: { title: 'Board' }, items: tasks.map((task, index) => ({
    cardId: 'card-' + index, title: 'Card', customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
  })) });
  assert.deepEqual(doc.schema[Object.keys(doc.names)[0]], schema);
  assert.deepEqual(doc.issues.map(issue => jiraIssueExtras(issue, doc).custom_fields), tasks.map(task => task.custom_fields));
  const malformed = jiraIssueExtras({ key: 'PROJ-10', fields: { customfield_10: { value: 'Not ADF' } } }, metadata);
  assert.equal(malformed.custom_fields.Notes, undefined);
});

require('node:test').test('editing Jira Cloud prose preserves a top-level embedded link and its layout', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const embed = { type: 'embedCard', attrs: {
    url: 'https://example.test/guide', layout: 'wide', width: 75, originalWidth: 850, originalHeight: 450, localId: 'guide',
  } };
  const doc = { version: 1, type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Read this first.' }] }, embed,
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /jira-embedded-link:root:1/);
  const updated = jiraCloudDescription(markdown.replace('Read', 'Review'), doc);
  assert.deepEqual(updated.content[1], embed);
  assert.equal(updated.content[0].content[0].text, 'Review this first.');
  const legacy = 'Review this first.\n\n`[Jira embedded link 1]`';
  const restored = jiraCloudDescription(legacy, doc);
  assert.deepEqual(restored.content[1], embed);
  assert.doesNotThrow(() => assertEquivalentDescription(legacy, jiraTextToMarkdown(restored, adfPlainText)));
  assert.throws(() => assertEquivalentDescription(legacy.replace('link 1', 'link 2'),
    jiraTextToMarkdown(restored, adfPlainText)), /formatting/);
  const portable = jiraCloudDescription(markdown, null, { mediaReferencesAsText: true });
  assert.deepEqual(portable.content[1].content[0].marks, [{ type: 'link', attrs: { href: embed.attrs.url } }]);
  assert.throws(() => jiraCloudDescription(markdown.replace('jira-embedded-link:root:1', 'jira-embedded-link:root:2'), doc), /does not support/);
  assert.throws(() => jiraCloudDescription(markdown, null), /does not support/);
  assert.throws(() => jiraCloudDescription(markdown.replaceAll('/guide', '/different'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription('Review this first.', doc), /does not support/);
});

require('node:test').test('editing a Jira Cloud table preserves a cell embedded link and nearby media', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const embed = { type: 'embedCard', attrs: { url: 'https://example.test/guide', layout: 'center', localId: 'guide' } };
  const media = { type: 'mediaSingle', attrs: { layout: 'center' }, content: [
    { type: 'media', attrs: { id: 'existing-id', type: 'file', collection: 'existing' } },
  ] };
  const doc = { version: 1, type: 'doc', content: [{ type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableCell', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Read this first.' }] }, embed, media,
    ] }] },
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /jira-embedded-link:table:1/);
  assert.match(markdown, /\[Jira table media 2\]/);
  const updated = jiraCloudDescription(markdown.replace('Read', 'Review'), doc);
  const blocks = updated.content[0].content[0].content[0].content;
  assert.equal(blocks[0].content[0].text, 'Review this first.');
  assert.deepEqual(blocks.slice(1), [embed, media]);
  const legacy = markdown.replace(/\[[^\]]+\]\([^\n]+jira-embedded-link:table:1[^\n]*?\)/, '`[Jira table embedded link 1]`');
  assert.doesNotThrow(() => assertEquivalentDescription(legacy, jiraTextToMarkdown(jiraCloudDescription(legacy, doc), adfPlainText)));
  assert.throws(() => jiraCloudDescription(markdown.replace('jira-embedded-link:table:1', 'jira-embedded-link:table:2'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace(/\[[^\]]+\]\([^\n]+jira-embedded-link:table:1[^\n]*?\)/, ''), doc), /formatting/);
});

require('node:test').test('the Jira Cloud live check verifies expandable and table link cards with a single issue read', async () => {
  const { default: liveCheck } = await import('../releases/live-tests/jira-cloud-description.mjs');
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net',
    WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test',
    WEKAN_LIVE_JIRA_DESCRIPTION_ISSUE: 'test-5',
  };
  const doc = { type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [
      { type: 'text', text: 'Managed link', marks: [{ type: 'link',
        attrs: { href: 'https://example.test/guide', id: 'existing-id', collection: 'existing-collection' } }] },
      { type: 'text', text: ' and ' },
      { type: 'mediaInline', attrs: { id: 'file', collection: '' } },
    ] },
    { type: 'embedCard', attrs: { url: 'https://example.test/preview', layout: 'center' } },
    { type: 'expand', attrs: { title: 'Details', localId: 'original-expand' }, content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'See the guide.' }] },
      { type: 'embedCard', attrs: { url: 'https://example.test/embedded-guide', layout: 'center' } },
      { type: 'blockCard', attrs: { url: 'https://example.test/guide', localId: 'original-link' } },
    ] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [
      { type: 'blockCard', attrs: { url: 'https://example.test/table', localId: 'table-link' } },
    ] }] }] },
  ] };
  let reads = 0;
  const read = async (target, headers) => {
    reads += 1;
    assert.equal(target, 'https://fixture.atlassian.net/rest/api/3/issue/TEST-5?fields=description');
    assert.match(headers.Authorization, /^Basic /);
    return { key: 'TEST-5', fields: { description: doc } };
  };
  const log = () => {};
  assert.equal(await liveCheck({ env: {}, log, read }), 'skipped');
  assert.equal(reads, 0);
  assert.equal(await liveCheck({ env, log, read }), 'passed');
  assert.equal(reads, 1);
  const aligned = { ...env, WEKAN_LIVE_JIRA_ALIGNMENT_ISSUE: 'test-5' };
  await assert.rejects(liveCheck({ env: aligned, log, read }), /centered and end-aligned text/);
  const table = doc.content.pop();
  await assert.rejects(liveCheck({ env, log, read }), /block link card inside a table cell/);
  doc.content.push(table);
  doc.content[2].content.pop();
  await assert.rejects(liveCheck({ env, log, read }), /block link card inside an expandable section/);
});

require('node:test').test('editing Jira Cloud table prose preserves an adjacent block link card', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const card = { type: 'blockCard', attrs: { url: 'https://example.test/guide?build=4&mode=preview', localId: 'original link' } };
  const doc = { type: 'doc', version: 1, content: [{ type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableHeader', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Before' }] }, card,
    ] }] },
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /data-jira-cell-block="card">\[/);
  const edit = markdown.replace('Before', 'After');
  const result = jiraCloudDescription(edit, doc);
  const expected = structuredClone(doc);
  expected.content[0].content[0].content[0].content[0].content[0].text = 'After';
  assert.deepEqual(result, expected);
  assertEquivalentDescription(edit, jiraTextToMarkdown(result, adfPlainText));
  assert.throws(() => jiraCloudDescription(edit.replace('jira-block-card:original%20link', 'jira-block-card'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(edit.replace('](', '](https://other.example/'), doc), /formatting/);
});

require('node:test').test('the Data Center live check verifies linked table images and preserves wiki markup', async () => {
  const { default: liveCheck } = await import('../releases/live-tests/jira-data-center-description.mjs');
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://jira.example.test/jira/',
    WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_DC_DESCRIPTION_ISSUE: 'test-5',
  };
  const wiki = '||Image||Notes||\n|[!Kuva ää.png|thumbnail, border=2, bordercolor=navy, title=Build preview!|https://example.test/guide]|Before|';
  let html = '<table><tr><td><a href="https://example.test/guide"><img src="/attachment/1" /></a></td><td>Before</td></tr></table>';
  const read = async (target, headers) => {
    assert.equal(target, 'https://jira.example.test/jira/rest/api/2/issue/TEST-5?fields=description&expand=renderedFields');
    assert.equal(headers.Authorization, 'Bearer fixture');
    return { key: 'TEST-5', fields: { description: wiki }, renderedFields: { description: html } };
  };
  const log = () => {};
  assert.equal(await liveCheck({ env, read, log }), 'passed');
  const quoteEnv = { ...env, WEKAN_LIVE_JIRA_DC_NESTED_QUOTE_ISSUE: 'test-7' };
  const wikiQuote = '{quote}\nOuter before\n{quote}\nInner first\n\nInner second\n{quote}\nOuter after\n{quote}';
  let renderedQuote = '<blockquote><p>Outer before</p><blockquote><p>Inner first</p><p>Inner second</p></blockquote><p>Outer after</p></blockquote>';
  const readQuotes = async (target, headers) => {
    if (target.includes('/TEST-5?')) return read(target, headers);
    assert.equal(target, 'https://jira.example.test/jira/rest/api/2/issue/TEST-7?fields=description&expand=renderedFields');
    assert.equal(headers.Authorization, 'Bearer fixture');
    return { key: 'TEST-7', fields: { description: wikiQuote }, renderedFields: { description: renderedQuote } };
  };
  assert.equal(await liveCheck({ env: quoteEnv, read: readQuotes, log }), 'passed');
  renderedQuote = '<blockquote><p>Outer before</p><p>Inner first</p><p>Inner second</p><p>Outer after</p></blockquote>';
  await assert.rejects(liveCheck({ env: quoteEnv, read: readQuotes, log }), /inside a nested quotation/);
  const attachments = {
    key: 'TEST-6',
    self: 'https://jira.example.test/jira/rest/api/2/issue/TEST-6',
    fields: {
      attachment: [
        { filename: 'Kuva ää.png', content: 'https://jira.example.test/jira/download/1' },
        { filename: 'Kuva ää.png', content: 'https://jira.example.test/jira/download/2' },
        { filename: 'Report.txt', content: 'https://jira.example.test/jira/secure/attachment/3/Report.txt' },
        { filename: 'Preview.png', content: 'https://jira.example.test/jira/secure/attachment/4/Preview.png' },
      ],
      comment: { comments: [
        { body: '!Kuva ää.png! [^Report.txt] [exact|https://jira.example.test/jira/download/2]' },
        { body: '||File||Status||\n|[Report|/jira/secure/attachment/3/Report.txt]|Ready|' },
        { body: '||File||Status||\n|[!Preview.png|thumbnail!|/jira/secure/attachment/3/Report.txt]|Ready|' },
      ] },
    },
  };
  const readBoth = (target, headers) => {
    if (target === 'https://jira.example.test/jira/rest/api/2/issue/TEST-6?fields=attachment,comment') {
      assert.equal(headers.Authorization, 'Bearer fixture');
      return attachments;
    }
    return read(target, headers);
  };
  const checkBoth = () => liveCheck({ env: { ...env, WEKAN_LIVE_JIRA_DC_ATTACHMENT_ISSUE: 'test-6' }, read: readBoth, log });
  assert.equal(await checkBoth(), 'passed');
  attachments.fields.comment.comments.pop();
  await assert.rejects(checkBoth(), /clickable thumbnail/);
  attachments.fields.comment.comments.pop();
  await assert.rejects(checkBoth(), /site-relative attachment link/);
  attachments.fields.comment.comments[0].body = '!Kuva ää.png! [^Report.txt]';
  await assert.rejects(checkBoth(), /exact URL/);
  html = '<table><tr><td><img src="/attachment/1" /></td></tr></table>';
  await assert.rejects(liveCheck({ env, read, log }), /image linked from inside a table cell/);
});

require('node:test').test('Jira comment attachment links stay ambiguous after a partial download', async () => {
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const { jiraWikiAttachmentNameKey, jiraWikiToMarkdown, linkImportedJiraAttachments } = await import('../models/lib/jiraWikiMarkup.js');
  const { readFileSync } = require('node:fs');
  const { runInNewContext } = require('node:vm');
  const source = readFileSync(require.resolve('../models/jiraCreator.js'), 'utf8');
  const start = source.indexOf('  async createAttachments(');
  const end = source.indexOf('\n  // Jira\'s worklog', start);
  const duplicates = [
    { filename: 'Kuva ää.png', content: 'https://jira.example.test/1' },
    { filename: 'Kuva ää.png'.normalize('NFD'), content: 'https://jira.example.test/2' },
    { filename: 'Report.txt', content: 'https://jira.example.test/3' },
  ];
  const extras = rows => jiraIssueExtras({ key: 'TEST-1', fields: { attachment: rows } }).attachments;
  assert.equal(extras([duplicates[0], { filename: duplicates[0].filename }])[0].ambiguousName, true);

  const saved = [];
  const createAttachments = runInNewContext('({' + source.slice(start, end) + '}).createAttachments', {
    Meteor: { isServer: true }, jiraWikiAttachmentNameKey, attachmentAuth: new WeakMap(),
    require(name) {
      if (name === '/models/attachments') return { default: {
        async writeAsync(buffer, options) {
          saved.push(options.fileName);
          return { _id: buffer };
        },
      } };
      return { async downloadImportAttachment(_source, file) {
        return file.url.endsWith('/2') ? { lost: 'Unavailable' } : { buffer: file.url.slice(-1) };
      } };
    },
  });
  const receiver = { attachmentLosses: [], _user: () => 'user' };
  const names = await createAttachments.call(receiver, extras(duplicates), { boardId: 'board', cardId: 'card', key: 'TEST-1' });
  assert.deepEqual(saved, ['Kuva ää.png', 'Report.txt']);
  assert.equal(receiver.attachmentLosses.length, 1);
  assert.deepEqual(Object.keys(names), ['https://jira.example.test/1', 'https://jira.example.test/3', 'Report.txt']);
  const comment = jiraWikiToMarkdown('!Kuva ää.png! and [^Report.txt]');
  const urls = Object.fromEntries(Object.entries(names).map(([name, id]) => [name, '/files/' + id]));
  assert.equal(linkImportedJiraAttachments(comment, urls),
    jiraWikiToMarkdown('!Kuva ää.png!') + ' and [Report.txt](/files/3)');
  assert.equal(linkImportedJiraAttachments('![Image](https://jira.example.test/1) [File](https://jira.example.test/3) ' +
    '[Unavailable](https://jira.example.test/2) [Other](https://jira.example.test/10)', urls),
  '![Image](/files/1) [File](/files/3) [Unavailable](https://jira.example.test/2) [Other](https://jira.example.test/10)');
  assert.equal(linkImportedJiraAttachments('`[File](https://jira.example.test/3)`', urls),
    '`[File](https://jira.example.test/3)`');
  const bare = jiraWikiToMarkdown('[https://jira.example.test/3] [https://jira.example.test/30]');
  assert.equal(linkImportedJiraAttachments(bare, urls),
    '[https://jira.example.test/3](/files/3) <https://jira.example.test/30>');
  const escaped = '\\<https://jira.example.test/3> `<https://jira.example.test/3>`';
  assert.equal(linkImportedJiraAttachments(escaped, urls), escaped);
});

require('node:test').test('Jira exact attachment links retain Markdown structure with punctuation in source URLs', async () => {
  const { jiraWikiToMarkdown, linkImportedJiraAttachments } = await import('../models/lib/jiraWikiMarkup.js');
  const url = 'https://jira.example.test/secure/attachment/report(1).png?value=&copy;';
  const files = { [url]: '/files/report' };
  const titled = jiraWikiToMarkdown('[See report|' + url + ']');
  assert.equal(linkImportedJiraAttachments(titled, files), '[See report](</files/report>)');
  const linkedImage = jiraWikiToMarkdown('[!diagram.png!|' + url + ']');
  assert.equal(linkImportedJiraAttachments(linkedImage, files), '[![diagram.png](diagram.png)](/files/report)');
  const unrelated = '[Other](<https://jira.example.test/secure/attachment/report(1).png?value=other>)';
  assert.equal(linkImportedJiraAttachments(unrelated, files), unrelated);
  const partial = '[Unmatched](https://jira.example.test/secure/attachment/report(2).png)';
  assert.equal(linkImportedJiraAttachments(partial, { 'https://jira.example.test/secure/attachment/report': '/files/report' }), partial);
});

require('node:test').test('Jira imports resolve site-relative attachment references on the issue origin', async () => {
  const { jiraWikiToMarkdown, linkImportedJiraAttachments } = await import('../models/lib/jiraWikiMarkup.js');
  const baseUrl = 'https://jira.example.test/jira';
  const image = '/jira/secure/attachment/12/diagram.png';
  const file = '/jira/secure/attachment/13/report.txt';
  const origin = new URL(baseUrl).origin;
  const files = { [origin + image]: '/files/12', [origin + file]: '/files/13' };
  const source = `!${image}! [Report|${file}] [Other|/jira/secure/attachment/99/report.txt]`;
  const markdown = jiraWikiToMarkdown(source, { baseUrl });
  assert.equal(linkImportedJiraAttachments(markdown, files, { baseUrl }),
    '![diagram.png](/files/12) [Report](/files/13) [Other](https://jira.example.test/jira/secure/attachment/99/report.txt)');
  const withoutOrigin = jiraWikiToMarkdown(source);
  assert.equal(linkImportedJiraAttachments(withoutOrigin, files), withoutOrigin);
  assert.equal(linkImportedJiraAttachments(withoutOrigin, files, { baseUrl: 'https://other.example.test/jira' }), withoutOrigin);
  const external = `[External](//jira.example.test${image}) \`[${file}](${file})\``;
  assert.equal(linkImportedJiraAttachments(external, files, { baseUrl }), external);
});

require('node:test').test('Jira imports site-relative attachment links without splitting wiki table cells', async () => {
  const { jiraWikiToMarkdown, linkImportedJiraAttachments } = await import('../models/lib/jiraWikiMarkup.js');
  const baseUrl = 'https://jira.example.test/jira';
  const file = '/jira/secure/attachment/13/report.txt';
  const url = new URL(file, baseUrl).href;
  const source = `||Attachment||Status||\n|[Report|${file}]|Ready|`;
  const markdown = jiraWikiToMarkdown(source, { baseUrl });
  assert.match(markdown, /\| \[Report\]\([^)]*\) \| Ready \|/);
  assert.ok(markdown.includes(`[Report](${url})`));
  assert.ok(linkImportedJiraAttachments(markdown, { [url]: '/files/13' }, { baseUrl })
    .includes('| [Report](/files/13) | Ready |'));
});

require('node:test').test('Jira imports a clickable table thumbnail with a relative attachment target', async () => {
  const { jiraWikiToMarkdown, linkImportedJiraAttachments } = await import('../models/lib/jiraWikiMarkup.js');
  const baseUrl = 'https://jira.example.test/jira';
  const file = '/jira/secure/attachment/13/report.txt';
  const url = new URL(file, baseUrl).href;
  const source = `||Attachment||Status||\n|[!preview.png|thumbnail!|${file}]|Ready|`;
  const markdown = jiraWikiToMarkdown(source, { baseUrl });
  const result = linkImportedJiraAttachments(markdown, { [url]: '/files/13', 'preview.png': '/files/12' }, { baseUrl });
  assert.ok(result.includes('| [![preview.png](/files/12 "jira-image-options:thumbnail")](/files/13) | Ready |'));
  const otherHost = source.replace(file, '//jira.example.test' + file);
  assert.ok(!linkImportedJiraAttachments(jiraWikiToMarkdown(otherHost, { baseUrl }), { [url]: '/files/13' }, { baseUrl })
    .includes('](/files/13)'));
});

require('node:test').test('Jira imports table images with site-relative attachment query strings', async () => {
  const { jiraWikiToMarkdown, linkImportedJiraAttachments } = await import('../models/lib/jiraWikiMarkup.js');
  const baseUrl = 'https://jira.example.test/jira';
  const image = '/jira/secure/attachment/12/diagram.png?view=inline&copy=1';
  const url = new URL(image, baseUrl).href;
  const source = `||Attachment||Status||\n|!${image}|border=2!|Ready|`;
  const markdown = jiraWikiToMarkdown(source, { baseUrl });
  assert.ok(linkImportedJiraAttachments(markdown, { [url]: '/files/12' }, { baseUrl })
    .includes('| ![diagram.png](/files/12 "jira-image-options:border%3D2") | Ready |'));
  assert.equal(linkImportedJiraAttachments(markdown, { [new URL(image, 'https://other.example.test').href]: '/files/13' }, { baseUrl }), markdown);
});

require('node:test').test('Jira Cloud aligned text survives sanitized Markdown edits and table conversion', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const text = value => [{ type: 'text', text: value }];
  const marks = align => [{ type: 'alignment', attrs: { align } }];
  const doc = { type: 'doc', version: 1, content: [
    { type: 'heading', attrs: { level: 2, localId: 'title' }, marks: marks('center'), content: text('Heading') },
    { type: 'paragraph', marks: marks('end'), content: text('Original') },
    { type: 'table', content: [
      { type: 'tableRow', content: [
        { type: 'tableHeader', content: [{ type: 'paragraph', marks: marks('center'), content: text('Cell') }] },
      ] },
    ] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /data-jira-text-block-id="title" data-jira-text-align="center"/);
  assert.match(markdown, /data-jira-cell-block="p" data-jira-text-align="center"/);
  const sanitized = sanitizeInput(markdown.replace('Original', 'Edited'), {
    allowJiraCloudNodes: true, allowJiraTextColor: true,
  });
  const expected = structuredClone(doc);
  expected.content[1].content = text('Edited');
  assert.deepEqual(jiraCloudDescription(sanitized, doc), expected);
  assert.throws(() => jiraCloudDescription(markdown.replace('data-jira-text-align="end"', 'data-jira-text-align="center"'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('data-jira-text-align="end"', 'data-jira-text-align="justify"'), doc), /formatting/);

  const { default: liveCheck } = await import('../releases/live-tests/jira-cloud-description.mjs');
  const log = [];
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net',
    WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test',
    WEKAN_LIVE_JIRA_ALIGNMENT_ISSUE: 'test-8',
  };
  assert.equal(await liveCheck({ env, log: message => log.push(message), read: async target => {
    assert.equal(new URL(target).pathname, '/rest/api/3/issue/TEST-8');
    return { key: 'TEST-8', fields: { description: doc } };
  } }), 'passed');
  assert.match(log[0], /preserves aligned headings, paragraphs and table text/);
});

require('node:test').test('Jira Cloud preserves indentation in headings, paragraphs and table text', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const block = (type, level, text) => ({
    type, ...(type === 'heading' ? { attrs: { level: 2, localId: 'original' } } : {}),
    marks: [{ type: 'indentation', attrs: { level } }], content: [{ type: 'text', text }],
  });
  const doc = { type: 'doc', version: 1, content: [
    block('heading', 2, 'Heading'), block('paragraph', 1, 'Plain'),
    { type: 'table', content: [
      { type: 'tableRow', content: [{ type: 'tableHeader', content: [block('paragraph', 6, 'Heading cell')] }] },
    ] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /data-jira-text-block-id="original" data-jira-text-indent="2"/);
  assert.match(markdown, /data-jira-cell-block="p" data-jira-text-indent="6"/);
  const input = sanitizeInput(markdown.replace('Plain', 'Edited'), { allowJiraCloudNodes: true, allowJiraTextColor: true });
  const edited = structuredClone(doc);
  edited.content[1].content[0].text = 'Edited';
  assert.deepEqual(jiraCloudDescription(input, doc), edited);
  assert.throws(() => jiraCloudDescription(markdown.replace('data-jira-text-indent="2"', 'data-jira-text-indent="3"'), doc), /formatting/);
  assert.throws(() => jiraCloudDescription(markdown.replace('data-jira-text-indent="2"', 'data-jira-text-indent="7"'), null), /formatting/);

  const { default: liveCheck } = await import('../releases/live-tests/jira-cloud-description.mjs');
  const log = [];
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net',
    WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test',
    WEKAN_LIVE_JIRA_INDENTATION_ISSUE: 'test-9',
  };
  const read = async target => {
    assert.equal(new URL(target).pathname, '/rest/api/3/issue/TEST-9');
    return { key: 'TEST-9', fields: { description: doc } };
  };
  assert.equal(await liveCheck({ env, read, log: message => log.push(message) }), 'passed');
  assert.match(log[0], /preserves indented headings, paragraphs and table text/);
  doc.content.pop();
  await assert.rejects(liveCheck({ env, read }), /including an indented heading, paragraph and text in a table cell/);
});

require('node:test').test('editing Jira Cloud list prose preserves a leading empty paragraph with layout', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const blank = { type: 'paragraph', content: [], marks: [{ type: 'alignment', attrs: { align: 'center' } }] };
  const doc = { type: 'doc', version: 1, content: [{ type: 'bulletList', content: [
    { type: 'listItem', content: [blank, { type: 'paragraph', content: [{ type: 'text', text: 'Before' }] }] },
  ] }] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /data-jira-text-align="center"/);
  const updated = jiraCloudDescription(markdown.replace('Before', 'After'), doc);
  assert.deepEqual(updated.content[0].content[0].content, [
    blank, { type: 'paragraph', content: [{ type: 'text', text: 'After' }] },
  ]);
});

require('node:test').test('editing Jira Cloud prose preserves a list item that starts with a nested list', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/jiraAdfPlainText.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const item = content => ({ type: 'listItem', content });
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const list = { type: 'bulletList', content: [item([
    { type: 'orderedList', attrs: { order: 4 }, content: [item([paragraph('Before')])] },
  ])] };
  const table = { type: 'table', content: [{ type: 'tableRow', content: [
    { type: 'tableCell', content: [list] },
  ] }] };
  for (const block of [list, table]) {
    const doc = { type: 'doc', version: 1, content: [block] };
    const markdown = jiraTextToMarkdown(doc, adfPlainText);
    assert.deepEqual(jiraCloudDescription(markdown.replace('Before', 'After'), doc),
      JSON.parse(JSON.stringify(doc).replace('Before', 'After')));
  }
});

require('node:test').test('Jira Data Center edits preserve spacing in wiki lists with thumbnails', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const before = 'Before\n\n #  !Préview image.png|thumbnail! \n\t# Next\t\n #*  Nested';
  const edit = jiraWikiToMarkdown(before).replace('Before', 'After');
  const written = jiraDataCenterDescription(edit, before, jiraWikiToMarkdown);
  assert.equal(written, before.replace('Before', 'After'));
  assertEquivalentDescription(edit, jiraWikiToMarkdown(written));
});

require('node:test').test('Jira Data Center edits keep headings adjacent to non-breaking spaces', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const before = 'Before\n\n!Preview image.png|thumbnail!\n\n\u00a0\nh3. Steps\n # First';
  const edit = jiraWikiToMarkdown(before).replace('Before', 'Updated');
  const written = jiraDataCenterDescription(edit, before, jiraWikiToMarkdown);
  assert.equal(written, before.replace('Before', 'Updated'));
  assertEquivalentDescription(edit, jiraWikiToMarkdown(written));
});

require('node:test').test('Jira Data Center edits preserve spaces around standalone thumbnails', async () => {
  const { jiraWikiToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraDataCenterDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const before = 'Before\n\n !Préview image.png|thumbnail! \t\n\nAfter';
  const edit = jiraWikiToMarkdown(before).replace('Before', 'Updated');
  const written = jiraDataCenterDescription(edit, before, jiraWikiToMarkdown);
  assert.equal(written, before.replace('Before', 'Updated'));
  assertEquivalentDescription(edit, jiraWikiToMarkdown(written));
});

require('node:test').test('editing Jira Cloud prose preserves unchanged code line endings', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, sameJiraRichText } = require('../models/lib/jiraDescriptionWriteBack');
  const { isDeepStrictEqual } = require('node:util');
  const code = text => ({ type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text }] });
  const doc = { type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Before' }] },
    code('first();\r\nsecond();'), code('editMe();\r\nleaveMe();'),
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText).replace('Before', 'After').replace('editMe', 'changed');
  const written = jiraCloudDescription(markdown, doc);
  assert.deepEqual(written.content.slice(1), [doc.content[1], code('changed();\nleaveMe();')]);
  const normalized = { ...written, content: [written.content[0], code('first();\nsecond();'), written.content[2]] };
  assert.ok(sameJiraRichText(normalized, written, true, isDeepStrictEqual));
  normalized.content[1] = code('first();\nother();');
  assert.equal(sameJiraRichText(normalized, written, true, isDeepStrictEqual), false);
});

require('node:test').test('editing Jira Cloud panel prose preserves code blocks and link cards in descriptions and table cells', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const code = { type: 'codeBlock', attrs: { language: 'js', localId: 'example' },
    content: [{ type: 'text', text: 'const label = "<value>|";\n  log(label);' }] };
  const card = { type: 'blockCard', attrs: { url: 'https://example.test/guide', localId: 'guide-card' } };
  const panel = { type: 'panel', attrs: { panelType: 'note' }, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Before' }] }, code, card,
  ] };
  const table = { type: 'table', content: [{ type: 'tableRow', content: [
    { type: 'tableHeader', content: [panel] },
  ] }] };
  for (const block of [panel, table]) {
    const doc = { type: 'doc', version: 1, content: [block] };
    const markdown = jiraTextToMarkdown(doc, adfPlainText).replace('Before', 'After');
    const written = jiraCloudDescription(markdown, doc);
    const writtenPanel = block === table ? written.content[0].content[0].content[0].content[0] : written.content[0];
    assert.deepEqual(writtenPanel.content, [
      { type: 'paragraph', content: [{ type: 'text', text: 'After' }] }, code, card,
    ]);
    assertEquivalentDescription(markdown, jiraTextToMarkdown(written, adfPlainText));
    assert.throws(() => jiraCloudDescription(markdown.replace('guide-card', 'different-card'), doc), /formatting/);
  }
});

require('node:test').test('the Jira Cloud live check verifies panel blocks and table disclosure dividers', async () => {
  const { default: liveCheck } = await import('../releases/live-tests/jira-cloud-description.mjs');
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net',
    WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test',
    WEKAN_LIVE_JIRA_PANEL_ISSUE: 'test-5',
  };
  const makePanel = () => ({ type: 'panel', attrs: { panelType: 'note' }, content: [
    { type: 'codeBlock', attrs: { language: 'js', wrap: true, hideLineNumbers: false }, content: [{ type: 'text', text: 'const x = 1;' }] },
    { type: 'rule' },
    { type: 'blockCard', attrs: { url: 'https://example.test/guide' } },
  ] });
  const panel = makePanel();
  panel.content[0].attrs.hideLineNumbers = true;
  const disclosure = { type: 'nestedExpand', attrs: { title: 'Details' }, content: [{ type: 'rule' }] };
  const doc = { type: 'doc', version: 1, content: [makePanel(), { type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableHeader', content: [panel, disclosure] }] },
  ] }] };
  let reads = 0;
  const read = async target => {
    reads++;
    assert.equal(target, 'https://fixture.atlassian.net/rest/api/3/issue/TEST-5?fields=description');
    return { key: 'TEST-5', fields: { description: doc } };
  };
  const log = () => {};
  assert.equal(await liveCheck({ env, read, log }), 'passed');
  assert.equal(reads, 1);
  assert.equal(panel.content[0].content[0].text, 'const x = 1;');
  panel.content[0].attrs.hideLineNumbers = false;
  await assert.rejects(liveCheck({ env, read, log }), /wrapped panel code block/);
  panel.content[0].attrs.hideLineNumbers = true;
  panel.content[0].attrs.wrap = false;
  await assert.rejects(liveCheck({ env, read, log }), /wrapped panel code block/);
  panel.content[0].attrs.wrap = true;
  panel.content.pop();
  await assert.rejects(liveCheck({ env, read, log }), /block link card in panels/);
});

require('node:test').test('editing a Jira Cloud expansion preserves its embedded link beside media', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const embed = { type: 'embedCard', attrs: {
    url: 'https://example.test/guide', layout: 'center', width: 75, localId: 'guide',
  } };
  const media = { type: 'mediaSingle', attrs: { layout: 'center' }, content: [
    { type: 'media', attrs: { id: 'existing-file', type: 'file', collection: 'jira' } },
  ] };
  const doc = { version: 1, type: 'doc', content: [
    { type: 'expand', attrs: { title: 'Details' }, content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Read this first.' }] }, media, embed,
    ] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText).replace('Read', 'Review');
  assert.match(markdown, /jira-embedded-link:expand:2/);
  const updated = jiraCloudDescription(markdown, doc);
  assert.deepEqual(updated.content[0].content.slice(1), [media, embed]);
  assert.equal(updated.content[0].content[0].content[0].text, 'Review this first.');
  assert.doesNotThrow(() => assertEquivalentDescription(markdown, jiraTextToMarkdown(updated, adfPlainText)));

  for (const invalid of [
    markdown.replace('expand:2', 'root:2'),
    markdown.replace('expand:2', 'expand:1'),
    markdown.replaceAll('/guide', '/different'),
    markdown.split('\n').filter(line => !line.includes('jira-embedded-link')).join('\n'),
  ]) {
    assert.throws(() => jiraCloudDescription(invalid, doc), /formatting|does not support/);
  }
  assert.throws(() => jiraCloudDescription(markdown, null), /does not support/);
});

require('node:test').test('editing Jira Cloud text preserves external media in its original container', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/jiraAdfPlainText.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const image = { type: 'mediaSingle', attrs: { layout: 'center' }, content: [{
    type: 'media', attrs: { type: 'external', url: 'https://assets.example.test/diagram.png',
      width: 640, height: 480, alt: 'Architecture diagram', localId: 'diagram' },
    marks: [{ type: 'border', attrs: { color: '#091e4224', size: 2 } }],
  }] };
  image.content.push({ type: 'caption', content: [
    { type: 'text', text: 'Architecture', marks: [{ type: 'strong' }] },
    { type: 'hardBreak' },
    { type: 'text', text: 'Deployment diagram' },
  ] });
  const group = { type: 'mediaGroup', content: [
    { type: 'media', attrs: { type: 'file', id: 'existing-file', collection: '' } },
    image.content[0],
  ] };
  const doc = { version: 1, type: 'doc', content: [
    paragraph('Review this'),
    image,
    group,
    { type: 'expand', attrs: { title: 'Details' }, content: [paragraph('Review details'), image, group] },
    { type: 'table', content: [{ type: 'tableRow', content: [{
      type: 'tableCell', content: [paragraph('Review table'), image, group],
    }] }] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.equal((markdown.match(/\[Jira media 1\]/g) || []).length, 2);
  assert.match(markdown, /\[Jira table media 1\]/);
  assert.match(markdown, /\[Jira table media 2\]/);
  assert.doesNotMatch(markdown, /Deployment diagram/);
  assert.match(markdown, /\[Jira media 2\]/);
  assert.doesNotMatch(markdown, /assets\.example\.test/);
  const updated = jiraCloudDescription(markdown.replaceAll('Review', 'Check'), doc);
  assert.deepEqual(updated, JSON.parse(JSON.stringify(doc).replaceAll('Review', 'Check')));
  const unsupportedCaption = structuredClone(doc);
  unsupportedCaption.content[1].content[1].content.push({ type: 'paragraph', content: [] });
  assert.throws(() => jiraCloudDescription(markdown, unsupportedCaption), /formatting/);
  const { default: liveCheck } = await import('../releases/live-tests/jira-cloud-description.mjs');
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net',
    WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test',
    WEKAN_LIVE_JIRA_DESCRIPTION_ISSUE: 'test-1',
    WEKAN_LIVE_JIRA_EXTERNAL_MEDIA_ISSUE: 'test-6',
  };
  const read = async target => {
    assert.equal(target, 'https://fixture.atlassian.net/rest/api/3/issue/TEST-6?fields=description');
    return { key: 'TEST-6', fields: { description: doc } };
  };
  const logs = [];
  const log = line => logs.push(line);
  assert.equal(await liveCheck({ env, read, log }), 'passed');
  assert.match(logs[0], /preserves external media/);
  assert.doesNotMatch(logs.join(' '), /assets\.example\.test/);
  const missingTableSample = { ...doc, content: doc.content.slice(0, -1) };
  await assert.rejects(liveCheck({ env, log, read: async () => ({
    key: 'TEST-6', fields: { description: missingTableSample },
  }) }), /expandable section and in a table cell/);
  const captionEnv = { ...env, WEKAN_LIVE_JIRA_CAPTION_ISSUE: 'test-7' };
  const captionRead = async target => {
    assert.equal(target, 'https://fixture.atlassian.net/rest/api/3/issue/TEST-7?fields=description');
    return { key: 'TEST-7', fields: { description: doc } };
  };
  assert.equal(await liveCheck({ env: captionEnv, log, read: captionRead }), 'passed');
  assert.match(logs.at(-1), /preserves captioned images/);
  await assert.rejects(liveCheck({ env: captionEnv, log, read: async () => ({
    key: 'TEST-7', fields: { description: missingTableSample },
  }) }), /captioned images at the top level/);
  assert.throws(() => jiraCloudDescription(markdown.replace('`[Jira media 1]`', ''), doc), /formatting|does not support/);
  const invalid = structuredClone(doc);
  invalid.content[2].content[1].attrs.url = 'invalid-url';
  assert.throws(() => jiraCloudDescription(markdown, invalid), /formatting|does not support/);
});

require('node:test').test('Jira wiki attachment names match across Unicode forms when unambiguous', async () => {
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const { jiraWikiToMarkdown, linkImportedJiraAttachments } = await import('../models/lib/jiraWikiMarkup.js');
  const name = '한글.png';
  const decomposed = name.normalize('NFD');
  const sourceUrl = 'https://jira.example.com/secure/attachment/123/image.png';
  const saved = '/files/unique-image';
  const row = { filename: decomposed, content: sourceUrl };
  const wiki = jiraWikiToMarkdown(`!${name}|thumbnail! [^${name}] [exact|${sourceUrl}]`);
  const linked = linkImportedJiraAttachments(wiki, { [decomposed]: saved });
  assert.match(linked, /\/files\/unique-image "jira-image-options:/);
  assert.ok(linked.includes(`[${name}](${saved})`));
  assert.equal(linkImportedJiraAttachments(wiki, { [decomposed]: saved, [name]: null }), wiki);

  const issue = { key: 'TEST-1', fields: { attachment: [row] } };
  assert.deepEqual(jiraIssueExtras(issue).attachments, [{ name: decomposed, url: sourceUrl }]);
  issue.fields.attachment.push({ filename: name });
  assert.deepEqual(jiraIssueExtras(issue).attachments, [{ name: decomposed, url: sourceUrl, ambiguousName: true }]);
  assert.equal(linkImportedJiraAttachments(wiki, {
    [decomposed]: saved, [name]: '/files/other', [sourceUrl]: saved,
  }), wiki.replace(sourceUrl, saved));
});

require('node:test').test('Jira explicit empty choices survive JSON and API export without clearing omitted fields', async () => {
  const { jiraIssueExtras, planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const { jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const choice = (plugin, multi = false) => ({
    custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin,
    ...(multi ? { type: 'array', items: 'option' } : { type: 'option' }),
  });
  const data = {
    names: { customfield_10: 'Channel', customfield_11: 'Radio', customfield_12: 'Regions',
      customfield_13: 'Hidden', customfield_14: 'Unknown' },
    schema: { customfield_10: choice('select'), customfield_11: choice('radiobuttons'),
      customfield_12: choice('multiselect', true), customfield_13: choice('select'), customfield_14: choice('other') },
  };
  const task = jiraIssueExtras({ key: 'PROJ-9', fields: { summary: 'Empty choices',
    customfield_10: null, customfield_11: null, customfield_12: null, customfield_14: null } }, data);
  assert.deepEqual(task.custom_fields, { Channel: '', Radio: '', Regions: [] });
  const doc = formatters.jira({ board: { title: 'Board' }, items: [{
    cardId: 'card', title: 'Empty choices', customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
  }] });
  const restored = jiraIssueExtras(doc.issues[0], doc);
  assert.deepEqual(restored.custom_fields, task.custom_fields);
  const { fields } = planJiraCustomFields([restored], doc);
  const values = importedCustomFieldValues(restored, fields);
  const definitions = new Map(fields.map(field => [field.name, field]));
  assert.deepEqual(jiraExportCustomFields({ customFields: values.map(({ name, value }) => ({ _id: name, value })) }, definitions), [
    { name: 'Channel', type: 'jiraSelect', value: null },
    { name: 'Radio', type: 'jiraRadio', value: null },
    { name: 'Regions', type: 'jiraMultiSelect', value: [] },
  ]);
});

require('node:test').test('Jira version pickers distinguish clears, omitted fields and malformed selections', async () => {
  const { jiraIssueExtras, JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS: schemas } = await import('../models/lib/jiraIssueExtras.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const task = jiraIssueExtras({ key: 'P-1', fields: { summary: 'Versions',
    customfield_10: null, customfield_11: [], customfield_12: [{ name: 'First' }, { id: '8' }],
    customfield_13: [{ name: 'First' }, { name: 'First' }], customfield_14: { value: 'First' },
  } }, {
    names: { customfield_10: 'Previous', customfield_11: 'Next', customfield_15: 'Omitted' },
    schema: { customfield_10: schemas.jiraVersion, customfield_11: schemas.jiraVersions,
      customfield_12: schemas.jiraVersions, customfield_13: schemas.jiraVersions,
      customfield_14: schemas.jiraVersion, customfield_15: schemas.jiraVersion },
  });
  assert.deepEqual(task.custom_fields, { Previous: '', Next: [] });
  assert.equal(task.unsupported.length, 3);
  const doc = formatters.jira({ board: { title: 'Versions' }, items: [{
    cardId: 'card', title: 'Card', customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
  }] });
  const restored = jiraIssueExtras(doc.issues[0], doc);
  assert.deepEqual(restored.custom_fields, task.custom_fields);
  assert.deepEqual(restored.custom_field_types, task.custom_field_types);
});

require('node:test').test('Jira Cloud keeps small paragraphs in panels, lists and disclosures', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const paragraph = { type: 'paragraph', marks: [{ type: 'fontSize', attrs: { fontSize: 'small' } }],
    content: [{ type: 'text', text: 'Original' }] };
  const blocks = [
    { type: 'panel', attrs: { panelType: 'info' }, content: [paragraph] },
    { type: 'expand', attrs: { title: 'Details' }, content: [paragraph] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [
      { type: 'nestedExpand', attrs: { title: 'Details' }, content: [paragraph] },
    ] }] }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph] }] },
  ];
  for (const block of blocks) {
    const doc = { type: 'doc', version: 1, content: [block] };
    const markdown = jiraTextToMarkdown(doc, adfPlainText);
    assert.match(markdown, /data-jira-text-size="small"/);
    const input = sanitizeInput(markdown.replace('Original', 'Edited'), { allowJiraCloudNodes: true, allowJiraTextColor: true });
    assert.deepEqual(jiraCloudDescription(input, doc), JSON.parse(JSON.stringify(doc).replace('Original', 'Edited')));
    assert.throws(() => jiraCloudDescription(input.replace('small', 'large'), doc), /formatting/);
    assert.throws(() => jiraCloudDescription(input.replace(' data-jira-text-size="small"', ''), doc), /formatting/);
  }
  const marker = '<span data-jira-text-size="small"></span>Text';
  for (const body of [marker, '# ' + marker, '> ' + marker]) {
    assert.throws(() => jiraCloudDescription(body, null), /formatting/);
  }
  const { default: liveCheck } = await import('../releases/live-tests/jira-cloud-description.mjs');
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net', WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test', WEKAN_LIVE_JIRA_SMALL_TEXT_ISSUE: 'test-19',
  };
  const doc = structuredClone({ type: 'doc', version: 1, content: blocks });
  const read = async url => {
    assert.equal(url, 'https://fixture.atlassian.net/rest/api/3/issue/TEST-19?fields=description');
    return { key: 'TEST-19', fields: { description: doc } };
  };
  const log = [];
  assert.equal(await liveCheck({ env, read, log: message => log.push(message) }), 'passed');
  assert.match(log[0], /small paragraphs/);
  assert.deepEqual(doc.content, blocks);
  for (const block of blocks) {
    doc.content = blocks.filter(other => other !== block);
    await assert.rejects(liveCheck({ env, read }), /small paragraphs/);
  }
  doc.content = structuredClone(blocks);
  doc.content[0].content[0].content[0].marks = [{ type: 'strong' }];
  await assert.rejects(liveCheck({ env, read }), /plain text/);
});

require('node:test').test('Jira Cloud task lists keep item identities and states through text edits', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const task = (localId, state, content) => ({ type: 'taskItem', attrs: { localId, state }, content });
  const doc = { type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Plan' }] },
    { type: 'taskList', attrs: { localId: 'tasks-1' }, content: [
      task('first', 'TODO', [{ type: 'text', text: 'Prepare' }]),
      task('second', 'DONE', [{ type: 'text', text: 'Review', marks: [{ type: 'strong' }] }]),
    ] },
    { type: 'taskList', attrs: { localId: 'tasks-2' }, content: [task('third', 'TODO', [])] },
  ] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /☐ Prepare/);
  assert.match(markdown, /☑ .*Review/);
  const input = sanitizeInput(markdown.replace('Prepare', 'Publish').replace('Plan', 'Next'), { allowJiraCloudNodes: true, allowJiraTextColor: true });
  const edited = jiraCloudDescription(input, doc);
  assert.deepEqual(edited, JSON.parse(JSON.stringify(doc).replace('Prepare', 'Publish').replace('Plan', 'Next')));
  assertEquivalentDescription(input, jiraTextToMarkdown(edited, adfPlainText));
  for (const change of [input.replace('☐', '☑'), input.replace('first', 'other'), input.replace('☑ ', '')]) {
    assert.throws(() => jiraCloudDescription(change, doc), /formatting/);
  }
  for (const invalid of [{ state: 'NEW' }, { localId: 'second' }, { extra: 'unknown' }]) {
    const bad = structuredClone(doc);
    Object.assign(bad.content[1].content[0].attrs, invalid);
    assert.throws(() => jiraCloudDescription(input, bad), /formatting/);
  }
  const duplicate = structuredClone(doc);
  duplicate.content[0].attrs = { localId: 'first' };
  const collision = jiraTextToMarkdown(duplicate, adfPlainText);
  assert.throws(() => jiraCloudDescription(collision, duplicate), /formatting/);
  assert.throws(() => jiraCloudDescription(collision, null), /formatting/);
  delete duplicate.content[0].attrs;
  duplicate.content[2].content[0].attrs.localId = 'first';
  assert.throws(() => jiraCloudDescription(jiraTextToMarkdown(duplicate, adfPlainText), duplicate), /formatting/);
  const nested = structuredClone(doc);
  nested.content[1].content.push(nested.content.pop());
  assert.throws(() => jiraCloudDescription(input, nested), /formatting/);
});

require('node:test').test('Jira Cloud keeps nested task lists under their original task and preserves block paragraphs', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const text = value => ({ type: 'text', text: value });
  const task = (localId, state) => ({ type: 'taskItem', attrs: { localId, state }, content: [text(localId)] });
  const list = (localId, ...content) => ({ type: 'taskList', attrs: { localId }, content });
  const block = { type: 'blockTaskItem', attrs: { localId: 'block', state: 'TODO' }, content: [
    { type: 'paragraph', attrs: { localId: 'p1' }, content: [text('Draft')] },
    { type: 'paragraph', marks: [{ type: 'fontSize', attrs: { fontSize: 'small' } }], content: [text('Details')] },
  ] };
  const doc = { type: 'doc', version: 1, content: [list('root', task('Parent', 'TODO'),
    list('branch', task('Child', 'DONE'), list('leaf', block)), list('another', task('Sibling', 'TODO')),
    task('Last', 'DONE'))] };
  const markdown = jiraTextToMarkdown(doc, adfPlainText);
  assert.match(markdown, /☑ Child/);
  assert.match(markdown, /☐ Draft/);
  const input = sanitizeInput(markdown.replace('Draft', 'Final').replace('Details', 'Notes').replace('☑ Child', '☑ Edited'),
    { allowJiraCloudNodes: true, allowJiraTextColor: true });
  const result = jiraCloudDescription(input, doc);
  const expected = structuredClone(doc);
  expected.content[0].content[1].content[0].content[0].text = 'Edited';
  const paragraphs = expected.content[0].content[1].content[1].content[0].content;
  paragraphs[0].content[0].text = 'Final';
  paragraphs[1].content[0].text = 'Notes';
  assert.deepEqual(result, expected);
  assertEquivalentDescription(input, jiraTextToMarkdown(result, adfPlainText));
  assert.throws(() => jiraCloudDescription(input.replace('☑ Edited', '☐ Edited'), doc), /formatting/);
  const moved = structuredClone(doc);
  moved.content[0].content.splice(2, 0, moved.content[0].content[1].content.pop());
  assert.throws(() => jiraCloudDescription(jiraTextToMarkdown(moved, adfPlainText), doc), /formatting/);
  const orphan = { ...doc, content: [list('orphan', list('child', task('item', 'TODO')))] };
  assert.throws(() => jiraCloudDescription(input, orphan), /formatting/);
  const empty = { ...doc, content: [list('empty', { ...block, content: [{ type: 'paragraph' }] },
    list('sub', { type: 'taskItem', attrs: { localId: 'blank', state: 'TODO' } }))] };
  assert.deepEqual(jiraCloudDescription(jiraTextToMarkdown(empty, adfPlainText), empty), empty);
  for (const content of [[], [{ type: 'extension', attrs: { extensionKey: 'external' } }],
    [{ type: 'paragraph', marks: [{ type: 'alignment', attrs: { align: 'center' } }] }]]) {
    const invalid = { ...doc, content: [list('unsupported', { ...block, content })] };
    assert.throws(() => jiraCloudDescription(input, invalid), /formatting/);
  }
});

require('node:test').test('Jira Cloud task lists keep their panel, disclosure, table cell or list item', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const tasks = { type: 'taskList', attrs: { localId: 'tasks' }, content: [
    { type: 'taskItem', attrs: { localId: 'task', state: 'TODO' }, content: [{ type: 'text', text: 'Draft' }] },
  ] };
  const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'Plan' }] };
  const panel = content => ({ type: 'panel', attrs: { panelType: 'info' }, content });
  const table = content => ({ type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableHeader', content }] },
  ] });
  const doc = (...content) => ({ type: 'doc', version: 1, content });
  for (const block of [
    panel([tasks]),
    { type: 'expand', attrs: { title: 'Details' }, content: [tasks] },
    table([tasks]), table([panel([tasks])]),
    table([{ type: 'nestedExpand', attrs: { title: 'Details' }, content: [tasks] }]),
    { type: 'orderedList', attrs: { order: 2 }, content: [{ type: 'listItem', content: [paragraph, tasks] }] },
  ]) {
    const before = doc(block);
    const markdown = jiraTextToMarkdown(before, adfPlainText);
    assert.match(markdown, /☐ Draft/, block.type);
    const input = sanitizeInput(markdown.replace('Draft', 'Final'), { allowJiraCloudNodes: true, allowJiraTextColor: true });
    assert.deepEqual(jiraCloudDescription(input, before), JSON.parse(JSON.stringify(before).replace('Draft', 'Final')));
  }
  const before = doc(panel([tasks]), panel([paragraph]));
  const withIntro = doc(paragraph, ...before.content);
  assert.deepEqual(jiraCloudDescription(jiraTextToMarkdown(withIntro, adfPlainText), before), withIntro);
  for (const moved of [doc(panel([paragraph]), panel([tasks])), doc(tasks, panel([paragraph]))]) {
    assert.throws(() => jiraCloudDescription(jiraTextToMarkdown(moved, adfPlainText), before), /formatting/);
  }
  const quote = doc({ type: 'blockquote', content: [tasks] });
  assert.throws(() => jiraCloudDescription(jiraTextToMarkdown(quote, adfPlainText), quote), /formatting/);
});

require('node:test').test('adjacent Jira Cloud strike and emphasis runs survive transfer, edits and export', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const cloud = { allowJiraTextColor: true, allowJiraCloudNodes: true };
  const run = (text, ...types) => ({ type: 'text', text, marks: types.map(type => ({ type })) });
  const runs = [run('One', 'strike'), run('Two', 'strike', 'strong'), run('Three', 'em'), run('Four', 'strong')];
  const paragraph = { type: 'paragraph', content: runs };
  for (const block of [paragraph, { type: 'panel', attrs: { panelType: 'info' }, content: [paragraph] }]) {
    const doc = { type: 'doc', version: 1, content: [block] };
    const markdown = jiraTextToMarkdown(doc, adfPlainText);
    assert.ok(markdown.includes('<s>One</s><s><strong>Two</strong></s><em>Three</em><strong>Four</strong>'));
    const edited = sanitizeInput(markdown.replace('Two', 'Edited'), cloud);
    for (const previous of [doc, null]) {
      const updated = jiraCloudDescription(edited, previous);
      const first = updated.content[0];
      assert.deepEqual(first.type === 'panel' ? first.content[0].content : first.content,
        [runs[0], run('Edited', 'strike', 'strong'), runs[2], runs[3]]);
      assertEquivalentDescription(edited, jiraTextToMarkdown(updated, adfPlainText));
    }
  }
  const dirty = '<s onclick="x">A</s><strong style="display:none">B</strong><em id="x">C</em>';
  assert.equal(sanitizeInput(dirty, cloud), '<s>A</s><strong>B</strong><em>C</em>');
  assert.equal(sanitizeInput(dirty), 'ABC');
  assert.equal(sanitizeInput(dirty, { allowJiraTextColor: true }), 'ABC');
  for (const invalid of ['<s>missing', '<s>wrong</em>', '<s><s>nested</s></s>', '<s id="x">attr</s>']) {
    assert.throws(() => jiraCloudDescription(invalid, null));
  }
});

require('node:test').test('read-only Jira Cloud check edits adjacent and nested tasks without modifying the issue', async () => {
  const { default: check } = await import('../releases/live-tests/jira-cloud-description.mjs');
  const env = {
    WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net', WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test', WEKAN_LIVE_JIRA_TASK_ISSUE: 'test-20',
    WEKAN_LIVE_JIRA_CAPTION_ISSUE: 'test-21',
  };
  const text = value => ({ type: 'text', text: value });
  const list = (localId, ...content) => ({ type: 'taskList', attrs: { localId }, content });
  const item = (localId, state) => ({ type: 'taskItem', attrs: { localId, state }, content: [text(localId)] });
  const child = { type: 'blockTaskItem', attrs: { localId: 'child', state: 'TODO' },
    content: ['Draft', 'Details'].map(value => ({ type: 'paragraph', content: [text(value)] })) };
  const doc = { type: 'doc', version: 1, content: [
    list('one', item('Parent', 'TODO'), list('nested', child)), list('two', item('Last', 'DONE')),
  ] };
  const read = async url => {
    assert.equal(url, 'https://fixture.atlassian.net/rest/api/3/issue/TEST-20?fields=description');
    return { key: 'TEST-20', fields: { description: doc } };
  };
  const original = structuredClone(doc);
  const run = () => check({ env, read, log: () => {} });
  assert.equal(await run(), 'passed');
  assert.deepEqual(doc, original);
  const lists = doc.content;
  for (const container of [
    { type: 'panel', attrs: { panelType: 'info' }, content: lists },
    { type: 'expand', attrs: { title: 'Details' }, content: lists },
    { type: 'table', content: [
      { type: 'tableRow', content: [{ type: 'tableCell', content: lists }] },
    ] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [
      { type: 'paragraph', content: [text('Plan')] }, ...lists,
    ] }] },
  ]) {
    doc.content = [container];
    assert.equal(await run(), 'passed', container.type);
  }
  doc.content = lists;
  child.content[1].content = [];
  await assert.rejects(run(), /plain text/);
  child.content.pop();
  await assert.rejects(run(), /multi-paragraph/);
  child.content.push({ type: 'paragraph', content: [text('More')] });
  doc.content.splice(1, 0, { type: 'paragraph', content: [text('Gap')] });
  await assert.rejects(run(), /adjacent task lists/);
});

require('node:test').test('Cloud code edits retain explicit wrapping and line-number settings independently', async () => {
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraCloudDescription, assertEquivalentDescription } = require('../models/lib/jiraDescriptionWriteBack');
  const render = doc => jiraTextToMarkdown(doc, adfPlainText);
  for (const wrap of [true, false, undefined]) {
    for (const hideLineNumbers of [true, false, undefined]) {
      const flags = { ...(wrap !== undefined ? { wrap } : {}),
        ...(hideLineNumbers !== undefined ? { hideLineNumbers } : {}) };
      if (!Object.keys(flags).length) continue;
      for (const [attrs, ending] of [[flags, '\n'], [{ language: 'js', localId: 'a', uniqueId: 'b', ...flags }, '']]) {
        const document = text => ({ type: 'doc', version: 1, content: [
          { type: 'codeBlock', attrs, content: [{ type: 'text', text: text + ending }] },
        ] });
        const doc = document('before');
        const md = render(doc);
        assert.deepEqual(jiraCloudDescription(md, null), doc);
        const edited = md.replace('before', 'after');
        assert.deepEqual(jiraCloudDescription(edited, doc), document('after'));
        const lost = md.replace(/ ?jira-code-display:\S+/, '');
        assert.throws(() => jiraCloudDescription(lost, doc), /formatting/);
        assert.throws(() => assertEquivalentDescription(md, lost), /formatting/);
        assert.throws(() => jiraCloudDescription(md.replace(/jira-code-display:\S+/, 'jira-code-display:default:default'), null), /formatting/);
        assert.throws(() => jiraCloudDescription(md,
          { ...doc, content: [{ ...doc.content[0], attrs: { ...attrs, wrap: 'true' } }] }), /formatting/);
      }
    }
  }
});

require('node:test').test('Jira project pickers retain names and explicit clears through Jira JSON', async () => {
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const picker = { type: 'project', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:project' };
  const task = jiraIssueExtras({ key: 'P-1', fields: { summary: 'Projects',
    customfield_10: { name: 'Tools', id: '98', key: 'OLD' }, customfield_11: null,
    customfield_12: { id: '7' }, customfield_13: { name: '  ' }, customfield_14: { value: 'Tools' },
  } }, {
    names: { customfield_10: 'Partner', customfield_11: 'Previous', customfield_15: 'Omitted' },
    schema: Object.fromEntries([10, 11, 12, 13, 14, 15].map(id => ['customfield_' + id, picker])),
  });
  assert.deepEqual(task.custom_fields, { Partner: 'Tools', Previous: '' });
  assert.deepEqual(task.custom_field_types, { Partner: 'jiraProject', Previous: 'jiraProject' });
  assert.equal(task.unsupported.length, 3);
  const doc = formatters.jira({ board: { title: 'Projects' }, items: [{
    cardId: 'card', title: 'Card', customFields: task.custom_fields, customFieldTypes: task.custom_field_types,
  }] });
  const restored = jiraIssueExtras(doc.issues[0], doc);
  assert.deepEqual(restored.custom_fields, task.custom_fields);
  assert.deepEqual(restored.custom_field_types, task.custom_field_types);
});

require('node:test').test('Jira Cloud emphasis check edits only adjacent formatted runs inside panels', async () => {
  const { default: check } = await import('../releases/live-tests/jira-cloud-description.mjs');
  const env = { WEKAN_LIVE_JIRA_URL: 'https://fixture.atlassian.net', WEKAN_LIVE_JIRA_TOKEN: 'fixture',
    WEKAN_LIVE_JIRA_USERNAME: 'maintainer@example.test', WEKAN_LIVE_JIRA_PANEL_EMPHASIS_ISSUE: 'test-7' };
  const runs = ['strike', 'strong', 'em'].map(type => ({ type: 'text', text: type, marks: [{ type }] }));
  const paragraph = { type: 'paragraph', content: runs };
  const description = { type: 'doc', version: 1, content: [paragraph] };
  const run = () => check({ env, log() {}, read: async url => {
    assert.equal(url, 'https://fixture.atlassian.net/rest/api/3/issue/TEST-7?fields=description');
    return { key: 'TEST-7', fields: { description } };
  } });
  await assert.rejects(run, /adjacent strikethrough/);
  description.content = [{ type: 'panel', attrs: { panelType: 'info' }, content: [paragraph] }];
  assert.equal(await run(), 'passed');
  assert.equal(runs[1].text, 'strong');
  runs.splice(1, 0, { type: 'text', text: ' gap ' });
  await assert.rejects(run, /adjacent strikethrough/);
});
