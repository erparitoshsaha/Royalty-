import { getCountryDisplayName } from "../schema/metadataSchema.js";
import { compareScaled } from "./decimal.js";
import {
  getPeriodOptions,
  matchesReportingMonth,
  matchesReportingYear,
  parseReportingPeriod,
} from "./period.js";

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
    q = "",
  } = filters;

  const query = String(q || "").trim().toLowerCase();

  return records.filter((r) => {
    if (country && country !== "ALL" && r.country !== country) return false;
    if (label && label !== "ALL" && r.label !== label) return false;
    if (userId && userId !== "ALL" && r.userId !== userId) return false;
    if (productType && productType !== "ALL" && r.productType !== productType) return false;
    if (song && song !== "ALL" && r.song !== song) return false;
    if (artist && artist !== "ALL" && r.artists !== artist) return false;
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

    if (query) {
      const haystack = [
        r.country,
        getCountryDisplayName(r.country),
        r.label,
        r.user,
        r.userId,
        r.productType,
        r.upc,
        r.isrc,
        r.song,
        r.artists,
        r.composer,
        r.album,
        r.producer,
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
