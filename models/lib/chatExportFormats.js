// Chat exports read into a board for Board View / Chat, and a board written
// as a Mattermost bulk import file. Plain JavaScript:
// tests/chatExportFormats.test.cjs runs it in Node.
//
// Board View / Chat shows a card as a channel and its comments as the
// channel's messages (models/lib/chatView.js), so every chat format maps the
// same way:
//   a channel, group, chat or space -> a card; its topic or purpose the
//                                      description
//   its messages, oldest first       -> the card's comments, by their author
//                                      (the import page maps authors to
//                                      members), at their time
//   the kind of chat                 -> the list: Channels, Groups or
//                                      Direct messages
//   a workspace, team or server      -> the swimlane
// Files and images in messages are not imported; how many is reported.
//
//   Slack       workspace export .zip: users.json, channels.json (and
//               groups.json, dms.json, mpims.json) and <channel>/<date>.json
//               - read from the zip by server/lib/chatArchives.js into
//               { users, channels, groups, dms, mpims, messages: { name: [] } }
//   Mattermost  bulk export JSONL (mmctl export): team, channel, post,
//               direct_channel and direct_post lines
//   Telegram    Telegram Desktop's JSON export result.json: one chat, or the
//               whole account's chats.list
//   WhatsApp    "Export chat" .txt, Android or iOS line format
//   Discord     DiscordChatExporter JSON, one channel or an array of them
//   Google Chat Google Takeout's Google Chat/Groups/<space>/messages.json and
//               group_info.json, as { name, members, messages }
//   Rocket.Chat "Download my data" with "Export as JSON" (account
//               preferences): a .zip of channels.json - a { roomId, roomName,
//               type } line per room - and <roomName>.json per room, a
//               { msg, username, ts, attachments, type } line per message,
//               with the files under assets/<fileId>-<fileName>; or one
//               room's .json. Also the .zip Rocket.Chat's own CSV importer
//               reads, which is what WeKan exports (formatRocketChat).

export const MAX_CHAT_MESSAGES = 200000;
export const MAX_CHAT_TEXT_LENGTH = 128 * 1024 * 1024;
import { pagingOf } from './exportPaging.js';
import { readCsv } from './todoistCsvFormat.js';
const MESSAGE_LIMIT = 20000; // the text of one message

const clean = value => (typeof value === 'string' ? value : '').replace(/\r\n|\r/g, '\n').trim();
const cut = value => clean(value).slice(0, MESSAGE_LIMIT);
const iso = value => {
  if (value === undefined || value === null || value === '') return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};
const byTime = (a, b) => (Date.parse(a.date || 0) || 0) - (Date.parse(b.date || 0) || 0);

// A board of chats: [{ title, description, column, swimlane, messages }].
function chatBoard(name, chats, { files = 0, unsupported = [] } = {}) {
  const columns = [];
  const swimlanes = [];
  const tasks = [];
  let total = 0;
  let cutOff = false;
  for (const chat of chats) {
    const column = chat.column || 'Channels';
    const swimlane = chat.swimlane || 'Default';
    if (!columns.includes(column)) columns.push(column);
    if (!swimlanes.includes(swimlane)) swimlanes.push(swimlane);
    const comments = [];
    for (const message of chat.messages.slice().sort(byTime)) {
      if (!message.text) continue;
      if (total >= MAX_CHAT_MESSAGES) { cutOff = true; break; }
      total += 1;
      comments.push(message);
    }
    tasks.push({
      title: clean(chat.title).slice(0, 500) || 'Chat',
      description: cut(chat.description),
      column_name: column,
      swimlane_name: swimlane,
      date_creation: chat.created || (comments[0] && comments[0].date),
      ...(chat.externalId ? { externalId: chat.externalId, ref: chat.externalId } : {}),
      comments,
      // The message files an export folder carried (server/lib/chatArchives.js).
      ...(Array.isArray(chat.attachments) && chat.attachments.length ? { attachments: chat.attachments } : {}),
    });
  }
  const losses = [...unsupported];
  if (cutOff) losses.push({ path: '/messages', reason: `only the first ${MAX_CHAT_MESSAGES} messages are imported` });
  if (files) losses.push({ path: '/messages/files', reason: `${files} file(s) and image(s) in messages are not imported` });
  return {
    board: { name },
    columns: (columns.length ? columns : ['Channels']).map(title => ({ title })),
    swimlanes: (swimlanes.length ? swimlanes : ['Default']).map(n => ({ name: n })),
    tasks,
    warnings: [],
    unsupported: losses,
  };
}

// `reactions`: [{ emoji | name, authors: [the same keys as `author`], count }]
// (models/lib/importedReactions.js keeps them as the comment's reactions).
// `thread`: { ref, replyTo } - the message's own id in the export and the id of
// the message it answers; the import makes it a reply to that comment
// (models/lib/importedTaskPlan.js threadImportedComments).
const message = (text, author, authorName, date, reactions, thread = {}) => ({
  text: cut(text), author: clean(author), authorName: clean(authorName) || clean(author), date: iso(date),
  ...(Array.isArray(reactions) && reactions.length ? { reactions } : {}),
  ...(clean(thread.ref) ? { ref: clean(thread.ref) } : {}),
  ...(clean(thread.replyTo) ? { reply_to: clean(thread.replyTo) } : {}),
});
const keys = list => (Array.isArray(list) ? list : []).map(clean).filter(Boolean);

// ----- Slack ---------------------------------------------------------------

