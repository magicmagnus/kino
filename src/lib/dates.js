/** "2026-12-01" + 7 -> "2026-12-08". Noon UTC avoids any daylight-saving surprises. */
export const addDays = (isoDate, days) => {
    const date = new Date(`${isoDate}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};
