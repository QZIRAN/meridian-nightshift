import {runHandoff, planAction} from './handoff.mjs'
import {checkMain, projectKey} from './public-gate.mjs'

const plan = await runHandoff(() => checkMain(projectKey), planAction)
console.log(JSON.stringify(plan, null, 2))
if (plan.action !== 'review') process.exitCode = 2
