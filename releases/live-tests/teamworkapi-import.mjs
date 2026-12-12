#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { fetch as fetchProject, fetchForSync, list, listSyncTeamworkTaskLists } from '../../models/lib/apiImport/teamworkapi.js';
import { parseTeamworkApi, teamworkId } from '../../models/lib/teamworkApiFormat.js';

async function request(url, options) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Teamwork returned a failed response.');
  return response.json();
}

export default async function run({ log = console.log } = {}) {
  const url = process.env.WEKAN_LIVE_TEAMWORK_URL?.trim();
  const token = process.env.WEKAN_LIVE_TEAMWORK_TOKEN?.trim();
  const id = process.env.WEKAN_LIVE_TEAMWORK_PROJECT?.trim();
  if (!url || !token || !id) {
    log('SKIP teamworkapi-import: set WEKAN_LIVE_TEAMWORK_URL, WEKAN_LIVE_TEAMWORK_TOKEN and WEKAN_LIVE_TEAMWORK_PROJECT');
    return 'skipped';
  }
  if (!teamworkId(id)) throw new Error('Set WEKAN_LIVE_TEAMWORK_PROJECT to a numeric project ID.');
  const credentials = { url, token };
  const read = promise => promise.catch(() => {
    throw new Error('Teamwork could not read the configured project. Check the site URL and API key access.');
  });
  const projects = await read(list(credentials, request));
  if (!projects.some(project => project.id === id)) throw new Error('Teamwork discovery did not return the configured project.');
  const snapshot = await read(fetchProject(credentials, id, request, ['people', 'subtasks']));
  const parsed = parseTeamworkApi(snapshot, ['people', 'subtasks']);
  const taskIds = new Set(parsed.tasks.map(task => task.externalId));
  if (!parsed.tasks.some(task => taskIds.has(task.parent_ref)) ||
      !parsed.tasks.some(task => Object.keys(task.assigneeNames || {}).length)) {
    throw new Error('Use a project containing a named assignee and a subtask with a visible parent.');
  }
  const taskLists = new Map();
  for (const task of snapshot.tasks) {
    const key = teamworkId(task.tasklistId);
    if (!taskLists.has(key)) taskLists.set(key, new Set());
    taskLists.get(key).add(teamworkId(task.id));
  }
  const populatedNames = new Map();
  for (const taskList of snapshot.tasklists) {
    const key = teamworkId(taskList.id);
    if (!taskLists.has(key)) continue;
    if (!populatedNames.has(taskList.name)) populatedNames.set(taskList.name, []);
    populatedNames.get(taskList.name).push(key);
  }
  const duplicate = [...populatedNames.values()].find(ids => ids.length >= 2);
  if (!duplicate) throw new Error('Use a project with at least two populated task lists sharing a name.');
  const choices = new Map((await read(listSyncTeamworkTaskLists(credentials, id, request)))
    .map(choice => [choice.id, choice.name]));
  const targets = duplicate.slice(0, 2).map(key => id + '/' + key);
  if (targets.some(target => !choices.has(target)) || choices.get(targets[0]) === choices.get(targets[1])) {
    throw new Error('The task-list lookup did not distinguish two lists sharing a name.');
  }
  let resolvedAssignee = false;
  for (const key of duplicate.slice(0, 2)) {
    const scoped = await read(fetchForSync(credentials, id + '/' + key, request, ['teamworkPeople', 'subtasks']));
    const expected = taskLists.get(key);
    if (scoped.tasks.length !== expected.size || scoped.tasks.some(task => !expected.has(teamworkId(task.id)))) {
      throw new Error('A scoped read returned different tasks from the project read. Retry with a stable project.');
    }
    resolvedAssignee ||= [...scoped.memberSnapshots.values()].some(member => member.complete && member.emails.length);
  }
  if (!resolvedAssignee) throw new Error('Use a project with an assignee whose email is visible in one of the tested lists.');
  log('PASS teamworkapi-import: verified subtasks, assignee data and distinct same-name task-list reads');
  return 'passed';
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  run().then(result => { process.exitCode = result === 'skipped' ? 2 : 0; }, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
