import { openProjectApiHeaders } from './apiImport/openproject.js';
import { planImportedLinks } from './importedTaskPlan.js';

function exportDay(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
}

function requestFailure(error) {
  const status = Number.isSafeInteger(error?.status) ? error.status : 0;
  return { outcome: status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown', status };
}

async function createRelations(credentials, headers, cards, createdIds, request) {
  const byCard = new Map(cards.map((card, index) => [card.cardId, createdIds.get(index)]));
  const links = new Map();
  let skippedDependencies = 0;
  for (const card of cards) {
    for (const relation of Array.isArray(card.cardDependencies) ? card.cardDependencies : []) {
      let from = byCard.get(card.cardId);
      let to = byCard.get(relation?.cardId);
      let type = relation?.type;
      if (type === 'is-blocked-by' || type === 'is-duplicated-by') {
        [from, to] = [to, from];
        type = type === 'is-blocked-by' ? 'blocks' : 'duplicates';
      }
      if (type === 'related-to') {
        type = 'relates';
        if (from > to) [from, to] = [to, from];
      }
      if (!from || !to || from === to || !['relates', 'blocks', 'duplicates'].includes(type)) {
        skippedDependencies++;
        continue;
      }
      links.set(`${from}:${to}:${type}`, { from, to, type });
    }
  }
  if (!links.size && !skippedDependencies) return {};

  let createdDependencies = 0;
  for (const { from, to, type } of links.values()) {
    let result;
    try {
      result = await request(`${credentials.url}/api/v3/work_packages/${from}/relations`, {
        method: 'POST', headers, body: { type, _links: { to: { href: `/api/v3/work_packages/${to}` } } },
      });
    } catch (error) {
      return { createdDependencies, skippedDependencies,
        dependencyFailure: { ...requestFailure(error), remaining: links.size - createdDependencies - 1 } };
    }
    if (result?._type !== 'Relation' || !Number.isSafeInteger(result.id) || result.id < 1) {
      return { createdDependencies, skippedDependencies,
        dependencyFailure: { ...requestFailure(), remaining: links.size - createdDependencies - 1 } };
    }
    createdDependencies++;
  }
  return { createdDependencies, skippedDependencies };
}

// The selected project comes from the API import client's project listing.
export async function createOpenProjectWorkPackages(credentials, projectId, cards, request) {
  if (typeof projectId !== 'string' || !/^[1-9]\d{0,15}$/.test(projectId)) {
    throw new Error('Invalid OpenProject project ID');
  }
  const headers = openProjectApiHeaders(credentials.token);
  const target = `${credentials.url}/api/v3/projects/${projectId}/work_packages`;
  const requests = cards.map(card => {
    const subject = typeof card.title === 'string' ? card.title.trim() : '';
    if (!subject) throw new Error('Each exported card needs a title');
    const startDate = exportDay(card.startAt);
    const dueDate = exportDay(card.dueAt);
    return {
      cardId: card.cardId,
      body: {
        subject,
        ...(startDate ? { startDate } : {}),
        ...(dueDate ? { dueDate } : {}),
        ...(typeof card.description === 'string' && card.description
          ? { description: { format: 'markdown', raw: card.description } } : {}),
      },
    };
  });

  const { parents, unsupported } = planImportedLinks(cards.map(card => ({ ref: card.cardId, parent_ref: card.parentId })));
  const parentOf = new Map(parents.map(({ index, parent }) => [index, parent]));
  const order = new Set();
  for (const index of requests.keys()) {
    const chain = [];
    for (let cursor = index; cursor !== undefined && !order.has(cursor); cursor = parentOf.get(cursor)) chain.push(cursor);
    for (const ancestor of chain.reverse()) order.add(ancestor);
  }
  const omissions = unsupported.length ? { skippedParents: unsupported.length } : {};
  const created = [];
  const createdIds = new Map();
  for (const [position, index] of [...order].entries()) {
    const { cardId, body } = requests[index];
    const parentId = createdIds.get(parentOf.get(index));
    if (parentId !== undefined) body._links = { parent: { href: `/api/v3/work_packages/${parentId}` } };
    let result;
    try {
      result = await request(target, { method: 'POST', headers, body });
    } catch (error) {
      // A transport failure can happen after the work package was created.
      // Return the confirmed progress and never retry a creation automatically.
      return { created, stoppedAt: cardId, ...requestFailure(error), remaining: requests.length - position - 1, ...omissions };
    }
    const projectPath = result?._links?.project?.href;
    if (result?._type !== 'WorkPackage' || !Number.isSafeInteger(result.id) || result.id < 1 ||
        (projectPath !== undefined && projectPath !== `/api/v3/projects/${projectId}` &&
          projectPath !== `/api/v3/workspaces/${projectId}`)) {
      return { created, stoppedAt: cardId, outcome: 'unknown', status: 0, remaining: requests.length - position - 1, ...omissions };
    }
    created.push({ cardId, id: result.id });
    createdIds.set(index, result.id);
  }
  const relations = await createRelations(credentials, headers, cards, createdIds, request);
  return { created, remaining: 0, ...omissions, ...relations };
}
