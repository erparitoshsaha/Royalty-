/**
 * Reporting-period parser and helper utilities for Monthly and Yearly royalty analytics.
 * Strictly reads populated source `Royalty Month` strings without ever inventing missing dates.
 */

export const MONTH_FULL_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const MONTH_NAME_MAP = new Map([
  ["jan", 1], ["january", 1],
  ["feb", 2], ["february", 2],
  ["mar", 3], ["march", 3],
  ["apr", 4], ["april", 4],
  ["may", 5],
  ["jun", 6], ["june", 6],
  ["jul", 7], ["july", 7],
  ["aug", 8], ["august", 8],
  ["sep", 9], ["sept", 9], ["september", 9],
  ["oct", 10], ["october", 10],
  ["nov", 11], ["november", 11],
  ["dec", 12], ["december", 12],
]);

function makeParsed(yearNum, monthNum, raw) {
  const year = yearNum ? String(yearNum) : "";
  if (year && monthNum >= 1 && monthNum <= 12) {
    const mm = String(monthNum).padStart(2, "0");
    return {
      raw,
      periodKey: `${year}-${mm}`,
      year,
      monthNum,
      monthShort: MONTH_SHORT_NAMES[monthNum - 1],
      monthName: MONTH_FULL_NAMES[monthNum - 1],
      label: `${MONTH_FULL_NAMES[monthNum - 1]} ${year}`,
      shortLabel: `${MONTH_SHORT_NAMES[monthNum - 1]} ${year}`,
      sortOrder: Number(year) * 100 + monthNum,
    };
  }
  return {
    raw,
    periodKey: raw,
    year,
    monthNum: null,
    monthShort: raw,
    monthName: raw,
    label: raw,
    shortLabel: raw,
    sortOrder: year ? Number(year) * 100 : 0,
  };
}

/**
 * Parses a source `Royalty Month` value into canonical year/month metadata.
 * Returns null if the input is blank/empty. Never fabricates missing dates.
 */
export function parseReportingPeriod(rawInput) {
  const raw = String(rawInput ?? "").trim();
  if (!raw) return null;

  // 1. YYYY-MM, YYYY/MM, YYYY.MM, YYYY-MM-DD
  let m = /^((?:19|20)\d{2})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/.exec(raw);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (mo >= 1 && mo <= 12) return makeParsed(y, mo, raw);
  }

  // 2. MM/YYYY or MM-YYYY
  m = /^(\d{1,2})[-/.]((?:19|20)\d{2})$/.exec(raw);
  if (m) {
    const mo = Number(m[1]);
    const y = Number(m[2]);
    if (mo >= 1 && mo <= 12) return makeParsed(y, mo, raw);
  }

  // 3. Mon YYYY / Month YYYY / Mon-YYYY
  m = /^([A-Za-z]+)[\s,-]+((?:19|20)\d{2})$/.exec(raw);
  if (m) {
    const mo = MONTH_NAME_MAP.get(m[1].toLowerCase());
    if (mo) return makeParsed(Number(m[2]), mo, raw);
  }

  // 4. YYYY Mon / YYYY Month
  m = /^((?:19|20)\d{2})[\s,-]+([A-Za-z]+)$/.exec(raw);
  if (m) {
    const mo = MONTH_NAME_MAP.get(m[2].toLowerCase());
    if (mo) return makeParsed(Number(m[1]), mo, raw);
  }

  // 5. Fallback: extract 4-digit year if present cleanly without guessing month
  const yearMatch = /\b((?:19|20)\d{2})\b/.exec(raw);
  return makeParsed(yearMatch ? Number(yearMatch[1]) : 0, null, raw);
}

export function matchesReportingYear(rawMonth, targetYear) {
  if (!targetYear || targetYear === "ALL") return true;
  const parsed = parseReportingPeriod(rawMonth);
  return Boolean(parsed && parsed.year === String(targetYear));
}

export function matchesReportingMonth(rawMonth, targetPeriod) {
  if (!targetPeriod || targetPeriod === "ALL") return true;
  const trimmed = String(rawMonth ?? "").trim();
  if (!trimmed) return false;
  if (trimmed === String(targetPeriod)) return true;
  const parsed = parseReportingPeriod(trimmed);
  return Boolean(parsed && parsed.periodKey === String(targetPeriod));
}

export function matchesMonthNumber(rawMonth, targetMonthNum) {
  if (!targetMonthNum || targetMonthNum === "ALL") return true;
  const num = Number(targetMonthNum);
  if (!Number.isInteger(num) || num < 1 || num > 12) return false;
  const parsed = parseReportingPeriod(rawMonth);
  return Boolean(parsed && parsed.monthNum === num);
}

export function getPeriodOptions(records) {
  const monthMap = new Map();
  const yearSet = new Set();

  for (const r of records) {
    const parsed = parseReportingPeriod(r.royaltyMonth);
    if (!parsed) continue;
    if (parsed.year) yearSet.add(parsed.year);
    if (!monthMap.has(parsed.periodKey)) {
      monthMap.set(parsed.periodKey, parsed);
    }
  }

  const months = [...monthMap.values()].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label)
  );
  const years = [...yearSet].sort((a, b) => a.localeCompare(b));

  return { months, years };
}

/**
 * Computes exact BigInt and percentage comparison deltas between current and previous period metrics.
 */
export function computePeriodComparison(
  currentScaledInput,
  previousScaledInput,
  currentStreams = 0,
  previousStreams = 0
) {
  const currentScaled =
    typeof currentScaledInput === "bigint"
      ? currentScaledInput
      : BigInt(currentScaledInput || 0);
  const previousScaled =
    typeof previousScaledInput === "bigint"
      ? previousScaledInput
      : BigInt(previousScaledInput || 0);

  const royaltyDiffScaled = currentScaled - previousScaled;
  let royaltyChangePct = null;
  if (previousScaled > 0n) {
    // 2-decimal percentage precision using BigInt arithmetic
    royaltyChangePct =
      Number((royaltyDiffScaled * 10000n) / previousScaled) / 100;
  }

  const streamsDiff = Number(currentStreams || 0) - Number(previousStreams || 0);
  let streamsChangePct = null;
  if (Number(previousStreams || 0) > 0) {
    streamsChangePct =
      Math.round((streamsDiff / Number(previousStreams)) * 10000) / 100;
  }

  return {
    royaltyDiffScaled,
    royaltyChangePct,
    streamsDiff,
    streamsChangePct,
  };
}
