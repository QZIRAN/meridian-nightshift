import { observe } from './observe.mjs';
import { runJob } from './runner.mjs';
import { join } from 'node:path';

export async function processJob(root, job, log) {
  const { id, instant, zone } = job;
  const { input, truth } = observe(instant, zone);

  const seenNodes = new Set();
  const result = await runJob(join(root, id), input, (checkpoint, workflowRunId) => {
    const nodes = checkpoint.state.nodes;

    // Log diagnose nodes (before audit)
    for (const node of nodes.diagnose ? [nodes.diagnose] : []) {
      if (!seenNodes.has(node.id)) {
        seenNodes.add(node.id);
        log('probe', {
          job: job.id,
          zone: job.zone,
          instant: job.instant,
          agent: node.agentId,
          artifact: node.id,
          trace: node.traceId,
          answer: node.content,
          workflowRunId
        });
      }
    }

    // Log audit node
    if (nodes.audit && !seenNodes.has(nodes.audit.id)) {
      seenNodes.add(nodes.audit.id);
      const auditNode = nodes.audit;
      log('review', {
        job: job.id,
        zone: job.zone,
        instant: job.instant,
        agent: auditNode.agentId,
        artifact: auditNode.id,
        trace: auditNode.traceId,
        answer: auditNode.content,
        workflowRunId,
        input: nodes.diagnose.id,
        truth: truth
      });
    }
  });

  return {
    job,
    truth,
    diagnose: result.diagnose,
    audit: result.audit,
    drift: truth !== 'NONE',
    verified: result.diagnose === truth && result.audit === truth
  };
}