const entities = text => String(text).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function slackText(text, userName) {
  return entities(String(text || '')
    .replace(/<@([A-Z0-9]+)(?:\|([^>]+))?>/g, (m, id, label) => `@${label || userName(id) || id}`)
    .replace(/<#[A-Z0-9]+\|([^>]*)>/g, '#$1')
    .replace(/<!(here|channel|everyone)(?:\|[^>]*)?>/g, '@$1')
    .replace(/<!subteam\^[A-Z0-9]+\|([^>]+)>/g, '$1')
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, '$2 ($1)')
    .replace(/<(mailto:)?([^|>]+)(?:\|[^>]+)?>/g, '$2'));
}

export function parseSlackExport(data) {
  if (!data || typeof data !== 'object') throw new Error('Not a Slack export');
  const users = new Map((Array.isArray(data.users) ? data.users : []).filter(u => u && u.id).map(u => [u.id, u]));
  const userName = id => {
    const u = users.get(id);
    return u ? (u.profile && (u.profile.display_name || u.profile.real_name)) || u.real_name || u.name : '';
  };
  const userKey = id => (users.get(id) && users.get(id).name) || id;
  const messages = data.messages && typeof data.messages === 'object' ? data.messages : {};
  let files = 0;
  const chats = [];
  const kinds = [['channels', 'Channels'], ['groups', 'Groups'], ['mpims', 'Groups'], ['dms', 'Direct messages']];
  for (const [key, column] of kinds) {
    for (const channel of Array.isArray(data[key]) ? data[key] : []) {
      if (!channel) continue;
      const folder = channel.name || channel.id;
      const list = Array.isArray(messages[folder]) ? messages[folder] : [];
      const members = (channel.members || []).map(userName).filter(Boolean);
      const chatAttachments = [];
      chats.push({
        attachments: chatAttachments,
        title: channel.name ? (key === 'channels' ? `#${channel.name}` : channel.name)
          : members.join(', ') || channel.id,
        description: [channel.topic && channel.topic.value, channel.purpose && channel.purpose.value]
          .map(clean).filter(Boolean).join('\n\n'),
        column,
        created: iso(Number(channel.created) * 1000),
        messages: list.filter(m => m && m.type === 'message' && !['channel_join', 'channel_leave'].includes(m.subtype))
          .map(m => {
            // A message's files: on Slack's file host, behind its sign-in -
            // downloaded with the token the import page asks for
            // (models/lib/importAttachmentAuth.js). One deleted or hidden by
            // the plan's history limit has no address, and is counted.
            for (const f of Array.isArray(m.files) ? m.files : []) {
              const url = f && (f.url_private_download || f.url_private);
              if (typeof url === 'string' && /^https:\/\/files\.slack\.com\//.test(url) && f.mode !== 'tombstone' && f.mode !== 'hidden_by_limit') {
                chatAttachments.push({ name: String(f.name || f.title || 'attachment'), url });
              } else files += 1;
            }
            // A thread reply carries its parent's ts as thread_ts.
            const replyTo = m.thread_ts && m.thread_ts !== m.ts ? m.thread_ts : '';
            const name = (m.user_profile && (m.user_profile.display_name || m.user_profile.real_name)) || userName(m.user);
            // Slack: reactions [{ name: "thumbsup", users: [user ids], count }].
            const reactions = (Array.isArray(m.reactions) ? m.reactions : []).filter(x => x && x.name)
              .map(x => ({ name: x.name, authors: keys(x.users).map(userKey), count: Number(x.count) || 0 }));
            return message(slackText(m.text, userName), userKey(m.user), name, Number(m.ts) * 1000, reactions,
              { ref: m.ts, replyTo });
          }),
      });
    }
  }
  if (!chats.length) throw new Error('Slack export has no channels');
  return chatBoard('Imported Slack', chats, { files });
}

// ----- Mattermost ----------------------------------------------------------

function jsonLines(text) {
  const source = String(text == null ? '' : text);
  if (source.length > MAX_CHAT_TEXT_LENGTH) throw new Error('Chat export is too large');
  return source.split(/\r?\n/).filter(line => line.trim()).map((line, index) => {
    try { return JSON.parse(line); } catch (e) { throw new Error(`Line ${index + 1} is not JSON`); }
  });
}

