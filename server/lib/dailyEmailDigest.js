'use strict';

const { escapeEmailHtml } = require('../../models/lib/emailNotificationSafety');
const MAX_HEADING_LENGTH = 1000;

function validDigestHeadings(value) {
  return value === undefined || (Array.isArray(value) && value.length === 2 &&
    value.every(title => typeof title === 'string' && title.length <= MAX_HEADING_LENGTH));
}

function dailyDigestDelivery(delivery, params, mentioned, now, nextDeliveryAt) {
  if (mentioned) {
    // The usual short immediate-mail buffer applies, even in quiet hours.
    return delivery.schedule !== 'immediate' || delivery.quietStart ? { groupKey: 'mention' } : null;
  }
  if (delivery.schedule !== 'daily') return null;
  const deliverAt = nextDeliveryAt(now, delivery).getTime();
  return {
    deliverAt,
    groupKey: `daily:${deliverAt}`,
    digestHeadings: ['board', 'card'].map(part => delivery.parts.includes(part)
      ? String(params[part] || '').slice(0, MAX_HEADING_LENGTH) : ''),
  };
}

function groupDailyDigest(jobs, format, heading, separator) {
  const boards = new Map();
  for (const job of jobs) {
    if (!boards.has(job.boardId)) boards.set(job.boardId, new Map());
    const cards = boards.get(job.boardId);
    if (!cards.has(job.cardId)) cards.set(job.cardId, []);
    cards.get(job.cardId).push(job);
  }
  const lines = [];
  for (const cards of boards.values()) {
    const boardTitle = [...cards.values()][0][0].digestHeadings?.[0];
    if (boardTitle) lines.push(heading(boardTitle, 2));
    for (const jobs of cards.values()) {
      const cardTitle = jobs[0].digestHeadings?.[1];
      if (cardTitle) lines.push(heading(cardTitle, 3));
      lines.push(...jobs.map(job => job[format]));
    }
  }
  return lines.join(separator);
}

function renderEmailBatch(batch) {
  const daily = batch.every(job => job.digestHeadings);
  const htmlSeparator = '<br/>\n\n';
  const textSeparator = '\n\n';
  const html = daily
    ? groupDailyDigest(batch, 'html', (title, level) => `<h${level}>${escapeEmailHtml(title)}</h${level}>`, htmlSeparator)
    : batch.map(job => job.html).join(htmlSeparator);
  if (!batch.every(job => typeof job.text === 'string')) return { html };
  const text = daily ? groupDailyDigest(batch, 'text', title => title, textSeparator)
    : batch.map(job => job.text).join(textSeparator);
  return { html, text };
}

module.exports = { dailyDigestDelivery, renderEmailBatch, validDigestHeadings };
