// Production source is materialized by `npm run export:live` from the deployed Worker.
// Keeping a stale handwritten bundle here caused production downgrades in the past.
export { default } from './worker.generated.js';
