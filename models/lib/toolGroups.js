'use strict';
// The groups the Import page and the Export menu show the other tools under
// (2026-11-20: asked so a list of some sixty tools reads by kind, the way
// docs/Features/Board-Sidebar/Board-Settings/Import-Export/External-Tools.md
// groups them). One table for both sides, so a tool is in the same group
// whether it is read or written. Pure CommonJS: tests/toolGroups.test.cjs.
//
// A company with MORE than one product here gets a group of its own, headed
// by the company's name, and its products are shown without that name in
// front of them: under "Microsoft" it is Planner, To Do, Lists, Excel, ...,
// not "Microsoft Planner". A company with one product stays in the group of
// its kind. The heading is the company's name, so it is not translated.

const TOOL_GROUPS = [
  { group: 'wekan', labelKey: null }, // WeKan's own: headed by the product name
  { group: '37signals', label: '37signals' },
  { group: 'atlassian', label: 'Atlassian' },
  { group: 'google', label: 'Google' },
  { group: 'microsoft', label: 'Microsoft' },
  // Not a company, but the same: a platform whose apps are listed under it.
  { group: 'sandstorm', label: 'Sandstorm' },
  { group: 'kanban', labelKey: 'tool-group-kanban' },
  { group: 'issues', labelKey: 'tool-group-issues' },
  { group: 'tasks', labelKey: 'tool-group-tasks' },
  { group: 'spreadsheets', labelKey: 'tool-group-spreadsheets' },
  { group: 'text', labelKey: 'tool-group-text' },
  { group: 'messages', labelKey: 'tool-group-messages' },
  // Websites and CMSes, read into a board and written from one
  // (docs/Features/Board-Sidebar/Board-Settings/Import-Export/Website/README.md).
  { group: 'website', labelKey: 'tool-group-website' },
];

const MEMBERS = {
  wekan: ['wekan', 'json', 'json-no-attachments', 'json-no-archive', 'zip'],
  '37signals': ['basecamp', 'fizzy', 'fizzyapi'],
  atlassian: ['confluence', 'trello', 'trello-api', 'trellozip', 'jira', 'jirapostgres', 'jiraxml', 'jirahtml', 'jiraword',
    'jirarss', 'jiracommentrss'],
  google: ['googletakeout', 'googletasks', 'googlekeep'],
  microsoft: ['planner', 'plannerapi', 'mstodo', 'azuredevops', 'azuredevopsapi', 'mslists', 'mslistsapi', 'msproject', 'outlook', 'teams', 'onenote', 'excel', 'github'],
  sandstorm: ['sandstormwekan', 'sandstormprioritize', 'sandstormyatl', 'sandstormmutodo', 'sandstormsandchat', 'sandstormethercalc', 'sandstormradicalecalendar', 'sandstormradicalecontacts', 'sandstormdavros', 'sandstormhackercms', 'sandstormgogs', 'sandstormwordpress'],
  kanban: ['whiteboard', 'applefreeform', 'kanboard', 'deck', 'openproject', 'asana', 'zenkit', 'monday', 'mondayapi', 'wrike', 'wrikeapi',
    'wrikeworkflow', 'teamwork', 'teamworkapi', 'businessmap', 'businessmapapi', 'clickup', 'clickupapi', 'notion', 'notionapi', 'plane', 'planeapi', 'taiga', 'focalboard', 'focalboardapi', 'nullboard', 'kanri',
    'obsidian', 'meistertask', 'meistertaskapi', 'quire', 'quireapi', 'planka', 'kanbanflow'],
  issues: ['gitlab', 'gitea', 'forgejo', 'redmine', 'redmineapi', 'linear', 'linearapi', 'youtrackapi', 'pivotal'],
  tasks: ['todoist', 'todoistapi', 'ticktick', 'ticktickapi', 'tasksorg', 'tasksorgcaldav', 'superproductivity', 'todotxt', 'taskwarrior', 'vikunja', 'vikunjaapi'],
  spreadsheets: ['csv'],
  text: ['markdown', 'leo', 'opml', 'orgmode'],
  messages: ['mail', 'mbox', 'ical', 'slack', 'mattermost', 'telegram', 'whatsapp', 'discord', 'rocketchat', 'evernote', 'enex'],
  // Sandstorm's WordPress and Hacker CMS stay under Sandstorm, by the rule
  // above: a platform's apps are listed under it.
  website: ['rss', 'hackernews', 'lunduke', 'wordpress', 'wordpressjson', 'ghost', 'blogger', 'markdownsite', 'htmlsite', 'substack'],
};
const GROUP_OF = new Map(Object.entries(MEMBERS).flatMap(([group, keys]) => keys.map(key => [key, group])));
const INDEX = new Map(TOOL_GROUPS.map((g, i) => [g.group, i]));

// The group of a tool key; a key no group names is in Kanban and project tools.
const toolGroupOf = key => GROUP_OF.get(key) || 'kanban';

// A product's name without its company's name in front, under that company's
// heading: "Microsoft Planner" -> "Planner". Anything else is left as it is.
function withoutCompany(text, company) {
  if (typeof text !== 'string' || !company) return text;
  const prefix = `${company} `;
  return text.startsWith(prefix) && text.length > prefix.length ? text.slice(prefix.length) : text;
}

// Keep the caller's order within each group unless it supplies a name
// comparator. Sort on the displayed names before assigning group headings.
function groupTools(items, compareNames) {
  const sorted = (items || []).map(item => {
    const index = INDEX.get(toolGroupOf(item.key));
    const { label } = TOOL_GROUPS[index];
    const tool = { ...item };
    if (label) {
      if ('name' in tool) tool.name = withoutCompany(tool.name, label);
      if ('label' in tool) tool.label = withoutCompany(tool.label, label);
    }
    return { tool, index };
  }).sort((a, b) => a.index - b.index || (compareNames ? compareNames(a.tool.name, b.tool.name) : 0));
  return sorted.map(({ tool, index }, n) => {
    const start = n === 0 || sorted[n - 1].index !== index;
    const def = TOOL_GROUPS[index];
    return {
      ...tool,
      group: def.group,
      groupStart: start,
      groupLabelKey: start ? def.labelKey || null : null,
      groupLabel: start ? def.label || null : null,
    };
  });
}

module.exports = { TOOL_GROUPS, MEMBERS, toolGroupOf, groupTools, withoutCompany };