// text: the JSONL export, or { jsonLines } - its lines already parsed one at a
// time from a file on disk (server/lib/importUploadSource.js).
export function parseMattermostBulk(text) {
  const lines = text && Array.isArray(text.jsonLines) ? text.jsonLines : jsonLines(text);
  if (!lines.some(l => l && l.type === 'version')) throw new Error('Not a Mattermost bulk export: no version line');
  const teams = new Map();
  const chats = new Map();
  let files = 0;
  const chatFor = (key, init) => { if (!chats.has(key)) chats.set(key, { ...init, messages: [] }); return chats.get(key); };
  // Mattermost: reactions [{ user, emoji_name: "+1", create_at }], one per person.
  const reactionsOf = post => {
    const byEmoji = new Map();
    for (const x of Array.isArray(post.reactions) ? post.reactions : []) {
      if (!x || !x.emoji_name) continue;
      if (!byEmoji.has(x.emoji_name)) byEmoji.set(x.emoji_name, []);
      byEmoji.get(x.emoji_name).push(clean(x.user));
    }
    return [...byEmoji.entries()].map(([name, authors]) => ({ name, authors: authors.filter(Boolean), count: authors.length }));
  };
  // A bulk export's post has no id; its replies are nested in it.
  let posts = 0;
  const posted = (chat, post) => {
    const stack = [{ row: post }];
    while (stack.length) {
      const { row, replyTo } = stack.pop();
      if (!row) continue;
      files += Array.isArray(row.attachments) ? row.attachments.length : 0;
      const ref = 'post-' + (++posts);
      chat.messages.push(message(row.message, row.user, row.user, row.create_at, reactionsOf(row), { ref, replyTo }));
      if (Array.isArray(row.replies)) {
        for (let i = row.replies.length - 1; i >= 0; i--) stack.push({ row: row.replies[i], replyTo: ref });
      }
    }
  };
  for (const line of lines) {
    if (!line || typeof line !== 'object') continue;
    if (line.type === 'team' && line.team) teams.set(line.team.name, line.team.display_name || line.team.name);
    if (line.type === 'channel' && line.channel) {
      const c = line.channel;
      chatFor(`${c.team}/${c.name}`, { title: c.display_name || c.name, description: [c.header, c.purpose].map(clean).filter(Boolean).join('\n\n'),
        column: c.type === 'P' ? 'Groups' : 'Channels', swimlane: c.team });
    }
    if (line.type === 'post' && line.post) {
      const p = line.post;
      posted(chatFor(`${p.team}/${p.channel}`, { title: p.channel, column: 'Channels', swimlane: p.team }), p);
    }
    if (line.type === 'direct_channel' && line.direct_channel) {
      const members = (line.direct_channel.members || []).slice().sort();
      chatFor(`dm/${members.join(',')}`, { title: members.join(', '), column: 'Direct messages', swimlane: 'Direct messages' });
    }
    if (line.type === 'direct_post' && line.direct_post) {
      const members = (line.direct_post.channel_members || []).slice().sort();
      posted(chatFor(`dm/${members.join(',')}`, { title: members.join(', '), column: 'Direct messages', swimlane: 'Direct messages' }),
        line.direct_post);
    }
  }
  for (const chat of chats.values()) if (teams.has(chat.swimlane)) chat.swimlane = teams.get(chat.swimlane);
  if (!chats.size) throw new Error('Mattermost export has no channels');
  return chatBoard(teams.size === 1 ? [...teams.values()][0] : 'Imported Mattermost', [...chats.values()], { files });
}

// The board as a bulk import file for `mmctl import`: one team named after
// the board, a public channel per card, and the card's comments as its posts.
// The people are users with an address of their username at wekan.invalid,
// so the import does not merge them into existing accounts by e-mail.
const slug = (value, fallback) => (String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '').slice(0, 60)) || fallback;
// The whole board, or one page of it (models/lib/exportPaging.js): the team,
// every channel and every user are named over the whole board and written on
// the first page; each page then writes its own cards' posts.
export function formatMattermostBulk(collected = {}) {
  const { board } = collected;
  const { items, all, first, offset } = pagingOf(collected);
  const team = slug(board && board.title, 'wekan');
  const names = new Set();
  const users = new Set();
  const channels = all.map((item, index) => {
    let name = slug(item.title, `card-${index + 1}`);
    for (let n = 2; names.has(name); n += 1) name = `${slug(item.title, 'card').slice(0, 56)}-${n}`;
    names.add(name);
    return name;
  });
  const user = value => { const u = slug(value, 'wekan').replace(/-/g, '.').slice(0, 22); users.add(u); return u; };
  // Every user, in the order the posts name them, over the whole board.
  all.forEach(item => {
    user(item.creator || 'wekan');
    for (const comment of item.comments || []) user(comment.author || 'wekan');
  });
  const posts = [];
  items.forEach((item, pageIndex) => {
    const index = offset + pageIndex;
    const creator = user(item.creator || 'wekan');
    const at = Date.parse(item.createdAt || 0) || 0;
    if (clean(item.description)) {
      posts.push({ type: 'post', post: { team, channel: channels[index], user: creator, message: clean(item.description), create_at: at || 1 } });
    }
    for (const comment of item.comments || []) {
      posts.push({ type: 'post', post: { team, channel: channels[index], user: user(comment.author || 'wekan'),
        message: clean(comment.text), create_at: Date.parse(comment.date || 0) || at || 1 } });
    }
  });
  const lines = [
    ...(first ? [
    { type: 'version', version: 1 },
    { type: 'team', team: { name: team, display_name: (board && board.title) || team, type: 'I' } },
    ...all.map((item, index) => ({ type: 'channel', channel: { team, name: channels[index],
      display_name: String(item.title || channels[index]).slice(0, 64), type: 'O', purpose: clean(item.listTitle).slice(0, 250) } })),
    ...[...users].map(username => ({ type: 'user', user: { username, email: `${username}@wekan.invalid`,
      teams: [{ name: team, channels: channels.map(name => ({ name })) }] } })),
    ] : []),
    ...posts,
  ];
  return lines.length ? `${lines.map(line => JSON.stringify(line)).join('\n')}\n` : '';
}

// A message file the export folder carried, as an attachment of the chat's
// card, or null when the export only names it. `files` is { path: base64 }.
function carriedFile(files, path, name) {
  const key = String(path || '').replace(/\\/g, '/').split('/').filter(p => p && p !== '.' && p !== '..').join('/');
  if (!key || !files || typeof files !== 'object' || typeof files[key] !== 'string') return null;
  return { name: String(name || key.split('/').pop() || 'attachment'), file: files[key] };
}

// ----- Telegram ------------------------------------------------------------

const telegramText = text => (Array.isArray(text)
  ? text.map(part => (typeof part === 'string' ? part : (part && part.text) || '')).join('')
  : String(text || ''));
