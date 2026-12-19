import {validateRow} from './validate.mjs'
export function findDrift(rows) {
    if (!Array.isArray(rows)) {
        throw new TypeError("Input must be an array of objects");
    }

    const result = [];
    const canonicalDate = (day) => new Date(day).getTime();

    for (const row of rows) {
        validateRow(row);
        const instant = row.instant;
        const day = row.day;
        const zone = row.zone;

        // Parse the instant to get UTC date
        const parsedInstant = new Date(instant);
        if (Number.isNaN(parsedInstant.getTime())) {
            throw new TypeError(`Invalid timestamp: ${instant}`);
        }

        // Extract the date part from the instant
        const instantDate = new Date(parsedInstant);
        const instantDay = instantDate.toISOString().split('T')[0];

        // Compare with the canonical UTC date from the day string
        const expectedDay = canonicalDate(day);
        const actualDay = canonicalDate(instantDay);

        // If the dates don't match, it's a drift
        if (actualDay !== expectedDay) {
            result.push({
                instant: instant,
                zone: zone,
                day: day,
                expected: instantDay
            });
        }
    }

    return result;
}
