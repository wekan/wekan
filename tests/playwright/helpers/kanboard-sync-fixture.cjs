'use strict';

const { createServer } = require('node:http');
const { listenReachable } = require('./reachable-server.cjs');

const columns = [{ id: '20', title: 'Review', project_id: '8' }, { id: '21', title: 'Ready', project_id: '8' }];
const tasks = [
  { id: '30', project_id: '8', column_id: '20', swimlane_id: '1', title: 'Review one', is_active: '1' },
  { id: '31', project_id: '8', column_id: '20', swimlane_id: '2', title: 'Review two', is_active: '1' },
  { id: '32', project_id: '8', column_id: '21', swimlane_id: '1', title: 'Ready now', is_active: '1' },
];

async function kanboardSyncFixture() {
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url !== '/jsonrpc.php') return response.writeHead(404).end();
    if (request.headers.authorization !== 'Basic ' + Buffer.from('operator:fixture').toString('base64')) {
      return response.writeHead(401).end();
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { method, params, id } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const project = { id: '8', name: 'Release project' };
    const results = {
      getMyProjects: [project],
      getProjectById: project,
      getColumns: columns,
      getAllCategories: [], getTaskTags: {}, getTaskMetadata: {}, getAllTaskFiles: [],
      getAllSubtasks: [], getAllComments: [], getAllTaskLinks: [], getAllExternalTaskLinks: [],
      getAllSwimlanes: [{ id: '1', name: 'Default' }, { id: '2', name: 'Operations' }],
      getAllTasks: params?.status_id === 1 ? tasks : [],
    };
    if (!Object.hasOwn(results, method) ||
        (method !== 'getMyProjects' && params?.project_id !== 8 && !tasks.some(task => Number(task.id) === params?.task_id))) return response.writeHead(400).end();
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ jsonrpc: '2.0', id, result: results[method] }));
  });
  const url = await listenReachable(server);
  return { url, columns, tasks, close: () => new Promise(resolve => server.close(resolve)) };
}

module.exports = { kanboardSyncFixture };