const TELEGRAM_COLUMNS = { personal_chat: 'Direct messages', bot_chat: 'Direct messages', saved_messages: 'Direct messages',
  private_group: 'Groups', private_supergroup: 'Groups', public_supergroup: 'Groups',
  private_channel: 'Channels', public_channel: 'Channels' };

export function parseTelegramExport(data) {
  if (!data || typeof data !== 'object') throw new Error('Not a Telegram export');
  const list = data.chats && Array.isArray(data.chats.list) ? data.chats.list
    : Array.isArray(data.messages) ? [data] : null;
  if (!list) throw new Error('Not a Telegram export: no chats.list and no messages');
  let files = 0;
  const carried = data.attachedFiles;
  const chats = list.filter(chat => chat && Array.isArray(chat.messages)).map(chat => ({
    title: chat.name || (chat.type === 'saved_messages' ? 'Saved Messages' : `Chat ${chat.id}`),
    column: TELEGRAM_COLUMNS[chat.type] || 'Groups',
    attachments: [],
    messages: [],
  }));
  list.filter(chat => chat && Array.isArray(chat.messages)).forEach((source, i) => {
    const chat = chats[i];
    chat.messages = source.messages.filter(m => m && m.type === 'message').map(m => {
      // A photo or file the zipped export folder carries is attached;
      // one it only names ("File not included") is counted.
      const path = m.photo || m.file;
      const file = path ? carriedFile(carried, path, m.file_name) : null;
      if (file) chat.attachments.push(file);
      else if (m.photo || m.file || m.media_type) files += 1;
      const at = m.date_unixtime ? Number(m.date_unixtime) * 1000 : `${m.date}Z`;
      // Telegram: reactions [{ type: "emoji", emoji, count, recent: [{ from, from_id }] }];
      // "recent" names some of those who reacted, the count all of them.
      const reactions = (Array.isArray(m.reactions) ? m.reactions : []).filter(Boolean).map(x => ({
        emoji: x.type === 'emoji' ? x.emoji : '', name: x.type === 'emoji' ? '' : `custom:${x.document_id || ''}`,
        authors: (Array.isArray(x.recent) ? x.recent : []).map(r => clean(r && (r.from_id || r.from))).filter(Boolean),
        count: Number(x.count) || 0,
      }));
      return message(telegramText(m.text), m.from_id || m.from, m.from, at, reactions,
        { ref: m.id !== undefined ? String(m.id) : '', replyTo: m.reply_to_message_id !== undefined ? String(m.reply_to_message_id) : '' });
    });
  });
  const who = data.personal_information && [data.personal_information.first_name, data.personal_information.last_name]
    .filter(Boolean).join(' ');
  return chatBoard(who ? `Telegram - ${who}` : list.length === 1 ? list[0].name || 'Imported Telegram' : 'Imported Telegram',
    chats, { files });
}

// ----- WhatsApp ------------------------------------------------------------

