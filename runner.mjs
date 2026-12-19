import fs from 'node:fs';
import assert from 'node:assert/strict';
import {makeWorkflow} from './flow.mjs';
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ChatCompletionsCompatibleProvider } from '@future-agi/omega-core';

function configure(input, onRequest) {
  const choices = ['NONE', ...input.facts.split(', ').filter(fact=>!fact.startsWith('UTC='))];
  const grammar = 'root ::= ' + choices.map(value => JSON.stringify(value)).join(' | ');
  const model = new ChatCompletionsCompatibleProvider({
    id: 'local',
    model: 'coder',
    baseUrl: process.env.MERIDIAN_MODEL_PORT === '9932' ? 'http://127.0.0.1:9932/v1' : 'http://127.0.0.1:9931/v1',
    timeoutMs: 120000,
    defaultMaxOutputTokens: 64,
    fetch(url, options) {
      const body = JSON.parse(options.body);
      onRequest(body.messages);
      return fetch(url, {...options, body: JSON.stringify({...body, grammar, temperature: 0})});
    }
  });

  const { workflow, agents } = makeWorkflow(model.id);
  const runtime = new OmegaRuntime({
    providers: new ProviderRegistry().register(model)
  });

  return {runtime, workflow, agents};
}

async function runJob(dir, input, onStep = () => {}, onRequest = () => {}) {
  const checkpointPath = `${dir}/checkpoint.json`;

  fs.mkdirSync(dir, {recursive:true});
  let checkpoint = null;
  if (fs.existsSync(checkpointPath)) {
    checkpoint = JSON.parse(fs.readFileSync(checkpointPath,'utf8'));
    assert.deepStrictEqual(checkpoint.state.input, input, 'Input changed from previous checkpoint');
  }

  // If audit exists in checkpoint, return it without calling model
  if (checkpoint && checkpoint.state?.nodes?.audit) {
    return {
      diagnose: checkpoint.state.nodes.diagnose?.content,
      audit: checkpoint.state.nodes.audit?.content
    };
  }

  const {runtime,workflow,agents} = configure(input, onRequest);
  const runner = new AgentWorkflowRunner({ runtime, agents, onEvent: (e) => {
    if (e.kind === 'workflow.checkpointed') {
      // Persist checkpoint and notify onStep after saving
      const tmp = checkpointPath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(e.checkpoint), {flush:true});
      fs.renameSync(tmp, checkpointPath);
      checkpoint = e.checkpoint;
      onStep(e.checkpoint, e.workflowRunId);
    }
  }});

  const result = checkpoint
    ? await runner.resume(workflow, {input}, {checkpoint})
    : await runner.run(workflow, {input});
  if (result.status !== 'succeeded') throw new Error(result.error?.message ?? 'Workflow failed');

  // Return diagnose and audit content
  return {
    diagnose: checkpoint.state.nodes.diagnose.content,
    audit: checkpoint.state.nodes.audit.content
  };
}

export { runJob };
