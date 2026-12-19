// Offline only. Read the verified case data as text, never as markup.
const field = id => document.getElementById(id)
const entries = JSON.parse(field('cases').textContent)
const body = document.querySelector('tbody')
const pattern = body.firstElementChild.cloneNode(true)
const pageSize = Number(body.dataset.size)
const index = entries.map(c => [c.zone, c.zone.replaceAll('_',' '), c.instant, c.local, c.job]
  .join(' ').toLowerCase())
let matches = []
let page = 0

function renderRow(i) {
  const c = entries[i]
  const row = pattern.cloneNode(true)
  row.dataset.status = c.verdict
  row.dataset.dir = c.direction
  const button = row.querySelector('button')
  button.textContent = c.zone
  button.dataset.index = i
  button.setAttribute('aria-label', 'Inspect '+c.zone+' job '+c.job)
  row.cells[1].textContent = c.instant.slice(0,19).replace('T',' ')+' UTC'
  row.cells[2].textContent = c.local
  row.cells[3].textContent = c.direction
  row.cells[4].textContent = c.verdict
  row.cells[4].className = c.verdict === 'Agreed' ? 'good' : 'bad'
  row.cells[5].firstElementChild.textContent = c.job
  return row
}

function showPage() {
  const start = page * pageSize
  const end = Math.min(start + pageSize, matches.length)
  body.replaceChildren(...matches.slice(start,end).map(renderRow))
  field('results').scrollTop = 0
  field('count').textContent = matches.length+' of '+entries.length+' cases'
  field('empty').hidden = matches.length !== 0
  field('pager').hidden = matches.length <= pageSize
  field('range').textContent = matches.length ? (start+1)+'–'+end : ''
  field('back').disabled = page === 0
  field('forward').disabled = end === matches.length
}

function filter() {
  const terms = field('search').value.trim().toLowerCase().split(/\s+/)
  const scope = field('scope').value
  matches = []
  entries.forEach((c,i) => {
    if (scope && scope !== c.direction && scope !== c.verdict) return
    if (terms.every(term => index[i].includes(term))) matches.push(i)
  })
  page = 0
  showPage()
}

function inspect(c) {
  field('job').textContent = 'Job '+c.job+' · '+c.verdict
  field('place').textContent = c.zone
  field('moment').textContent = c.instant
  field('expected').textContent = c.utc
  field('actual').textContent = c.local
  field('actual').classList.toggle('shifted', c.local !== c.utc)
  field('diagnosis').textContent = c.diagnosis
  field('review').textContent = c.review
  field('truth').textContent = c.truth
  field('command').textContent = 'node replay.mjs '+c.instant+' '+c.zone
  field('details').showModal()
}

body.addEventListener('click', event => {
  const button = event.target.closest('button')
  if (button) inspect(entries[Number(button.dataset.index)])
})
field('close').addEventListener('click', () => field('details').close())
field('scope').addEventListener('change', filter)
field('search').addEventListener('input', filter)
field('back').addEventListener('click', () => { page--; showPage() })
field('forward').addEventListener('click', () => { page++; showPage() })
field('clear').addEventListener('click', () => {
  field('search').value = ''
  field('scope').value = ''
  filter()
  field('search').focus()
})
filter()