// Android: "16/11/2026, 10:00 - Name: text", "11/16/26, 10:00 AM - Name: text"
// iOS:     "[16/11/2026, 10:00:00] Name: text", "[16.11.2026 klo 10.00.00] Name: text"
const WA_LINE = /^\[?(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(?:klo\s+)?(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]?\s*(?:-\s+)?(.*)$/;
export function parseWhatsAppChat(text, { name } = {}) {
  const source = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/[\u200E\u200F]/g, '').replace(/[\u00A0\u202F]/g, ' ');
  if (source.length > MAX_CHAT_TEXT_LENGTH) throw new Error('Chat export is too large');
  const raw = [];
  for (const line of source.split(/\r?\n/)) {
    const m = WA_LINE.exec(line);
    if (m) raw.push({ parts: m, rest: m[8] });
    else if (raw.length) raw[raw.length - 1].rest += `\n${line}`;
  }
  if (!raw.length) throw new Error('Not a WhatsApp chat export: no dated message lines');
  // Day first, unless a second number over 12 shows the month comes first.
  const monthFirst = raw.some(r => +r.parts[2] > 12) && !raw.some(r => +r.parts[1] > 12 && +r.parts[1] < 32);
  let files = 0;
  const messages = [];
  for (const { parts, rest } of raw) {
    const colon = rest.indexOf(': ');
    if (colon <= 0) continue; // "Messages are end-to-end encrypted" and other system lines
    let [a, b, year] = [+parts[1], +parts[2], +parts[3]];
    if (parts[1].length === 4) [year, b, a] = [+parts[1], +parts[2], +parts[3]]; // 2026-11-16
    if (year < 100) year += 2000;
    const [day, month] = monthFirst ? [b, a] : [a, b];
    let hour = +parts[4];
    const ampm = (parts[7] || '').toLowerCase();
    if (ampm.startsWith('p') && hour < 12) hour += 12;
    if (ampm.startsWith('a') && hour === 12) hour = 0;
    const date = new Date(Date.UTC(year, month - 1, day, hour, +parts[5], +(parts[6] || 0)));
    const author = rest.slice(0, colon).trim();
    let body = rest.slice(colon + 2);
    if (/^<[^>]+>$|<attached: [^>]+>|\(file attached\)|^(image|video|audio|sticker|GIF|document) omitted$/i.test(body.trim())) {
      files += 1;
      body = body.replace(/<attached: [^>]+>/g, '').trim();
      if (!body || /^<[^>]+>$/.test(body) || / omitted$/i.test(body)) continue;
    }
    messages.push(message(body, author, author, date));
  }
  const people = [...new Set(messages.map(m => m.author))];
  return chatBoard(name || 'Imported WhatsApp', [{
    title: name || people.join(', ') || 'WhatsApp chat',
    column: people.length > 2 ? 'Groups' : 'Direct messages',
    messages,
  }], { files });
}

// ----- Discord (DiscordChatExporter) ---------------------------------------

export function parseDiscordExport(data) {
  // A zipped export folder (server/lib/chatArchives.js readDiscordExport):
  // its channels' JSON, and the message files it carried.
  const carried = data && !Array.isArray(data) && Array.isArray(data.exports) ? data.attachedFiles : null;
  const exports = data && !Array.isArray(data) && Array.isArray(data.exports) ? data.exports : Array.isArray(data) ? data : [data];
  if (!exports.every(e => e && e.channel && Array.isArray(e.messages))) {
    throw new Error('Not a DiscordChatExporter JSON export: no channel and messages');
  }
  let files = 0;
  const chats = exports.map(e => ({
    title: e.channel.name ? (e.channel.type && /dm|direct/i.test(e.channel.type) ? e.channel.name : `#${e.channel.name}`) : e.channel.id,
    description: clean(e.channel.topic),
    column: /dm|direct|group/i.test(e.channel.type || '') ? 'Direct messages' : clean(e.channel.category) || 'Channels',
    swimlane: (e.guild && e.guild.name) || 'Discord',
    attachments: [],
    messages: [],
  }));
  exports.forEach((e, i) => {
    const chat = chats[i];
    chat.messages = e.messages.filter(m => m && (!m.type || /^(Default|Reply)$/.test(m.type))).map(m => {
      // An attachment the --media export folder carries (a local path in
      // url) is attached; one it only links is counted, as are stickers.
      for (const a of Array.isArray(m.attachments) ? m.attachments : []) {
        let path = '';
        try { path = a && typeof a.url === 'string' && !/^https?:/i.test(a.url) ? decodeURIComponent(a.url) : ''; } catch (error) { path = ''; }
        const file = path ? carriedFile(carried, path, a.fileName) : null;
        if (file) chat.attachments.push(file);
        else files += 1;
      }
      files += Array.isArray(m.stickers) ? m.stickers.length : 0;
      const author = m.author || {};
      // DiscordChatExporter: reactions [{ emoji: { id, name }, count, users: [{ id, name }] }];
      // an emoji with an id is the server's own image, not a character.
      const reactions = (Array.isArray(m.reactions) ? m.reactions : []).filter(x => x && x.emoji).map(x => ({
        emoji: x.emoji.id ? '' : x.emoji.name, name: x.emoji.id ? `custom:${x.emoji.name || x.emoji.id}` : '',
        authors: (Array.isArray(x.users) ? x.users : []).map(u => clean(u && (u.name || u.id))).filter(Boolean),
        count: Number(x.count) || 0,
      }));
      return message(m.content, author.name || author.id, author.nickname || author.name, m.timestamp, reactions,
        { ref: m.id, replyTo: m.type === 'Reply' && m.reference ? m.reference.messageId : '' });
    });
  });
  const guilds = [...new Set(chats.map(c => c.swimlane))];
  return chatBoard(guilds.length === 1 ? guilds[0] : 'Imported Discord', chats, { files });
}

// ----- Google Chat (Google Takeout) ----------------------------------------

// "Monday, November 16, 2026 at 10:00:00 AM UTC", with a narrow no-break
// space before AM in newer exports.
export function googleChatDate(value) {
  const text = String(value || '').replace(/[\u00A0\u202F]/g, ' ').replace(/^[A-Za-z]+,\s*/, '').replace(/\s+at\s+/, ' ');
  return iso(text);
}

export function parseGoogleChatSpaces(spaces) {
  let files = 0;
  const chats = (Array.isArray(spaces) ? spaces : []).map(space => {
    const members = (space.members || []).map(m => m && (m.name || m.email)).filter(Boolean);
    return {
      title: clean(space.name) || members.join(', ') || 'Google Chat',
      column: /^DM /.test(space.folder || '') || (!space.name && members.length <= 2) ? 'Direct messages' : 'Spaces',
      swimlane: 'Google Chat',
      messages: (space.messages || []).map(m => {
        files += Array.isArray(m.attached_files) ? m.attached_files.length : 0;
        const creator = m.creator || {};
        return message(m.text, creator.email || creator.name, creator.name, googleChatDate(m.created_date));
      }),
    };
  });
  return { chats, files };
}

export function parseGoogleChat(spaces) {
  const { chats, files } = parseGoogleChatSpaces(spaces);
  if (!chats.length) throw new Error('Google Chat export has no spaces');
  return chatBoard('Imported Google Chat', chats, { files });
}

// ----- Rocket.Chat ---------------------------------------------------------

// Rocket.Chat's room types (core-typings RoomType): c public channel,
// p private group, d direct message, l omnichannel (livechat).
const ROCKETCHAT_COLUMNS = { c: 'Channels', p: 'Groups', d: 'Direct messages', l: 'Omnichannel' };

// Rocket.Chat's CSV importer zip (apps/meteor/server/lib/import/csv/CsvImporter.ts),
// none of its files with a header row:
//   users.csv                  username, email, name
//   channels.csv               name, creator, public | private, members a;b;c
//   <channel>/<any>.csv        username, ts (milliseconds), text
//   directmessages/<any>.csv   username, other username, ts, text
// `folders`: { folder: [the texts of its .csv files] }. Into the rooms
// parseRocketChatExport reads, and the users' names.
export function rocketChatCsvRooms({ users = '', channels = '', folders = {} } = {}) {
  const rows = text => readCsv(text, 'Rocket.Chat');
  const names = {};
  for (const r of rows(users)) if (clean(r[0])) names[clean(r[0])] = clean(r[2]) || clean(r[0]);
  const rooms = [];
  const byName = new Map();
  for (const r of rows(channels)) {
    const name = clean(r[0]);
    if (!name || byName.has(name)) continue;
    const room = { name, type: /^private$/i.test(clean(r[2])) ? 'p' : 'c', messages: [] };
    byName.set(name, room);
    rooms.push(room);
  }
  for (const [folder, texts] of Object.entries(folders || {})) {
    const lines = (Array.isArray(texts) ? texts : [texts]).flatMap(rows);
    if (folder.toLowerCase() === 'directmessages') {
      for (const r of lines) {
        const people = [clean(r[0]), clean(r[1])].filter(Boolean).sort();
        const pair = people.join(', ');
        let room = byName.get(`\u0000${pair}`);
        if (!room) { room = { name: pair, type: 'd', people, messages: [] }; byName.set(`\u0000${pair}`, room); rooms.push(room); }
        room.messages.push({ username: clean(r[0]), ts: Number(r[2]), msg: r[3] });
      }
      continue;
    }
    let room = byName.get(folder);
    if (!room) { room = { name: folder, type: 'c', messages: [] }; byName.set(folder, room); rooms.push(room); }
    room.messages.push(...lines.map(r => ({ username: clean(r[0]), ts: Number(r[1]), msg: r[2] })));
  }
  return { rooms, names };
}

// data: { rooms: [{ name, type, messages }], attachedFiles } from the JSON
// zip, or { csv: { users, channels, folders } } from the CSV one, as
// server/lib/chatArchives.js readRocketChatExport opens them; or the
// text of one room's .json from "Download my data", a message a line.
export function parseRocketChatExport(data) {
  let rooms;
  let names = {};
  let carried = null;
  if (data && data.csv && typeof data.csv === 'object') data = rocketChatCsvRooms(data.csv);
  if (typeof data === 'string') rooms = [{ name: 'Rocket.Chat', type: 'c', messages: jsonLines(data) }];
  else if (data && Array.isArray(data.rooms)) {
    rooms = data.rooms;
    names = data.names && typeof data.names === 'object' ? data.names : {};
    carried = data.attachedFiles;
  } else throw new Error('Not a Rocket.Chat export');
  rooms = rooms.filter(room => room && Array.isArray(room.messages));
  const isMessage = m => m && typeof m === 'object' && typeof m.username === 'string' && m.ts !== undefined;
  if (!rooms.length || !rooms.every(room => room.messages.every(isMessage))) {
    throw new Error('Not a Rocket.Chat export: no rooms of messages with username and ts');
  }
  let files = 0;
  let system = 0;
  const chats = rooms.map(room => {
    const attachments = [];
    const messages = [];
    for (const m of room.messages) {
      // A system message - a join, a leave, a topic change - has a type, and
      // its msg is the exporter's translation of what happened.
      if (m.type) { system += 1; continue; }
      for (const a of Array.isArray(m.attachments) ? m.attachments : []) {
        if (!a || typeof a !== 'object') continue;
        const file = a.fileId && a.fileName ? carriedFile(carried, `assets/${a.fileId}-${a.fileName}`, a.fileName) : null;
        if (file) attachments.push(file);
        else files += 1;
      }
      // The CSV importer's ts is milliseconds; the JSON export's an ISO date.
      const at = typeof m.ts === 'number' || /^\d+$/.test(String(m.ts)) ? Number(m.ts) : m.ts;
      messages.push(message(m.msg, m.username, names[m.username], at));
    }
    // A direct message room is named by its id in the JSON export: its
    // people name it instead.
    const people = [...new Set([...(Array.isArray(room.people) ? room.people : []), ...room.messages.map(m => m.username)]
      .map(clean).filter(Boolean))].sort();
    const title = room.type === 'd' ? (people.join(', ') || clean(room.name))
      : room.type === 'l' ? clean(room.name) : `#${clean(room.name)}`;
    return { title, column: ROCKETCHAT_COLUMNS[room.type] || 'Channels', swimlane: 'Rocket.Chat', attachments, messages };
  });
  const unsupported = system ? [{ path: '/messages/system', reason: `${system} system message(s) - joins, leaves, topic changes - are not imported` }] : [];
  return chatBoard('Imported Rocket.Chat', chats, { files, unsupported });
}

// A board as the zip Rocket.Chat's CSV importer reads (Administration ->
// Import -> CSV): a card is a public channel, its description and comments
// the channel's messages, each by its author at its time. Names are those
// Rocket.Chat accepts by default ([0-9a-zA-Z-_.]). The rows, as
// rocketChatCsvFiles writes them into users.csv, channels.csv and
// <channel>/messages.csv.
export function formatRocketChat(collected = {}) {
  const items = (collected.items || []);
  const names = new Set();
  const users = new Map();
  const user = value => {
    const name = slug(value, 'wekan').replace(/-/g, '.').slice(0, 32);
    if (!users.has(name)) users.set(name, clean(value) || name);
    return name;
  };
  const channels = [];
  const messages = {};
  items.forEach((item, index) => {
    let name = slug(item.title, `card-${index + 1}`);
    for (let n = 2; names.has(name); n += 1) name = `${slug(item.title, 'card').slice(0, 56)}-${n}`;
    names.add(name);
    const creator = user(item.creator || 'wekan');
    const at = Date.parse(item.createdAt || 0) || 0;
    const rows = [];
    if (clean(item.description)) rows.push([creator, String(at || 1), clean(item.description)]);
    for (const comment of item.comments || []) {
      rows.push([user(comment.author || 'wekan'), String(Date.parse(comment.date || 0) || at || 1), clean(comment.text)]);
    }
    channels.push({ name, creator, people: [...new Set([creator, ...rows.map(r => r[0])])] });
    messages[name] = rows;
  });
  return {
    users: [...users].map(([name, label]) => [name, `${name}@wekan.invalid`, label]),
    channels: channels.map(c => [c.name, c.creator, 'public', c.people.join(';')]),
    messages,
  };
}

const csvCell = value => {
  const text = String(value == null ? '' : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const csvText = rows => rows.map(row => row.map(csvCell).join(',')).join('\n') + (rows.length ? '\n' : '');

// formatRocketChat's rows as the zip's files: { path: text }.
export function rocketChatCsvFiles(built = {}) {
  const files = { 'users.csv': csvText(built.users || []), 'channels.csv': csvText(built.channels || []) };
  for (const [name, rows] of Object.entries(built.messages || {})) {
    if (/^[0-9a-zA-Z._-]+$/.test(name) && name.toLowerCase() !== 'directmessages') files[`${name}/messages.csv`] = csvText(rows);
  }
  return files;
}

// ----- Microsoft Teams -----------------------------------------------------
//
// Read in four shapes:
//   { teams: true, chats: [{ id, topic, chatType, kind, team, column,
//     swimlane, messages: [chatMessage] }] }
//       what the Teams import fetches from Microsoft Graph
//       (models/lib/apiImport/teams.js) and what WeKan exports
//   { value: [chatMessage] } or [chatMessage]
//       a Graph page of one chat's or channel's messages, or the Teams
//       Export API's messages_<user>.json (the messages of every chat, each
//       with its chatId)
//   { conversations: [{ id, displayName, threadProperties, MessageList:
//     [{ id, displayName, originalarrivaltime, messagetype, content, from }] }] }
//       messages.json of the personal "Export your data" (teams.live.com/
//       dataexport, a .tar) - Microsoft does not document this file; it is
//       read as the Skype export it shares its layout with
//
// chatMessage (Graph v1.0): id, replyToId, messageType ('message' - the
// others are system events), createdDateTime, deletedDateTime, subject,
// body { contentType, content }, from { user { id, displayName } },
// chatId, channelIdentity { teamId, channelId }, attachments [{ name,
// contentUrl }], reactions [{ reactionType, user { user { id, displayName } } }]
// and, for a channel message fetched with $expand=replies, replies.
//
// A chat or channel is a card in the list Direct messages (oneOnOne), Groups
// (group), Meetings (meeting) or Channels, in the swimlane of its team; a
// message is a comment. A file attachment is written as its name and link;
// system events and deleted messages are counted, not imported.

const TEAMS_COLUMNS = { oneOnOne: 'Direct messages', group: 'Groups', meeting: 'Meetings', channel: 'Channels' };
const TEAMS_REACTIONS = { like: '👍', heart: '❤️', laugh: '😆', surprised: '😮', sad: '😢', angry: '😡' };
const teamsHtml = value => {
  let out = String(value || '');
  let prev;
  do {
    prev = out;
    out = out.replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi, '');
  } while (out !== prev);
  out = out.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi, '\n')
    .replace(/<attachment\b[^>]*><\/attachment>/gi, '');
  do {
    prev = out;
    out = out.replace(/<[^>]*>/g, '');
  } while (out !== prev);
  return out.replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, '&').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
};
const graphPerson = from => {
  const who = from && (from.user || from.application || from.device);
  return who ? { key: clean(who.id) || clean(who.displayName), name: clean(who.displayName) } : { key: '', name: '' };
};

