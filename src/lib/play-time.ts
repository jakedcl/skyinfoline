/** Time slider rules: which year a building counts from, and which color its age gets. */

export const TIME_START = 1800;
export const TIME_END = new Date().getFullYear();

export const TIME_ERAS = [
  { from: TIME_START, to: 1869, label: "Before 1870", color: "#ff4f5e" },
  { from: 1870, to: 1899, label: "1870 to 1899", color: "#ff9f1c" },
  { from: 1900, to: 1919, label: "1900 to 1919", color: "#ffd23f" },
  { from: 1920, to: 1944, label: "1920 to 1944", color: "#3d6bff" },
  { from: 1945, to: TIME_END, label: "1945 to today", color: "#29c7ac" },
] as const;

/** Year a building was finished: the last year in labels like "1902–1903" or "c. 1840". */
export function finishedYear(label: string | null | undefined): number | null {
  const years = label?.match(/\b1[5-9]\d\d\b|\b20\d\d\b/g);
  return years ? Number(years[years.length - 1]) : null;
}

export function eraColor(year: number) {
  return (TIME_ERAS.find((era) => year <= era.to) ?? TIME_ERAS[TIME_ERAS.length - 1]).color;
}

/** Share of the slider track each era covers, in percent. */
export function eraShares() {
  const span = TIME_END - TIME_START;
  return TIME_ERAS.map((era, index) => {
    const end = index === TIME_ERAS.length - 1 ? TIME_END : era.to + 1;
    return { ...era, share: ((end - era.from) / span) * 100 };
  });
}

/** Reads `?year=`; null means today. */
export function parseTimeYear(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{4}$/.test(raw)) return null;
  const year = Number(raw);
  return year >= TIME_START && year < TIME_END ? year : null;
}
