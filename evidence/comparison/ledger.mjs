export function billingDay(instant) {
  const date = new Date(instant)
  return [date.getFullYear(), date.getMonth()+1, date.getDate()].map(x=>String(x).padStart(2,'0')).join('-')
}
