import {failureDetails} from './persist.mjs'
import { schedule } from './schedule.mjs';
import { processJob } from './process-job.mjs';
import { startRun } from './journal.mjs';

import {finished} from './duration.mjs';

const mode = process.argv[2];
if (process.argv.length !== 3 || !['--trial','--night'].includes(mode)) {
  throw new Error('Pass either --trial or --night');
}
const {root, log, elapsed} = startRun(mode);
let completed = 0;
let drift = 0;
let disagreements = 0;

log('start', { mode });

const jobIterator = schedule();

for (const job of jobIterator) {
  try {
    const result = await processJob(root, job, log);
    completed++;
    if (result.drift) drift++;
    if (!result.verified) disagreements++;

    if (mode === '--trial' || completed % 25 === 0) {
      console.log({completed, drift, disagreements, elapsedMs:elapsed()});
    }
    if (finished(mode, completed, elapsed())) break;
  } catch (error) {
    const failure = { job: job.id, code: 'JOB_FAILED', ...failureDetails(error) };
    console.error(failure);
    log('error', failure);
    process.exit(1);
  }
}

if (!finished(mode,completed,elapsed())) {
  log('error',{code:'SCHEDULE_EXHAUSTED'});
  process.exit(1);
}
log('finish',{completed,drift,disagreements});
console.log({root,completed,drift,disagreements});