function teamsMessages(list, counts) {
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    if (!m || typeof m !== 'object') continue;
    if (m.deletedDateTime) { counts.deleted += 1; continue; }
    if (m.messageType && m.messageType !== 'message') { counts.system += 1; continue; }
    const person = graphPerson(m.from);
    const links = (Array.isArray(m.attachments) ? m.attachments : [])
      .filter(a => a && /^https:\/\//i.test(clean(a.contentUrl)))
      .map(a => `${clean(a.name) || 'File'}: ${clean(a.contentUrl)}`);
    const body = m.body && m.body.contentType === 'text' ? clean(m.body.content) : teamsHtml(m.body && m.body.content);
    const text = [clean(m.subject), body, ...links].filter(Boolean).join('\n');
    const reactions = (Array.isArray(m.reactions) ? m.reactions : []).filter(Boolean).map(r => {
      const type = clean(r.reactionType);
      const by = graphPerson(r.user);
      return { emoji: TEAMS_REACTIONS[type] || (/^[a-z]+$/i.test(type) ? '' : type), name: TEAMS_REACTIONS[type] || !/^[a-z]+$/i.test(type) ? '' : type,
        authors: by.key ? [by.key] : [], count: 1 };
    });
    out.push(message(text, person.key, person.name, m.createdDateTime, reactions,
      { ref: clean(m.id), replyTo: clean(m.replyToId) }));
    if (Array.isArray(m.replies)) out.push(...teamsMessages(m.replies.map(reply => ({ ...reply, replyToId: reply.replyToId || m.id })), counts));
  }
  return out;
}

