import sanitizeHtml from 'sanitize-html';

// Server-side input sanitization to prevent CSS injection and XSS attacks
export function sanitizeInput(input, { allowJiraTextColor = false, allowJiraBackgroundColor = false, allowJiraCloudNodes = false, allowJiraWikiNodes = !allowJiraCloudNodes } = {}) {
  if (typeof input !== 'string') {
    return input;
  }

  // Remove any HTML tags and dangerous content
  // DOMPurify needs a browser window. On Node its default export is a
  // factory without .sanitize(), which aborted JSON exports on the first
  // HTML-bearing card. Parse on the server without a DOM or network access.
  const sanitized = !allowJiraTextColor ? sanitizeHtml(input, {
    allowedTags: [],
    allowedAttributes: {},
  }) : sanitizeHtml(input, {
    allowedTags: ['span', 'u', 'sub', 'sup', 'br', ...(allowJiraCloudNodes ? ['strong', 'em', 's', 'time', 'details', 'summary', 'div', 'blockquote', 'hr', 'ul', 'ol', 'li'] : []), ...(allowJiraWikiNodes ? ['cite'] : [])],
    allowedAttributes: { span: ['style', ...(allowJiraCloudNodes ? ['data-jira-status', 'data-jira-mention', 'data-jira-emoji', 'data-jira-cell-block', 'data-jira-code-unique-id', 'data-jira-code-display', 'data-jira-text-block-id', 'data-jira-text-align', 'data-jira-text-indent', 'data-jira-text-size', 'data-jira-list-ids', 'data-jira-adf-cell', 'data-jira-row-id'] : [])], ...(allowJiraCloudNodes ? { br: ['data-jira-hard-break-text'], hr: ['data-jira-rule-id'], ul: ['data-jira-list-id'], ol: ['start', 'data-jira-list-id'], li: ['data-jira-list-item-id', 'data-jira-task'], time: ['datetime', 'data-jira-date-id'], blockquote: ['data-jira-quote-id'], details: ['data-jira-expand', 'data-jira-expand-id'], div: ['data-jira-panel', 'data-jira-panel-id', 'data-jira-panel-overrides', 'data-jira-adf-table', 'data-jira-adf-table-body'] } : {}) },
    allowedStyles: { span: {
      color: [
        /^(?:#[a-f0-9]{6}|red|green|blue|black|white|yellow|gray|grey|orange|purple)$/i,
        ...(allowJiraWikiNodes ? [/^(?:#[a-f0-9]{3}|aqua|fuchsia|fuschia|lime|maroon|navy|olive|silver|teal)$/i] : []),
      ],
      ...(allowJiraBackgroundColor ? { 'background-color': [/^#[a-f0-9]{6}$/i] } : {}),
    } },
    exclusiveFilter: frame => frame.tag === 'div' && !/^(?:info|note|tip|warning|success|error|custom)$/.test(frame.attribs['data-jira-panel']) &&
      !frame.attribs['data-jira-adf-table'] && !frame.attribs['data-jira-adf-table-body']
      ? 'excludeTag'
      : frame.tag === 'span' && !frame.attribs.style && !frame.attribs['data-jira-status'] && !frame.attribs['data-jira-mention'] && !frame.attribs['data-jira-emoji'] && !frame.attribs['data-jira-cell-block'] && !frame.attribs['data-jira-text-block-id'] && !/^(?:center|end)$/.test(frame.attribs['data-jira-text-align']) && !/^[1-6]$/.test(frame.attribs['data-jira-text-indent']) && frame.attribs['data-jira-text-size'] !== 'small' && !frame.attribs['data-jira-list-ids'] && !frame.attribs['data-jira-adf-cell'] && !frame.attribs['data-jira-row-id'] ? 'excludeTag' : false,
  });

  // Additional check for CSS injection patterns
  const cssInjectionPatterns = [
    /<style\b[^>]*>[\s\S]*?<\/style\b[^>]*>/gi,
    ...(!allowJiraTextColor ? [/style\s*=\s*["'][^"']*["']/gi] : []),
    /@import\s+[^;]+;/gi,
    /url\s*\(\s*[^)]+\s*\)/gi,
    /expression\s*\(/gi,
    /javascript\s*:/gi,
    /vbscript\s*:/gi,
    /data\s*:/gi
  ];

  let cleaned = sanitized;
  for (const pattern of cssInjectionPatterns) {
    if (pattern.test(cleaned)) {
      if (process.env.DEBUG === 'true') {
        console.warn('Blocked potential CSS injection in input:', cleaned.substring(0, 100) + '...');
      }
      // Remove the dangerous content
      cleaned = cleaned.replace(pattern, '');
    }
  }

  return cleaned.trim();
}

// Specific function for sanitizing titles
export function sanitizeTitle(title) {
  if (typeof title !== 'string') {
    return title;
  }

  // First sanitize the input
  let sanitized = sanitizeInput(title);

  // Additional title-specific sanitization
  // Remove any remaining HTML entities that might be dangerous
  sanitized = sanitized.replace(/&[#\w]+;/g, '');

  // Remove any remaining angle brackets
  sanitized = sanitized.replace(/[<>]/g, '');

  // Limit length to prevent abuse
  if (sanitized.length > 1000) {
    sanitized = sanitized.substring(0, 1000);
    if (process.env.DEBUG === 'true') {
      console.warn('Truncated long title input:', title.length, 'characters');
    }
  }

  return sanitized.trim();
}
