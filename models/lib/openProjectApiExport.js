import { openProjectApiHeaders } from './apiImport/openproject.js';

function exportDay(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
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

  const created = [];
  for (const [index, { cardId, body }] of requests.entries()) {
    let result;
    try {
      result = await request(target, { method: 'POST', headers, body });
    } catch (error) {
      // A transport failure can happen after the work package was created.
      // Return the confirmed progress and never retry a creation automatically.
      const status = Number.isSafeInteger(error?.status) ? error.status : 0;
      const outcome = status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown';
      return { created, stoppedAt: cardId, outcome, status, remaining: requests.length - index - 1 };
    }
    const projectPath = result?._links?.project?.href;
    if (result?._type !== 'WorkPackage' || !Number.isSafeInteger(result.id) || result.id < 1 ||
        (projectPath !== undefined && projectPath !== `/api/v3/projects/${projectId}` &&
          projectPath !== `/api/v3/workspaces/${projectId}`)) {
      return { created, stoppedAt: cardId, outcome: 'unknown', status: 0, remaining: requests.length - index - 1 };
    }
    created.push({ cardId, id: result.id });
  }
  return { created, remaining: 0 };
}