// messages.json of the personal export (the Skype export's layout).
function teamsPersonalChats(conversations, counts) {
  return conversations.filter(c => c && Array.isArray(c.MessageList)).map(c => {
    const messages = [];
    for (const m of c.MessageList) {
      if (!m || typeof m !== 'object') continue;
      const type = clean(m.messagetype);
      if (!/^(Text|RichText(\/Html)?)$/i.test(type)) { counts.system += 1; continue; }
      if (!clean(m.content)) { counts.deleted += 1; continue; }
      messages.push(message(teamsHtml(m.content), clean(m.from), clean(m.displayName) || clean(m.from), m.originalarrivaltime,
        [], { ref: clean(m.id) }));
    }
    const members = (() => {
      try { return JSON.parse((c.threadProperties && c.threadProperties.members) || '[]'); } catch (e) { return []; }
    })();
    return {
      title: clean(c.displayName) || clean(c.threadProperties && c.threadProperties.topic) || clean(c.id),
      column: Array.isArray(members) && members.length > 2 ? TEAMS_COLUMNS.group : TEAMS_COLUMNS.oneOnOne,
      swimlane: 'Teams', messages,
    };
  });
}

export function parseTeamsExport(input, { forSync = false } = {}) {
  let data = input;
  if (typeof data === 'string') {
    try { data = JSON.parse(data.replace(/^﻿/, '')); } catch (e) { throw new Error('Microsoft Teams data is not valid JSON'); }
  }
  const counts = { system: 0, deleted: 0 };
  let chats;
  if (data && data.teams === true && Array.isArray(data.chats)) {
    chats = data.chats.filter(c => c && typeof c === 'object').map(c => ({
      externalId: clean(c.id),
      title: clean(c.topic) || clean(c.displayName) || clean(c.id) || 'Chat',
      description: clean(c.description),
      column: clean(c.column) || TEAMS_COLUMNS[c.kind === 'channel' ? 'channel' : c.chatType] || TEAMS_COLUMNS.group,
      swimlane: clean(c.swimlane) || clean(c.team) || 'Teams',
      messages: teamsMessages(c.messages, counts),
    }));
  } else if (data && Array.isArray(data.conversations)) {
    chats = teamsPersonalChats(data.conversations, counts);
  } else if (Array.isArray(data) || (data && Array.isArray(data.value))) {
    // One page, or the Export API's messages of every chat: grouped by chat.
    const byChat = new Map();
    for (const m of Array.isArray(data) ? data : data.value) {
      if (!m || typeof m !== 'object') continue;
      const channel = m.channelIdentity && clean(m.channelIdentity.channelId);
      const key = clean(m.chatId) || channel || 'chat';
      if (!byChat.has(key)) byChat.set(key, { channel: Boolean(channel), list: [] });
      byChat.get(key).list.push(m);
    }
    chats = [...byChat.entries()].map(([key, { channel, list }]) => ({
      title: clean((list.find(m => clean(m.subject)) || {}).subject) || key,
      column: channel ? TEAMS_COLUMNS.channel : TEAMS_COLUMNS.group,
      swimlane: 'Teams',
      messages: teamsMessages(list, counts),
    }));
  } else {
    throw new Error('Not Microsoft Teams messages: expected Graph chat messages ({ value: [...] }), messages.json of the personal export, or what the Teams import fetched');
  }
  if (!chats.length) throw new Error('Microsoft Teams data has no chats');
  const unsupported = [];
  if (counts.system) unsupported.push({ path: '/messages', reason: `${counts.system} Teams system event(s) (calls, members joining) are not imported` });
  if (counts.deleted) unsupported.push({ path: '/messages', reason: `${counts.deleted} deleted Teams message(s) are not imported` });
  const board = chatBoard(chats.length === 1 ? chats[0].title : 'Imported Microsoft Teams', chats, { unsupported });
  if (forSync) {
    if (data?.teams !== true || !board.tasks.length || board.tasks.some(task => !task.externalId)) {
      throw new Error('Teams did not return a stable conversation identity');
    }
    const graphId = /^[A-Za-z0-9_-]{1,128}$/;
    for (const task of board.tasks) {
      const ids = new Set();
      for (const comment of task.comments) {
        if (!graphId.test(comment.ref || '') || (comment.reply_to && !graphId.test(comment.reply_to))) {
          throw new Error('Teams did not return a stable message identity');
        }
        const id = comment.reply_to ? `${comment.reply_to}:${comment.ref}` : comment.ref;
        if (ids.has(id)) throw new Error('Teams returned a repeated message identity');
        ids.add(id);
        comment.externalId = `teams:${id}`;
      }
    }
  }
  return board;
}

