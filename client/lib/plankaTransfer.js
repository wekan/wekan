import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import { ReactiveVar } from 'meteor/reactive-var';

export const plankaProgress = new ReactiveVar(null);
const { resumableApiImport, apiImportService } = require('/models/lib/apiImportServices');
let current;

export function startPlankaTransfer(service) {
  if (service !== 'hackernews' && service !== 'kanboard' && !resumableApiImport(service)) return;
  if (current) throw new Meteor.Error('import-in-progress');
  const id = Random.id();
  let pending = false;
  const timer = Meteor.setInterval(async () => {
    if (pending || !Meteor.status().connected) return;
    pending = true;
    try { await controlPlankaTransfer('status'); }
    finally { pending = false; }
  }, 1000);
  current = { id, service, finish() {
    Meteor.clearInterval(timer);
    if (current?.id !== id) return;
    current = null;
    plankaProgress.set(null);
  } };
  plankaProgress.set({ name: apiImportService(service)?.name || 'Hacker News', kanboard: service === 'kanboard' });
  return current;
}

export async function controlPlankaTransfer(action) {
  const operation = current;
  if (!operation) return;
  try {
    const kanboard = operation.service === 'kanboard';
    const method = kanboard ? 'kanboardImportControl' : 'plankaTransferControl';
    const status = await Meteor.applyAsync(method, [operation.id, action], { noRetry: true, returnServerResultPromise: true });
    if (current === operation && status) plankaProgress.set({ ...status, name: apiImportService(operation.service)?.name || 'Hacker News', kanboard });
  } catch {
    // Poll again after the browser reconnects.
  }
}
