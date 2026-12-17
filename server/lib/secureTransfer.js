import { sanitizeTransferValue } from '/models/lib/importExportBoundary';
import { MAX_NOTION_IMPORT_MARKDOWN_BYTES } from '/models/lib/notionApiFormat';
import { sanitizeInput } from '/server/lib/inputSanitizer';
import { randomUUID } from 'node:crypto';

const jiraWikiBlockMarkers = /^[ \t]*(?:>[ \t]*)*(?:<!-- (?:jira-panel(?:-inline)?:[a-z0-9%_.!~*'():-]{0,6144}|\/jira-panel|jira-color-block:[a-z0-9#:-]{1,64}|\/jira-color-block) -->|<div data-jira-quote-paragraph="[01]:[01]"><\/div>)[ \t]*$/gmi;
const jiraAngledUrl = /<(https?:\/\/[^<>"'\s\\]+|mailto:[^<>"'\s\\]+|ftp:\/\/[^<>"'\s\\]+)>/gi;
const jiraQuotePrefixes = /^[ \t]*(?:>[ \t]*)+/gm;
const jiraWikiQuoteMarkers = /^([ \t]*(?:>[ \t]*)+)<!-- jira-quote:[a-z0-9%:-]{1,256} -->[ \t]*$/gmi;
const jiraWikiAnchor = /<span data-jira-anchor="[A-Za-z0-9%_.-]+"><\/span>/g;
const jiraCloudTableMarkers = /^<!-- jira-adf-table(?:-body)?:[A-Za-z0-9%_-]{1,512} -->$|<!-- jira-adf-cell:[A-Za-z0-9%_!~*'().-]{1,32768} -->/gm;

const jiraCellCodeTextPath = /^\/issues\/\d+\/fields\/description((?:\/content\/\d+){5,})\/text$/;
const ownValue = (object, key) => object && Object.getOwnPropertyDescriptor(object, key)?.value;

// Jira JSON is checked before formatting, as streamed issues or a whole
// document, and again on import. Only WeKan's Markdown fields carry these
// markers. Native Jira ADF and unrelated custom fields use normal sanitization.
const jiraCollectedText = /^\/\d+\/(?:description|comments\/\d+\/text|customFields\/Jira environment)$/;
const jiraIssueText = /^(?:\/issues\/\d+)?\/fields\/(?:description|environment|comment\/comments\/\d+\/body)$/;

function isJiraCollectedMarkdown(items, path) {
  if (jiraCollectedText.test(path)) return true;
  const match = /^\/(\d+)\/customFields\/([^/]+)$/.exec(path);
  if (!match) return false;
  // The transfer boundary encodes field names as JSON Pointer segments.
  const name = match[2].replace(/~1/g, '/').replace(/~0/g, '~');
  return ownValue(ownValue(ownValue(items, match[1]), 'customFieldTypes'), name) === 'jiraRichText';
}

function isJiraIssueMarkdown(schema, path) {
  if (jiraIssueText.test(path)) return true;
  const match = /^(?:\/issues\/\d+)?\/fields\/(customfield_\d+)$/.exec(path);
  if (!match) return false;
  const field = ownValue(schema, match[1]);
  return ownValue(field, 'type') === 'string' &&
    ownValue(field, 'custom') === 'com.atlassian.jira.plugin.system.customfieldtypes:textarea';
}

function isJiraCellCodeText(board, path) {
  const match = jiraCellCodeTextPath.exec(path);
  if (!match) return false;
  const keys = path.slice(1).split('/');
  let node = board;
  for (const key of keys.slice(0, 4)) node = ownValue(node, key);
  if (ownValue(node, 'type') !== 'doc' || ownValue(node, 'version') !== 1) return false;
  const types = [];
  for (const index of match[1].split('/').filter(key => key !== 'content' && key !== '')) {
    const children = ownValue(node, 'content');
    if (!Array.isArray(children)) return false;
    node = ownValue(children, index);
    const type = ownValue(node, 'type');
    if (typeof type !== 'string' || !/^[a-zA-Z]+$/.test(type)) return false;
    types.push(type);
  }
  return /^(?:expand )?table tableRow table(?:Cell|Header) (?:nestedExpand )?(?:(?:bulletList|orderedList) listItem )*codeBlock text$/.test(types.join(' '));
}

// Server wrapper around the pure structural boundary. This is deliberately the
// only place that couples transfer validation to server HTML sanitization and Admin Problems,
// so every adapter records blocked and sanitized attempts consistently.
export function secureTransfer(value, context = {}) {
  const jiraImportPath = context.direction === 'import'
    ? (context.source === 'import:jira' ? '' : context.jiraImportPath)
    : undefined;
  const jiraImportBoard = jiraImportPath === '/scopedApiDocument' ? ownValue(value, 'scopedApiDocument') : value;
  const jiraJsonExport = context.direction === 'export' && context.source === 'export:jira';
  const jiraMarkdownImport = jiraImportPath !== undefined && ownValue(jiraImportBoard, 'wekanTextFormat') === 'markdown';
  try {
    const jiraSchema = jiraJsonExport ? context.jiraIssueSchema ?? ownValue(value, 'schema')
      : jiraMarkdownImport && ownValue(jiraImportBoard, 'schema');
    const result = sanitizeTransferValue(value, {
      direction: context.direction || 'import',
      sanitizeHtml: (input, path) => {
        // Jira Cloud table code is escaped as literal text by the ADF renderer.
        if (jiraImportPath !== undefined && path.startsWith(jiraImportPath) &&
            isJiraCellCodeText(jiraImportBoard, path.slice(jiraImportPath.length))) {
          return input;
        }
        // The website reader needs the root XML intact. The boundary checks
        // its size first and sanitizes the parsed board's fields afterward.
        if (path === '' && context.direction === 'import' &&
            (context.source === 'import:wordpress' || context.source === 'import:blogger')) return input;
        const jiraJsonText = (jiraJsonExport && (isJiraCollectedMarkdown(value, path) || isJiraIssueMarkdown(jiraSchema, path))) ||
          (jiraMarkdownImport && path.startsWith(jiraImportPath + '/issues/') && isJiraIssueMarkdown(jiraSchema, path.slice(jiraImportPath.length)));
        // WeKan JSON can contain Cloud and Data Center Markdown on the
        // same board. Direct API export knows the destination dialect.
        const jiraApiText = context.direction === 'export' && context.source === 'export:jira-api' &&
          /^\/\d+\/(?:description|environment|comments\/\d+\/text|customFieldValues\/\d+\/value)$/.test(path);
        const jiraCloud = jiraJsonText || (jiraApiText && context.jiraCloud === true);
        const jiraWiki = jiraJsonText || (jiraApiText && context.jiraCloud !== true);
        // sanitize-html removes comments. Keep the standalone markers the
        // Jira converters need while sanitizing the surrounding markup.
        const jiraMarkers = new Map();
        const protectMarker = marker => {
          const placeholder = `JIRAMARKUP${randomUUID()}`;
          jiraMarkers.set(placeholder, marker);
          return placeholder;
        };
        let text = input;
        if (jiraCloud) text = text.replace(jiraCloudTableMarkers, protectMarker);
        if (jiraWiki) {
          text = text.replace(jiraWikiBlockMarkers, protectMarker)
            .replace(jiraWikiQuoteMarkers, protectMarker)
            .replace(jiraWikiAnchor, protectMarker);
        }
        if (jiraCloud || jiraWiki) {
          text = text.replace(jiraQuotePrefixes, protectMarker)
            .replace(jiraAngledUrl, (_match, url) => protectMarker('<') + url + protectMarker('>'));
        }
        const clean = sanitizeInput(text, {
          allowJiraTextColor: jiraCloud || jiraWiki,
          allowJiraBackgroundColor: jiraCloud,
          allowJiraCloudNodes: jiraCloud,
          allowJiraWikiNodes: jiraWiki,
        });
        return jiraMarkers.size ? clean.replace(/JIRAMARKUP[0-9a-f-]{36}/g,
          marker => jiraMarkers.get(marker) || marker) : clean;
      },
      maxDepth: context.maxDepth,
      maxNodes: context.maxNodes,
      maxArray: context.maxArray,
      maxString: context.maxString,
      maxStringForPath: path => context.direction === 'import' && context.source === 'import:notionapi' &&
        /^\/pages\/\d+\/body$/.test(path) ? MAX_NOTION_IMPORT_MARKDOWN_BYTES : undefined,
      maxBinaryString: context.maxBinaryString,
    });
    if (result.warnings.length) {
      require('/server/lib/securityLog').record({
        category: 'Import/export validation',
        bleed: 'ImportExportSanitization',
        severity: 'warning',
        action: 'sanitized',
        source: context.source || `${context.direction || 'import'}:unknown`,
        userId: context.userId,
        username: context.username,
        ip: context.ip,
        detail: `${result.warnings.length} unsafe value(s): ${result.warnings.slice(0, 5).map(w => `${w.path} ${w.reason}`).join('; ')}`,
      });
    }
    return result.value;
  } catch (error) {
    // Only the boundary's own refusals are the user's attempt; a fault of the
    // code (a sanitizer that throws) is recorded without blocking anybody.
    // See models/lib/transferFailure.cjs.
    try {
      const { transferFailureEvent } = require('/models/lib/transferFailure.cjs');
      require('/server/lib/securityLog').record(transferFailureEvent(error, context));
    } catch (e) { /* logging must never break the guard */ }
    throw error;
  }
}

export default secureTransfer;
