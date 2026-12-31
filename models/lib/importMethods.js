// The picker groups the adapters, not the parsers. For example, monday.com
// spreadsheets and saved API JSON must still reach different importers.
import { IMPORT_SOURCES, importSource, isApiImport } from './importSources.js';

// These products' existing translated instructions explain API sign-in.
const apiInstructions = new Set([
  'planka', 'mstodo', 'onenote', 'teams', 'kanbanflow', 'basecamp', 'googletasks', 'googlekeep',
]);

// A picker entry only. Each backup type keeps its own URL and ZIP parser.
export const radicaleTypes = [
  { key: 'sandstormradicalecalendar', name: 'Calendar' },
  { key: 'sandstormradicalecontacts', name: 'Address Book' },
];

const products = new Map([
  ['jirapostgres', 'jira'],
  ['tasksorgcaldav', 'tasksorg'],
  ['wordpressjson', 'wordpress'],
]);
for (const { key } of IMPORT_SOURCES) {
  if (!key.endsWith('api') || !isApiImport(key)) continue;
  const file = key.slice(0, -3);
  if (importSource(file)) products.set(key, file);
}

const alternatives = new Map([...products].map(([key, product]) => [product, key]));

// Use the calendar row for the product's position in the Sandstorm group.
export const isRadicale = key => key === 'sandstormradicale' || radicaleTypes.some(type => type.key === key);
export const importProductKey = key => isRadicale(key) ? radicaleTypes[0].key : products.get(key) || key;

export function importMethods(key) {
  const product = importProductKey(key);
  // Jira has separate Cloud, Data Center and admin-only database controls.
  if (product === 'jira') return null;
  const alternative = alternatives.get(product);
  const api = alternative || product;
  if (!alternative && !isApiImport(api) && !['github', 'trello'].includes(product)) return null;
  const wordpress = product === 'wordpress';
  return {
    product, api,
    instruction: apiInstructions.has(api) ? `import-board-instruction-${api}` : null,
    fileLabel: wordpress ? 'XML' : null,
    apiLabel: wordpress ? 'REST API (.json)' : product === 'tasksorg' ? 'CalDAV' : 'API',
    // Saved JSON returned by the API remains an option under File.
    formats: alternative && !wordpress ? [
      { key: product, name: importSource(product).files.join(', ') },
      { key: alternative, name: 'API (.json)' },
    ] : [],
  };
}
