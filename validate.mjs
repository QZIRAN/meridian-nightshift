export function validateRow(row) {
  if (row === null || typeof row !== 'object') {
    throw new TypeError('Expected an object');
  }

  const { zone, day, instant } = row;

  if (typeof zone !== 'string' || zone.trim() === '') {
    throw new TypeError('Zone must be a non-empty string after trim');
  }

  // Validate day: strictly YYYY-MM-DD
  const dayRegex = /^(\d{4})-(\d{2})-(\d{2})$/;
  if (typeof day !== 'string' || !dayRegex.test(day)) {
    throw new TypeError('Day must be strictly in YYYY-MM-DD format');
  }

  if (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day) throw new TypeError("Invalid calendar date");

  // Validate instant: strictly YYYY-MM-DDTHH:mm:ssZ or YYYY-MM-DDTHH:mm:ss.sssZ
  const instantRegex = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{3})?Z$/;
  if (typeof instant !== 'string' || !instantRegex.test(instant)) {
    throw new TypeError('Instant must be strictly in YYYY-MM-DDTHH:mm:ssZ or YYYY-MM-DDTHH:mm:ss.sssZ format');
  }

  const parsed = new Date(instant);
  const normalized = instant.length === 20 ? instant.slice(0,19) + '.000Z' : instant;
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString() !== normalized) {
    throw new TypeError('Invalid UTC instant');
  }
}
