import { AsyncLocalStorage } from 'node:async_hooks';

// Only the server's GitHub fetch job can opt into updating an existing board.
// A pasted export or a client-supplied project name cannot request a merge.
export const githubImportContext = new AsyncLocalStorage();
