import {regularFile} from './run-paths.mjs'
import {persistCheckpoint} from './persist.mjs'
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
  fs.mkdirSync(dir, {recursive:true});
  assert.ok(fs.lstatSync(dir).isDirectory(), 'Expected a local job directory');
  const checkpointPath = regularFile(dir,'checkpoint.json',true);
  regularFile(dir,'checkpoint.json.tmp',true);
  let checkpoint = null;
  if (fs.existsSync(checkpointPath)) {
    checkpoint = JSON.parse(fs.readFileSync(checkpointPath,'utf8'));
    assert.deepStrictEqual(checkpoint.state.input, input, 'Input changed from previous checkpoint');
  }

  // An audit checkpoint still has a local output step pending.
  if (checkpoint?.phase === 'finished') {
    assert.deepEqual(checkpoint.nextNodeIds, []);
    assert.equal(checkpoint.state.nodes.done, checkpoint.state.nodes.audit.content);
    return {
      diagnose: checkpoint.state.nodes.diagnose?.content,
      audit: checkpoint.state.nodes.audit?.content
    };
  }

  const {runtime,workflow,agents} = configure(input, onRequest);
  let saveFailure;
  const runner = new AgentWorkflowRunner({ runtime, agents, onEvent: (e) => {
    if (e.kind === 'workflow.checkpointed') {
      // Persist checkpoint and notify onStep after saving
      if (saveFailure) throw saveFailure;
      try {
        persistCheckpoint(checkpointPath, e.checkpoint);
        checkpoint = e.checkpoint;
        onStep(e.checkpoint, e.workflowRunId);
      } catch (error) {
        saveFailure = error;
        throw error;
      }
    }
  }});

  let result;
  try {
    result = checkpoint
      ? await runner.resume(workflow, {input}, {checkpoint})
      : await runner.run(workflow, {input});
  } catch (error) {
    throw saveFailure ?? error;
  }
  // Omega can resolve with a generic failure after a synchronous event error.
  if (saveFailure) throw saveFailure;
  if (result.status !== 'succeeded') throw new Error(result.error?.message ?? 'Workflow failed');

  assert.equal(checkpoint.phase, 'finished');
  assert.deepEqual(checkpoint.nextNodeIds, []);
  assert.equal(checkpoint.state.nodes.done, checkpoint.state.nodes.audit.content);
  return {
    diagnose: checkpoint.state.nodes.diagnose.content,
    audit: checkpoint.state.nodes.audit.content
  };
}

export { runJob };