const teamsBody = value => clean(value).split(/\n{2,}/).map(part => `<p>${part.split('\n')
  .map(line => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).join('<br>')}</p>`).join('');

// The board as Teams chats: a card a chat (its description kept beside it),
// its comments the messages, every message a Graph chatMessage - what Teams'
// migration API (POST .../channels/{id}/messages in migration mode) takes,
// and what the Teams import reads back, list and swimlane included.
export function formatTeams(collected = {}) {
  const chats = (collected.items || []).map((item, index) => {
    const at = item.createdAt || new Date(0).toISOString();
    const post = (n, text, author, date) => ({
      id: `${index + 1}.${n}`, messageType: 'message', createdDateTime: date || at,
      from: { user: { id: clean(author) || 'wekan', displayName: clean(author) || 'WeKan' } },
      body: { contentType: 'html', content: teamsBody(text) },
    });
    const messages = [];
    (item.comments || []).forEach((comment, n) => { if (clean(comment.text)) messages.push(post(n + 1, comment.text, comment.author, comment.date)); });
    return { id: `wekan-${index + 1}`, topic: clean(item.title) || 'Chat', chatType: 'group', kind: 'chat',
      description: clean(item.description), column: clean(item.listTitle), swimlane: clean(item.swimlaneTitle), messages };
  });
  return { teams: true, chats };
}
