export function summarize(rows) {
  const jobMap = new Map();
  const cases = [];
  const zones = new Set();

  for (const row of rows) {
    if (row.event === 'probe') {
      jobMap.set(row.job, { job: row.job, answer: row.answer });
    }
  }

  for (const row of rows) {
    if (row.event === 'review') {
      const job = row.job;
      const zone = row.zone;
      const instant = row.instant;
      const truth = row.truth;
      const answer = row.answer;

      const probe = jobMap.get(job);
      if (!probe) throw new Error('Missing diagnosis');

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
