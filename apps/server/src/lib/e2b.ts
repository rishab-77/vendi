// E2B 2.66 defaults to CommonJS, which tries to require ESM-only Chalk.
// Keep one native ESM entry for both sandbox creation and instanceof checks.
export { Sandbox, CommandExitError, NotFoundError } from 'e2b/dist/index.mjs';
