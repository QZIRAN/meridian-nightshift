export function billingDay(instant) {
  const date = new Date(instant)
  return [date.getUTCFullYear(), date.getUTCMonth()+1, date.getUTCDate()].map(x=>String(x).padStart(2,'0')).join('-')
}
