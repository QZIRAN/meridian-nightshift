export function* jobs() {
  const zones = Intl.supportedValuesOf('timeZone').filter(zone => zone !== 'UTC');
  const years = [2024, 2025, 2026, 2027];
  let idCounter = 1;

  for (const year of years) {
    for (let month = 1; month <= 12; month++) {
      const monthEnd = new Date(Date.UTC(year, month, 0));
      const lastDay = monthEnd.getUTCDate();

      // Clock times: 00:01:00, 12:00:00, 23:59:00
      const times = [
        { hour: 0, minute: 1, second: 0, label: 'early' },
        { hour: 12, minute: 0, second: 0, label: 'midday' },
        { hour: 23, minute: 59, second: 0, label: 'late' }
      ];

      for (const time of times) {
        let date;
        if (time.label === 'early' || time.label === 'midday') {
          date = new Date(Date.UTC(year, month - 1, 1));
        } else {
          date = new Date(Date.UTC(year, month - 1, lastDay));
        }

        date.setUTCHours(time.hour, time.minute, time.second, 0);
        const instant = date.toISOString().replace('.000Z','Z');

        for (const zone of zones) {
          const id = String(idCounter++).padStart(6, '0');
          yield { id, zone, instant };
        }
      }
    }
  }
}
