import { defineWorkflow, toolStep, inputStep, outputStep, AgentWorkflowRunner, OmegaRuntime, ToolRegistry, ProviderRegistry, tool } from '@future-agi/omega-core';

export async function runHandoff(readGate, makePlan) {
  let gate;
  const tools = new ToolRegistry();

  const readGateTool = tool({
    name: 'read_gate',
    description: 'Awaits the readGate function and returns its result',
    inputSchema: {},
    execute: async () => {
      gate = await readGate();
      return gate;
    }
  });

  const planActionTool = tool({
    name: 'plan_action',
    description: 'Plans actions based on the gate result; throws if gate is missing',
    inputSchema: {},
    execute: async () => {
      if (!gate) {
        throw new Error('Gate is missing');
      }
      const plan = await makePlan(gate);
      return plan;
    }
  });

  tools.register(readGateTool);
  tools.register(planActionTool);

  const runtime = new OmegaRuntime({
    tools,
    providers: new ProviderRegistry()
  });

  const workflow = defineWorkflow({
    id: 'handover',
    name: 'Handover',
    steps: [
      inputStep(),
      toolStep('check', 'read_gate', { arguments: {} }),
      toolStep('plan', 'plan_action', { arguments: {} }),
      outputStep('done', { inputFrom: 'nodes.plan.content' })
    ]
  }).workflow;

  const runner = new AgentWorkflowRunner({ runtime, agents: [] });
  const result = await runner.run(workflow, { input: {} });

  if (result.status === 'succeeded') {
    return result.output;
  } else {
    throw new Error(`Workflow failed: ${result.status}`);
  }
}

export function planAction(gate) {
  if (gate.status === 'ERROR') {
    return {gate, action: 'repair',
      next: 'Inspect failed metrics in Tirion. Check the sampled rules, add regression tests, fix and rescan main.'};
  }
  if (gate.status === 'OK' && gate.releasable === true && gate.analysisId &&
      /^[a-f0-9]{40}$/.test(gate.commit)) {
    return {gate, action: 'review',
      next: 'Confirm the event gate assignment and inspect the overnight evidence before publishing.'};
  }
  return {gate, action: 'hold',
    next: 'Check project access and wait for a matching main analysis. Recheck before publishing.'};
}
