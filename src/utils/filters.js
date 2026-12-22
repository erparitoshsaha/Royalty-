import { getCountryDisplayName } from "../schema/metadataSchema.js";
import { formatCommaSeparatedNames, splitMultiNames } from "./analytics.js";
import { compareScaled } from "./decimal.js";
import {
  getPeriodOptions,
  matchesMonthNumber,
  matchesReportingMonth,
  matchesReportingYear,
  MONTH_FULL_NAMES,
  parseReportingPeriod,
} from "./period.js";

function extractAvailableMonthNumsAndYears(records) {
  const monthNums = new Set();
  const years = new Set();
  for (const r of records) {
    const parsed = parseReportingPeriod(r.royaltyMonth);
    if (!parsed) continue;
    if (parsed.monthNum >= 1 && parsed.monthNum <= 12) monthNums.add(parsed.monthNum);
    if (parsed.year) years.add(parsed.year);
  }
  return {
    months: [...monthNums]
      .sort((a, b) => a - b)
      .map((m) => ({
        monthNum: m,
        value: String(m),
        label: MONTH_FULL_NAMES[m - 1],
      })),
    years: [...years].sort((a, b) => a.localeCompare(b)),
  };
}

function buildYearMapForMonths(records) {
  const { months, years } = extractAvailableMonthNumsAndYears(records);
  const yearsByMonth = { ALL: years };
  for (const mo of months) {
    const subRows = records.filter((r) => matchesMonthNumber(r.royaltyMonth, mo.value));
    yearsByMonth[mo.value] = extractAvailableMonthNumsAndYears(subRows).years;
  }
  return { months, yearsByMonth };
}

/**
 * Computes cascading option lists for sequential selection flows:
 *   Countries page: Country -> Month -> Year
 *   Platforms page: Platform -> Month -> Year
 * Strictly scoped to the authenticated user's authorized rows.
 * Includes a compact `cascadeIndex` map so the UI can narrow cascading
 * dropdowns during draft selection without firing premature backend requests
 * prior to clicking GO.
 */
export function extractCascadedFilterOptions(authorizedRows, filters = {}) {
  const { country = "ALL", dspPlatform = "ALL", monthNum = "ALL" } = filters;

  const countryBaseRows =
    country && country !== "ALL"
      ? authorizedRows.filter((r) => r.country === country)
      : authorizedRows;
  const countryMonthsMeta = extractAvailableMonthNumsAndYears(countryBaseRows);
  const countryMonthRows =
    monthNum && monthNum !== "ALL"
      ? countryBaseRows.filter((r) => matchesMonthNumber(r.royaltyMonth, monthNum))
      : countryBaseRows;
  const countryYearsMeta = extractAvailableMonthNumsAndYears(countryMonthRows);

  const platformBaseRows =
    dspPlatform && dspPlatform !== "ALL"
      ? authorizedRows.filter((r) => String(r.dspPlatform || "").trim() === dspPlatform)
      : authorizedRows;
  const platCountries = new Set();
  for (const r of platformBaseRows) {
    if (r.country) platCountries.add(r.country);
  }
  const platformCountryRows =
    country && country !== "ALL"
      ? platformBaseRows.filter((r) => r.country === country)
      : platformBaseRows;
  const platformMonthsMeta = extractAvailableMonthNumsAndYears(platformCountryRows);
  const platformMonthRows =
    monthNum && monthNum !== "ALL"
      ? platformCountryRows.filter((r) => matchesMonthNumber(r.royaltyMonth, monthNum))
      : platformCountryRows;
  const platformYearsMeta = extractAvailableMonthNumsAndYears(platformMonthRows);

  // Build compact in-memory cascade index strictly from authorized rows
  const byCountry = { ALL: buildYearMapForMonths(authorizedRows) };
  const countryGroups = new Map();
  const byPlatform = { ALL: buildYearMapForMonths(authorizedRows) };
  const platformGroups = new Map();
  for (const r of authorizedRows) {
    if (r.country) {
      if (!countryGroups.has(r.country)) countryGroups.set(r.country, []);
      countryGroups.get(r.country).push(r);
    }
    const plat = String(r.dspPlatform || "").trim();
    if (plat) {
      if (!platformGroups.has(plat)) platformGroups.set(plat, []);
      platformGroups.get(plat).push(r);
    }
  }
  for (const [cCode, rows] of countryGroups.entries()) {
    byCountry[cCode] = buildYearMapForMonths(rows);
  }
  for (const [platName, rows] of platformGroups.entries()) {
    byPlatform[platName] = buildYearMapForMonths(rows);
  }

  return {
    countryMonths: countryMonthsMeta.months,
    countryYears: countryYearsMeta.years,
    platformCountries: [...platCountries].sort((a, b) => a.localeCompare(b)),
    platformMonths: platformMonthsMeta.months,
    platformYears: platformYearsMeta.years,
    cascadeIndex: {
      byCountry,
      byPlatform,
    },
  };
}

/**
 * Extracts sorted distinct metadata filter dropdown values from an authorized record set.
 */
