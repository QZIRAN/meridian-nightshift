import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, tool, toolStep, inputStep, outputStep, defineWorkflow } from '@future-agi/omega-core';

export async function repairFlow({collect, draft, replay, checkGate}) {
  let evidence, candidate, checked;
  const tools = new ToolRegistry();
  tools.register(tool({
    name: 'inspect_log',
    description: 'Verify the completed log and choose a reproducible shift',
    inputSchema: {},
    execute: async () => {
      evidence = await collect();
      if (!evidence) throw new Error('No evidence');
      return { ok: true };
    }
  }));

  tools.register(tool({
    name: 'ask_tirion',
    description: 'Ask local Tirion for a narrow change to the sample ledger',
    inputSchema: {},
    execute: async () => {
      candidate = await draft(evidence);
      if (!candidate) throw new Error('No approved draft');
      return { ok: true };
    }
  }));

  tools.register(tool({
    name: 'replay_cases',
    description: 'Compare both ledgers against every verified case',
    inputSchema: {},
    execute: async () => {
      checked = await replay(evidence, candidate);
      if (!checked) throw new Error('Missing comparison');
      return { ok: true };
    }
  }));

  tools.register(tool({
    name: 'quality_gate',
    description: 'Read the public main gate before recommending review',
    inputSchema: {},
    execute: async () => {
      const gate = await checkGate();
      const review = checked.passed === true && gate.releasable === true && gate.status === 'OK';
      return { checked, gate, decision: review ? 'review' : 'hold' };
    }
  }));

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry() });
  const workflow = defineWorkflow({
    id: 'repair',
    name: 'Repair',
    steps: [
      inputStep(),
      toolStep('inspect', 'inspect_log', { arguments: {} }),
      toolStep('draft', 'ask_tirion', { arguments: {} }),
      toolStep('test', 'replay_cases', { arguments: {} }),
      toolStep('quality', 'quality_gate', { arguments: {} }),
      outputStep('done', { inputFrom: 'nodes.quality.content' })
    ]
  }).workflow;

  const runner = new AgentWorkflowRunner({ runtime, agents: [] });
  const result = await runner.run(workflow, { input: {} });

  if (result.status !== 'succeeded') {
    throw new Error('Workflow failed');
  }

  return result.output;
}
