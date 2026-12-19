import { defineWorkflow, inputStep, outputStep, agentStep } from '@future-agi/omega-core';

export function makeWorkflow(modelId) {
  const agents = [
    {
      id: "diagnose",
      name: "Diagnose Agent",
      model: modelId,
      instructions: "Check a billing report using the observations. Answer only the differing zone and observed date, or NONE for no difference.",
      tools: []
    },
    {
      id: "audit",
      name: "Audit Agent",
      model: modelId,
      instructions: "Validate a timezone report using the observations. Answer only the differing zone and observed date, or NONE for no difference.",
      tools: []
    }
  ];

  const workflow = defineWorkflow({
    id: "meridian",
    name: "Meridian",
    steps: [
      inputStep(),
      agentStep("diagnose", agents[0], {
        input: "From these observations: {{input.facts}}. Copy only the pair with date different from {{input.expected}}, exactly Zone=YYYY-MM-DD or NONE."
      }),
      agentStep("audit", agents[1], {
        input: "Report: {{nodes.diagnose.content}}. Verify using {{input.facts}}. Copy only the pair with date different from {{input.expected}}, exactly Zone=YYYY-MM-DD or NONE."
      }),
      outputStep("done", {
        inputFrom: "nodes.audit.content"
      })
    ]
  }).workflow;

  return { workflow, agents };
}