export function extractFilterOptions(records) {
  const countries = new Set();
  const labels = new Set();
  const userIds = new Set();
  const productTypes = new Set();
  const songs = new Set();
  const artists = new Set();
  const isrcs = new Set();
  const albums = new Set();
  const platforms = new Set();
  const months = new Set();

  for (const r of records) {
    if (r.country) countries.add(r.country);
    if (r.label) labels.add(r.label);
    if (r.userId) userIds.add(r.userId);
    if (r.productType) productTypes.add(r.productType);
    if (r.song) songs.add(r.song);
    if (r.artists) artists.add(r.artists);
    if (r.isrc) isrcs.add(r.isrc);
    if (r.album && r.album.trim()) albums.add(r.album.trim());
    if (r.dspPlatform && r.dspPlatform.trim()) platforms.add(r.dspPlatform.trim());
    if (r.royaltyMonth && r.royaltyMonth.trim()) months.add(r.royaltyMonth.trim());
  }

  const periodMeta = getPeriodOptions(records);
  const alphaSort = (a, b) => a.localeCompare(b);
  return {
    countries: [...countries].sort(alphaSort),
    labels: [...labels].sort(alphaSort),
    userIds: [...userIds].sort(alphaSort),
    productTypes: [...productTypes].sort(alphaSort),
    songs: [...songs].sort(alphaSort),
    artists: [...artists].sort(alphaSort),
    isrcs: [...isrcs].sort(alphaSort),
    albums: [...albums].sort(alphaSort),
    platforms: [...platforms].sort(alphaSort),
    months: [...months].sort(alphaSort),
    years: periodMeta.years,
    periodMonths: periodMeta.months,
  };
}

/**
 * Applies multi-dimensional 21-column metadata filters and free-text search uniformly.
 */
export function filterTransactions(records, filters = {}) {
  const {
    country = "ALL",
    label = "ALL",
    userId = "ALL",
    productType = "ALL",
    song = "ALL",
    artist = "ALL",
    isrc = "ALL",
    album = "ALL",
    dspPlatform = "ALL",
    royaltyMonth = "ALL",
    royaltyYear = "ALL",
    monthNum = "ALL",
    q = "",
    includeCountryInSearch = false,
  } = filters;

  const allowCountryQuery =
    includeCountryInSearch === true || includeCountryInSearch === "true";
  const query = String(q || "").trim().toLowerCase();

  return records.filter((r) => {
    if (country && country !== "ALL" && r.country !== country) return false;
    if (label && label !== "ALL" && r.label !== label) return false;
    if (userId && userId !== "ALL" && r.userId !== userId) return false;
    if (productType && productType !== "ALL" && r.productType !== productType) return false;
    if (song && song !== "ALL" && r.song !== song) return false;
    if (artist && artist !== "ALL") {
      const formattedArtist = formatCommaSeparatedNames(r.artists);
      const individualArtists = splitMultiNames(r.artists);
      if (
        r.artists !== artist &&
        formattedArtist !== artist &&
        !individualArtists.includes(artist)
      ) {
        return false;
      }
    }
    if (isrc && isrc !== "ALL" && r.isrc !== isrc) return false;
    if (album && album !== "ALL" && String(r.album || "").trim() !== album) return false;
    if (
      dspPlatform &&
      dspPlatform !== "ALL" &&
      String(r.dspPlatform || "").trim() !== dspPlatform
    ) {
      return false;
    }
    if (!matchesReportingMonth(r.royaltyMonth, royaltyMonth)) return false;
    if (!matchesReportingYear(r.royaltyMonth, royaltyYear)) return false;
    if (!matchesMonthNumber(r.royaltyMonth, monthNum)) return false;

    if (query) {
      const haystack = [
        allowCountryQuery ? r.country : "",
        allowCountryQuery ? getCountryDisplayName(r.country) : "",
        r.label,
        r.user,
        r.userId,
        r.productType,
        r.upc,
        r.isrc,
        r.song,
        r.artists,
        formatCommaSeparatedNames(r.artists),
        r.composer,
        formatCommaSeparatedNames(r.composer),
        r.album,
        r.producer,
        formatCommaSeparatedNames(r.producer),
        r.royaltyMonth,
        r.dspPlatform,
        r.dspId,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

/**
 * Shared decimal-safe sorting for transaction rows across backend pagination and UI tables.
 */
export function sortTransactions(rows, sortKey = "royalty", sortDir = "desc") {
  const copy = [...rows];
  copy.sort((a, b) => {
    if (sortKey === "recent") {
      const pa = parseReportingPeriod(a.royaltyMonth);
      const pb = parseReportingPeriod(b.royaltyMonth);
      const pCmp = (pb?.sortOrder || 0) - (pa?.sortOrder || 0);
      if (pCmp !== 0) return sortDir === "asc" ? -pCmp : pCmp;
      const dCmp = String(b.releaseDate || "").localeCompare(String(a.releaseDate || ""));
      if (dCmp !== 0) return sortDir === "asc" ? -dCmp : dCmp;
      const rowCmp = (b.sourceRowNumber || 0) - (a.sourceRowNumber || 0);
      return sortDir === "asc" ? -rowCmp : rowCmp;
    }

    let cmp = 0;
    if (sortKey === "royalty") {
      cmp = compareScaled(a.royaltyScaled, b.royaltyScaled);
    } else if (sortKey === "stream") {
      cmp = (Number(a.stream) || 0) - (Number(b.stream) || 0);
    } else if (sortKey === "royaltyMonth") {
      const pa = parseReportingPeriod(a.royaltyMonth);
      const pb = parseReportingPeriod(b.royaltyMonth);
      cmp = (pa?.sortOrder || 0) - (pb?.sortOrder || 0);
      if (cmp === 0) {
        cmp = String(a.royaltyMonth ?? "").localeCompare(String(b.royaltyMonth ?? ""));
      }
    } else {
      cmp = String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? ""));
    }
    return sortDir === "asc" ? cmp : -cmp;
  });
  return copy;
}
