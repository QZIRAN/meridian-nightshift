import {jobPairs} from './pairs.mjs'
export function summarize(rows) {
  const cases = [];
  const zones = new Set();

  for (const [probe,row] of jobPairs(rows)) {
    const job = row.job;
    const zone = row.zone;
    const instant = row.instant;
    const truth = row.truth;
    const answer = row.answer;

    const utc = instant.slice(0, 10);
    const local = truth === 'NONE' ? utc : truth.slice(truth.indexOf('=')+1);
    const diagnosis = probe.answer;
    const review = answer;
    const truthValue = truth;

    const caseObj = {
      job,
      zone,
      instant,
      utc,
      local,
      diagnosis,
      review,
      truth: truthValue
    };

    cases.push(caseObj);
    zones.add(zone);
  }

  const previous = cases.filter(c => c.local < c.utc).length;
  const same = cases.filter(c => c.local === c.utc).length;
  const next = cases.filter(c => c.local > c.utc).length;
  const corrected = cases.filter(c => c.diagnosis !== c.truth && c.review === c.truth).length;
  const misses = cases.filter(c => c.review !== c.truth).length;

  return {
    previous,
    same,
    next,
    corrected,
    misses,
    zones: zones.size,
    cases
  };
}
