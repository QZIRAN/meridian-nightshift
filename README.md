# Meridian

A billing date can change when the same JavaScript runs in a different time zone. Meridian finds the exact instant, machine zone and calendar day that reproduce the error, then checks an AI diagnosis against the actual program.

The included sample ledger intentionally uses local date accessors despite a UTC billing contract. The audit does not edit a live billing system. For example, 1 March 2026 at 00:01 UTC is still 28 February in Los Angeles.

## Night Shift evidence

[Play or download the 2:27 demo](https://raw.githubusercontent.com/QZIRAN/meridian-nightshift/main/evidence/demo.mp4) · [Download the offline report](https://github.com/QZIRAN/meridian-nightshift/raw/refs/heads/main/evidence/night.html) · [Overnight log](https://raw.githubusercontent.com/QZIRAN/meridian-nightshift/main/runs/night-NNufDc/events.ndjson) · [Crash log](runs/cut-FMJx1U/events.ndjson) · [Checksums](evidence/SHA256SUMS)

**6 h 05 m 05.062 s, 5,055 cases, 418 time zones.** A single uninterrupted run of [1302b5e](https://github.com/QZIRAN/meridian-nightshift/commit/1302b5e90bbbf59621d3637a608b1ac081edf050) started on December 19, 2026 at 15:20:58.510 UTC and finished at 21:26:03.572 UTC. The process exited with code 0. All 10,112 events and 5,055 local checkpoints were checked. The largest gap between events was 6.388 seconds. The checkpoints remain private. An earlier attempt stopped after about 44 minutes during checkpoint completion. None of its time or work counts toward this run.

| Sample ledger outcome | Cases |
|---|---:|
| Previous day | 646 |
| Same day | 3,381 |
| Next day | 1,028 |

**Two reviewer errors remain visible.** Open [night.html](evidence/night.html) locally and choose **Needs review**. At 2026-01-01T00:01:00Z, Pacific/Pago_Pago (030502) and Atlantic/Bermuda (030388) were still on December 31. Diagnosis got both right. Review changed both to NONE. The independent calendar check caught the two misses. Fixing the sample ledger does not fix those model errors.

### Recheck the evidence without a model

Run these from the repository root with Node.js 24.22.3 and ICU 78.3 for the original calendar data. [d733494](https://github.com/QZIRAN/meridian-nightshift/commit/d733494f3d80b95bba236cca55454ad0b23a8a7c) supplied the verifier, report renderer and comparison code. This evidence update leaves that code unchanged.

    node verify.mjs runs/night-NNufDc/events.ndjson
    node report.mjs runs/night-NNufDc/events.ndjson runs/reproduced.html
    node replay.mjs 2026-01-01T00:01:00Z Pacific/Pago_Pago
    node replay.mjs 2026-01-01T00:01:00Z Atlantic/Bermuda
    node compare.mjs runs/night-NNufDc/events.ndjson evidence/comparison

Use a new report filename on repeat runs. The two .mjs files under evidence/comparison are sample snapshots for offline comparison only. They do not replace the root ledger or participate in the live agents. A separate eight-case trial sent the Tokyo year boundary to Tirion through Omega. Its validated UTC candidate fixed all 1,674 date shifts and preserved all 3,381 controls when replayed against the full night. The original answers are unchanged.

**Quality gate unverified.** At recording time, SonarCloud returned HTTP 404 for the default project key on public main. On December 22, 2026 the first main analysis of fa45bee returned NONE (not computed). No passing event gate or candidate analysis is claimed. The workflow returned hold and the proposed fix was not applied to the sample application.

### Demo guide

- **0:00** Tirion Build drafts the example selector. Codex adds the missing return and runs regression tests.
- **0:31** A separate forced stop interrupts the reviewer after the diagnosis was saved. The next process resumes only the review, then another reopens the result. Model requests per process were 2, 1 and 0. This recording preceded [17873a7](https://github.com/QZIRAN/meridian-nightshift/commit/17873a7cf974e961ed48d19e07d5ec7e4cbc7142).
- **1:01** Post-run verification and both New Year replays. **1:20** The offline report shows each reviewer mistake.
- **1:43** The separate Tirion trial shows public main at 4263a5f. **2:01** Full replay and a fresh gate lookup at d733494.

The terminal and offline Edge recordings use automated input. The Tirion segment runs at 12x and idle waits are shortened where labeled. The crash test runs in real time. The video shows verification of the full run. The unaltered journal supplies its timestamps.

## Reproduce locally

Use Node.js 22.18+ and npm. Tested with Node.js 24.22.3, Omega 1.5.0 and llama.cpp b13513. No hosted model key is needed. Install the dependencies from the lock file.

    npm ci --ignore-scripts
    npm test

For live runs, download [Qwen3 4B Instruct 2507 Q4_K_M](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/a06e946bb6b655725eafa393f4a9745d460374c9) separately. The tested GGUF has SHA-256 digest 3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597. In a separate terminal start [llama.cpp](https://github.com/ggml-org/llama.cpp/releases/tag/b13513) with the path to that file.

    llama-server -m Qwen3-4B-Instruct-2507-Q4_K_M.gguf -a coder --host 127.0.0.1 --port 9931 -c 10240 -ctk q8_0 -ctv q8_0 -fa on -np 1 -t 4 --jinja

To isolate tests from a live shift, start a second llama.cpp instance on port 9932 and set MERIDIAN_MODEL_PORT=9932 only in the test shell. The default remains 9931.

Run the following from the repository root. Each command creates a fresh directory under runs/. Keep this directory private until you have reviewed it.

    npm run cut
    npm run trial
    node verify.mjs runs/trial-REPLACE/events.ndjson --trial

The cut test launches a child process and kills it after the HTTP client begins sending the audit request. A second process resumes the Omega checkpoint. A third reads the completed result. The test checks the review input, model outputs, changed-input rejection and request counts of 2, 1 and 0. The interrupted request may still consume inference time. Already checkpointed work must survive.

## Unattended audit

Use a clean Git checkout with the model server running. Allow at least 6 hours 5 minutes, plus time for the last job. Keep the machine awake. Use a separate checkout for development.

    npm run night
    node verify.mjs runs/night-REPLACE/events.ndjson

Each case runs the sample in two separate Node processes, one in UTC and one in an IANA time zone. Omega sends the observed pairs to a diagnosis agent and passes its response to a review agent. Both can choose the observed local pair or NONE. UTC is the reference. The model never receives the answer key. A deterministic check records disagreements even if both agents make the same mistake. A separate verifier uses Intl to check recorded results, including control cases.

For a local evidence check, keep the finished job folders alongside the log. Run the following on the same Node and ICU versions that generated the schedule. Add --trial for an eight-case run.

    node reconcile.mjs runs/night-REPLACE

This read-only check verifies the event log first. It compares each scheduled case with its final Omega checkpoint, including the two agent outputs, traces, review input, result and step times. agentMs sums the two agent step durations across jobs. It is distinct from elapsedMs, the wall duration measured by the monotonic timer. Keep checkpoints private because they include prompts and internal session IDs.

The schedule mixes month boundaries, noon controls and leap years. A timed run covers a prefix of the schedule. A failed job must not be counted as a finished shift. A resumed short job and a continuous shift are separate tests. The logs provide evidence for human review, not proof that nobody intervened.

## Read the handover

Generate an offline HTML report from a completed log. Use a new output filename each time. For a trial, append the explicit trial flag. The report rejects incomplete input and keeps a trial label on short runs.

    node report.mjs runs/night-REPLACE/events.ndjson runs/handover.html
    node report.mjs runs/trial-REPLACE/events.ndjson runs/preview.html --trial

Select a zone in the case ledger to inspect both agent answers, the independent calendar check and a replay command. Search the entire log by zone, date or job ID. Combine words with spaces and use the filter to narrow the results. The offline page shows up to 40 matches at a time. Printing captures the current page. "Corrected" means the review agent caught a bad diagnosis. "Needs review" means its own answer failed independent replay. A correct diagnosis can still identify a real ledger defect. The report prioritizes a year boundary, then a month boundary, then another date mismatch. Reproduce one case without a model by passing a UTC instant and an IANA zone.

    node replay.mjs 2026-03-01T00:01:00Z America/Los_Angeles

## Ask Tirion for a candidate

Use a completed log. The repair workflow is separate from the overnight audit. Install Tirion CLI (tested with 0.5.0.983) on PATH or set MERIDIAN_TIRION to its executable path. The worker uses an isolated local profile with no API key. Start llama.cpp with the model above, alias coder and port 9933 for this worker. Keep other active inference ports reserved.

    node repair.mjs runs/trial-REPLACE/events.ndjson --trial
    node repair.mjs runs/night-REPLACE/events.ndjson

Omega verifies the evidence, selects a date shift confirmed by the reviewer and independent replay, and calls Tirion Build for one narrow edit. It sends the sample code and the observed dates, zone and instant. The CLI is offline with tools denied. The worker accepts only the three UTC getter changes, allowing three specific spacing variations. Replay uses the validated reconstruction of the sample. The sample ledger in the source tree stays unchanged.

For an accepted candidate, Omega groups all cases by host zone, runs the two implementations side by side and checks that the original observation is reproducible and the proposed day matches UTC. It then reads the SonarCloud gate for public main. A missing gate or failed comparison keeps the result on hold (exit 2). Missing evidence, an unavailable worker or a rejected draft stops the workflow (exit 1). A successful comparison and green main permit human review only (exit 0).

The private comparison.json records the log digest, local results and main gate snapshot. To repeat the comparison without a model or network, use the finished log and the candidate directory printed by the worker. Add --trial for a trial log.

    node compare.mjs runs/night-REPLACE/events.ndjson runs/repair-REPLACE

The Omega SDK can warn about the absence of a durable tool journal. The proposal is a one-shot workflow with no resume command. Each explicit invocation starts a new private folder and may invoke Tirion again. The diagnosis and audit agents have their own durable checkpoints.

The local candidate under runs/ has no SonarCloud analysis of its own. Review the diff and require a fresh scan of the proposed revision before merging. This command cannot commit, merge or change the gate. Keep the worker folder private.

## Quality handoff

Run npm run handoff with Git on PATH and public network access. Omega reads a single gate snapshot, then recommends an action. Both tools are read-only and safe to repeat. The SDK may warn about the absence of a durable tool journal here. This one-shot workflow is separate from the checkpointed overnight run.

- **hold** (exit 2) when the latest public main analysis is missing, stale or inconsistent. The default SonarCloud EU project key is QZIRAN_meridian-nightshift. Set SONAR_PROJECT_KEY only to the actual project key if different.
- **repair** (exit 2) on a failing gate. Take the failed metrics and rule counts into Tirion. Counts sample up to 20 open issues on main, which may have changed since analysis. Issue descriptions stay out of the plan.
- **review** (exit 0) requires a matching analysis revision, OK conditions and a second Git check for a moving branch. Confirm the assigned event gate in SonarCloud. The command cannot certify event enrollment, merge code or submit a project.

For the underlying snapshot alone, run npm run gate. Neither command uses a Sonar token.

## Development disclosure

Built during WeMakeDevs Night Shift. Tirion CLI in Build mode with a local Qwen model generated the initial comparison and validation modules, both Omega agents and their workflow, the checkpoint runner, case generator, per-job logging code, night loop, report summarizer, example selection function, Sonar status reader, Omega quality handoff, checkpoint comparison and four-step repair workflow. Tirion ran offline and returned code blocks. OpenAI Codex supplied prompts, extracted the code, built the sample, integration tests and evidence checks, and corrected issues including UTC parsing, agent handoff, structured output, atomic writes, time units and resume logic. Codex implemented the schedule interleaving, journal, duration check, verification CLI, offline HTML with paginated case inspection, and replay command. Codex corrected the summary to compare each observed day with its own UTC date, fixed a missing early return in example selection and added a second local port for isolated testing. Codex also added unique job checks, wired the public APIs, rejected unknown gate results and corrected duplicate gate reads, tightened timeline validation, integrated checkpoint reconciliation and added bounded retries for a locked checkpoint destination. In the repair workflow, the initial Tirion scaffold had placeholder tool results. Codex replaced those with real callbacks, implemented the local CLI adapter, restricted the accepted edit and added the per-zone comparison and receipt. The crash experiment was informed by [Omega cookbook example 39](https://github.com/future-agi/omega/tree/main/examples/cookbook/39-crash-safe-workflow).

MIT covers this repository. Model weights, inference software and npm packages are separately distributed under their own licenses.

### Post-run review

Codex updated the gate checks, local run selection, crash-test transport and offline report after capture. The report was regenerated from the original journal with content hashes for its CSS and script. The recorded run, crash journal and video are unchanged. Any new revision needs its own cloud result.

Run verify, audit and reconcile from the directory containing runs/. Use runs/night-XXXXXX/events.ndjson for audit or verify and its parent for reconcile. Replace XXXXXX with the exact six-character run suffix. For verify and reconcile on a trial, use trial-XXXXXX and append --trial. Keep each run in a private, trusted directory with regular files and no links.
