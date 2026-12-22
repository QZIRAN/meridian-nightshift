import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {verify} from './verify.mjs'
import {summarize} from './summarize.mjs'
import {chooseWitness} from './witness.mjs'

const asset=name=>readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r\n','\n')
const css=asset('report.css')
const digest=text=>`'sha256-${createHash('sha256').update(text).digest('base64')}'`
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const clock=ms=>[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')
const date=iso=>escape(iso.slice(0,19).replace('T',' '))+' UTC'

function status(c){
  if(c.review!==c.truth)return 'Needs review'
  if(c.diagnosis!==c.truth)return 'Corrected'
  return 'Agreed'
}
function describe(c){
  let direction='Same'
  if(c.local!==c.utc)direction=c.local<c.utc?'Previous':'Next'
  return {...c,direction,verdict:status(c)}
}

function row(c){
  const {direction,verdict}=c
  const label=verdict==='Agreed'?'good':'bad'
  return `<tr data-dir="${direction}" data-status="${verdict}"><td><button type="button" class="inspect" aria-haspopup="dialog">${escape(c.zone)}</button></td><td>${date(c.instant)}</td><td>${escape(c.local)}</td><td>${direction}</td><td class="${label}">${verdict}</td><td><code>${escape(c.job)}</code></td></tr>`
}

function example(c){
  if(!c)return '<p>No date shift was observed in this sample.</p>'
  return `<div class="case"><span class="kicker">Reproduce · job ${escape(c.job)}</span>
<p>At <b>${date(c.instant)}</b> the ledger returned <b>${escape(c.local)}</b> in ${escape(c.zone)}. The contract requires ${escape(c.utc)}.</p>
<code>node replay.mjs ${escape(c.instant)} ${escape(c.zone)}</code></div>`
}

const filterScript=asset('report-ui.js')
const pageSize=40
const details=`<dialog id="details" aria-labelledby="place">
<button type="button" id="close" autofocus>Close</button>
<div class="kicker" id="job"></div>
<h2 id="place">Case details</h2><code id="moment"></code>
<dl><dt>UTC contract</dt><dd id="expected"></dd><dt>Ledger day</dt><dd id="actual"></dd>
<dt>Diagnosis</dt><dd id="diagnosis"></dd><dt>Agent review</dt><dd id="review"></dd>
<dt>Calendar check</dt><dd id="truth"></dd></dl>
<p>NONE means the billing dates agree.</p>
<div class="kicker">Replay locally</div><code id="command"></code></dialog>`

export function render(rows,trial=false){
  const check=verify(rows,trial)
  const first=rows[0],last=rows.at(-1)
  const {zones,previous,next,same,cases,corrected,misses}=summarize(rows)
  const count=check.jobs
  const shifted=check.drift
  const chart=[['west',previous,'Previous day'],['same',same,'Same day'],['east',next,'Next day']]
  const styles=css+'\n'+chart.map(([color,n])=>`.bar .${color}{width:${100*n/count}%}`).join('\n')
  const commit=/^[a-f0-9]{40}$/.test(first.commit)
    ? `<a href="https://github.com/QZIRAN/meridian-nightshift/commit/${first.commit}">${first.commit.slice(0,10)}</a>`
    : 'Uncommitted trial'
  const ordered=cases.slice().sort((a,b)=>Number(b.review!==b.truth)-Number(a.review!==a.truth)||Number(b.diagnosis!==b.truth)-Number(a.diagnosis!==a.truth)).map(describe)
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${digest(styles)}; script-src ${digest(filterScript)}; base-uri 'none'; form-action 'none'">
<title>Meridian · ${trial?'Trial':'Morning report'} · ${escape(first.run)}</title>
<style>${styles}</style></head>
<body><main>
<header><div class="brand"><span class="mark"></span>Meridian</div><span class="kicker">Billing · UTC contract</span>
<span class="tag ${trial?'':'night'}">${trial?'Trial · short run':'Morning report · overnight'}</span></header>
<section class="hero"><h1>${shifted} of ${count} cases crossed a date boundary.</h1>
<p>${zones} time zones · ${clock(last.elapsedMs)} elapsed · ${date(first.at)} to ${date(last.at)}</p></section>
<div class="bar" aria-hidden="true">${chart.map(([color])=>`<span class="${color}"></span>`).join('')}</div>
<div class="legend">${chart.map(([color,n,label])=>`<span><i class="${color}"></i>${label} <b>${n}</b></span>`).join('')}</div>
<section class="split">
<article><div class="kicker">Ledger · sample application</div>
<h2>${shifted?'Review local date accessors':'Keep testing boundaries'}</h2>
<p>${shifted?'The sample reads the host calendar. Compare the same instant with UTC date accessors before changing the ledger.':'No failing case appeared in these observations.'} No change was applied.</p></article>
<article><div class="kicker">Agent review · Omega ${escape(first.omega)}</div>
<h2>${misses} unresolved · ${corrected} corrected</h2><p>${misses?'Inspect the unresolved cases first. Their final answers differ from the independent calendar check.':'Every final answer matched the independent calendar check.'} Agreement can still reveal a billing error.</p></article>
</section>
${example(chooseWitness(cases))}
<nav><h2>Case ledger</h2><div class="controls"><input type="search" id="search" aria-label="Search cases" placeholder="Zone, date or job ID">
<select id="scope" aria-label="Filter cases"><option value="">All cases</option><option>Needs review</option><option>Corrected</option><option>Agreed</option><option>Previous</option><option>Same</option><option>Next</option></select></div></nav>
<div class="tools"><small id="count" aria-live="polite">${count} of ${count} cases</small><div id="pager" hidden><button id="back">Previous</button> <small id="range" aria-live="polite"></small> <button id="forward">Next</button></div></div>
<noscript>Showing the first ${Math.min(count,pageSize)} rows. Enable JavaScript to search and inspect jobs.</noscript>
<div id="results" class="scroll" role="region" aria-label="Audit results"><table><thead><tr><th>Zone · inspect</th><th>Instant</th><th>Ledger day</th><th>Shift</th><th>AI check</th><th>Job</th></tr></thead><tbody data-size="${pageSize}">${ordered.slice(0,pageSize).map(row).join('')}</tbody></table></div>
<p id="empty" hidden>No matching cases. <button id="clear">Clear filters</button></p>
${details}
<footer><small>${escape(first.run)} · ${commit}</small><small>${trial?'Trial data only. Excluded from six-hour evidence.':'Log checks passed. Human review still required.'}</small></footer>
</main><script type="application/json" id="cases">${JSON.stringify(ordered).replaceAll('<','\\u003c')}</script><script>${filterScript}</script></body></html>`
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [source,target,flag]=process.argv.slice(2)
  const rows=readFileSync(source,'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
  writeFileSync(target,render(rows,flag==='--trial'),{flag:'wx'})
}
