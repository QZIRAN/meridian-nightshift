import {jobs} from './jobs.mjs'

// Start with contrasting boundaries. Then visit every case in a
// full-cycle stride so that a partial shift covers all four years.
export function* schedule(){
  const all=[...jobs()]
  const head=new Set()
  for(const [zone,instant] of [
    ['America/Los_Angeles','2026-03-01T00:01:00Z'],
    ['Asia/Tokyo','2026-12-31T23:59:00Z'],
    ['Europe/Paris','2026-03-01T12:00:00Z'],
    ['America/New_York','2024-03-01T00:01:00Z'],
    [Intl.supportedValuesOf('timeZone').includes('Asia/Kathmandu')?'Asia/Kathmandu':'Asia/Katmandu','2025-02-28T23:59:00Z'],
    ['Pacific/Auckland','2027-06-01T00:01:00Z'],
    ['America/Chicago','2027-12-31T23:59:00Z'],
    ['Australia/Sydney','2024-02-29T23:59:00Z']
  ]){
    const row=all.find(j=>j.zone===zone&&j.instant===instant)
    if(row){ head.add(row.id); yield row }
  }
  // 7919 is prime and exceeds the number of IANA zones.
  for(let i=0;i<all.length;i++){
    const job=all[(i*7919)%all.length]
    if(!head.has(job.id))yield job
  }
}
