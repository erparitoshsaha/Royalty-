import {
  METADATA_COLUMNS,
  getCountryDisplayName,
} from "../schema/metadataSchema.js";
import {
  compareScaled,
  percentOfScaled,
  scaledToNumber,
} from "./decimal.js";
import { parseReportingPeriod } from "./period.js";

/**
 * Splits multi-person metadata cells separated by commas, semicolons, pipes,
 * or double-whitespace runs (e.g., "Chang Vish  Mihika" in raw source CSVs)
 * without altering single-spaced individual names ("S. P. Balasubrahmanyam").
 */
export function splitMultiNames(raw) {
  const str = String(raw ?? "").trim();
  if (!str) return [];
  return str
    .split(/\s{2,}|\s*,\s*|\s*;\s*|\s+\|\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * Formats single or multi-artist/contributor strings consistently with ", ".
 */
export function formatCommaSeparatedNames(raw) {
  const parts = splitMultiNames(raw);
  return parts.length > 0 ? parts.join(", ") : String(raw ?? "").trim();
}

function updateGroup(map, key, createInitial, record) {
  let entry = map.get(key);
  if (!entry) {
    entry = createInitial();
    map.set(key, entry);
  }
  entry.count += 1;
  entry.streams += record.stream;
  entry.royaltyScaled += typeof record.royaltyScaled === "bigint"
    ? record.royaltyScaled
    : BigInt(record.royaltyScaled || 0);
  if (entry.tracks) entry.tracks.add(record.isrc);
  if (entry.labels) entry.labels.add(record.label);
  if (entry.countries) entry.countries.add(record.country);
  if (entry.users && record.user) entry.users.add(record.user);
  if (entry.artistsSet && record.artists) {
    for (const artistName of splitMultiNames(record.artists)) {
      entry.artistsSet.add(artistName);
    }
  }
  if (entry.productTypes) {
    entry.productTypes.set(
      record.productType,
      (entry.productTypes.get(record.productType) || 0) + 1
    );
  }
  return entry;
}

function finalizeList(map, totalRoyaltyScaled, mapper) {
  return [...map.values()]
    .map((entry) => ({
      ...mapper(entry),
      count: entry.count,
      streams: entry.streams,
      royaltyScaled: entry.royaltyScaled,
      royaltyNum: scaledToNumber(entry.royaltyScaled),
      sharePct: percentOfScaled(entry.royaltyScaled, totalRoyaltyScaled),
    }))
    .sort((a, b) => compareScaled(b.royaltyScaled, a.royaltyScaled));
}

/**
 * Computes all decimal-safe analytics breakdowns from the currently filtered transactions.
 * Never invents missing fields (Language, Genre, Mood, Release Date, Royalty Month, DSP).
 */
export function computeAnalytics(rows) {
  let totalRoyaltyScaled = 0n;
  let totalStreams = 0;
  let upcScientificCount = 0;
  let upcEmptyCount = 0;

  const countryMap = new Map();
  const labelMap = new Map();
  const userIdMap = new Map();
  const productTypeMap = new Map();
  const trackMap = new Map();
  const artistMap = new Map();
  const composerMap = new Map();
  const albumMap = new Map();
  const monthMap = new Map();
  const yearMap = new Map();
  const dspMap = new Map();
  const languageMap = new Map();
  const genreMap = new Map();
  const moodMap = new Map();

  const distinctUsers = new Set();
  const populatedCounts = Object.fromEntries(METADATA_COLUMNS.map((c) => [c.key, 0]));

  for (const r of rows) {
    const rScaled = typeof r.royaltyScaled === "bigint"
      ? r.royaltyScaled
      : BigInt(r.royaltyScaled || 0);
    totalRoyaltyScaled += rScaled;
    totalStreams += r.stream || 0;
    if (r.upcScientific) upcScientificCount++;
    if (!r.upc) upcEmptyCount++;
    if (r.user) distinctUsers.add(r.user);

    for (const col of METADATA_COLUMNS) {
      const val = col.key === "stream" ? r.streamRaw : col.key === "royalty" ? r.royaltyRaw : r[col.key];
      if (String(val ?? "").trim() !== "") {
        populatedCounts[col.key]++;
      }
    }

    // Country-wise
    updateGroup(
      countryMap,
      r.country,
      () => ({
        code: r.country,
        name: getCountryDisplayName(r.country),
        count: 0,
        streams: 0,
        royaltyScaled: 0n,
        tracks: new Set(),
        labels: new Set(),
        productTypes: new Map(),
      }),
      r
    );

    // Label-wise
    updateGroup(
      labelMap,
      r.label,
      () => ({
        name: r.label,
        count: 0,
        streams: 0,
        royaltyScaled: 0n,
        tracks: new Set(),
        countries: new Set(),
        artistsSet: new Set(),
      }),
      r
    );

    // Account-wise (User ID)
    updateGroup(
      userIdMap,
      r.userId,
      () => ({
        userId: r.userId,
        count: 0,
        streams: 0,
        royaltyScaled: 0n,
        labels: new Set(),
        users: new Set(),
        tracks: new Set(),
        artistsSet: new Set(),
      }),
      r
    );

    // Product Type-wise
    updateGroup(
      productTypeMap,
      r.productType,
      () => ({
        code: r.productType,
        count: 0,
        streams: 0,
        royaltyScaled: 0n,
        tracks: new Set(),
        countries: new Set(),
      }),
      r
    );

    // Track-wise (ISRC + Song)
    const trackKey = `${r.isrc}::${r.song}`;
    updateGroup(
      trackMap,
      trackKey,
      () => ({
        isrc: r.isrc,
        song: r.song,
        artists: r.artists,
        album: r.album || "",
        label: r.label,
        count: 0,
        streams: 0,
        royaltyScaled: 0n,
        countries: new Set(),
        productTypes: new Map(),
      }),
      r
    );

    // Artist-wise
    updateGroup(
      artistMap,
      r.artists,
      () => ({
        name: r.artists,
        count: 0,
        streams: 0,
        royaltyScaled: 0n,
        tracks: new Set(),
        countries: new Set(),
      }),
      r
    );

    // Composer-wise
    const composerKey = r.composer?.trim() || "(Unspecified)";
    updateGroup(
      composerMap,
      composerKey,
      () => ({
        name: composerKey,
        count: 0,
        streams: 0,
        royaltyScaled: 0n,
        tracks: new Set(),
      }),
      r
    );

    // Album-wise
    const albumKey = r.album?.trim() || "(Unspecified)";
    updateGroup(
      albumMap,
      albumKey,
      () => ({
        name: albumKey,
        artistsSet: new Set(),
        count: 0,
        streams: 0,
        royaltyScaled: 0n,
        tracks: new Set(),
        productTypes: new Map(),
      }),
      r
    );

    // Optional Royalty Month & Year (only populated when non-empty in source)
    const parsedPeriod = parseReportingPeriod(r.royaltyMonth);
    if (parsedPeriod) {
      updateGroup(
        monthMap,
        parsedPeriod.periodKey,
        () => ({
          month: parsedPeriod.raw,
          periodKey: parsedPeriod.periodKey,
          year: parsedPeriod.year,
          monthNum: parsedPeriod.monthNum,
          monthShort: parsedPeriod.monthShort,
          label: parsedPeriod.label,
          shortLabel: parsedPeriod.shortLabel,
          sortOrder: parsedPeriod.sortOrder,
          count: 0,
          streams: 0,
          royaltyScaled: 0n,
        }),
        r
      );

      if (parsedPeriod.year) {
        let yEntry = yearMap.get(parsedPeriod.year);
        if (!yEntry) {
          yEntry = {
            year: parsedPeriod.year,
            months: new Set(),
            count: 0,
            streams: 0,
            royaltyScaled: 0n,
          };
          yearMap.set(parsedPeriod.year, yEntry);
        }
        yEntry.count += 1;
        yEntry.streams += r.stream;
        yEntry.royaltyScaled += rScaled;
        yEntry.months.add(parsedPeriod.periodKey);
      }
    }

    // Optional DSP (Platform) (only populated when non-empty in source)
    if (r.dspPlatform && r.dspPlatform.trim() !== "") {
      const platName = r.dspPlatform.trim();
      const dspEntry = updateGroup(
        dspMap,
        platName,
        () => ({
          platform: platName,
          count: 0,
          streams: 0,
          royaltyScaled: 0n,
          tracks: new Set(),
          countries: new Set(),
          dspIds: new Set(),
          songMap: new Map(),
        }),
        r
      );
      if (r.dspId && r.dspId.trim()) {
        dspEntry.dspIds.add(r.dspId.trim());
      }
      const pTrackKey = `${r.isrc}::${r.song}`;
      let songEntry = dspEntry.songMap.get(pTrackKey);
      if (!songEntry) {
        songEntry = {
          isrc: r.isrc,
          song: r.song,
          artists: r.artists,
          album: r.album || "",
          count: 0,
          streams: 0,
          royaltyScaled: 0n,
        };
        dspEntry.songMap.set(pTrackKey, songEntry);
      }
      songEntry.count += 1;
      songEntry.streams += r.stream || 0;
      songEntry.royaltyScaled += rScaled;
    }

    // Optional Language (only populated when non-empty in source)
    if (r.language && r.language.trim() !== "") {
      updateGroup(
        languageMap,
        r.language.trim(),
        () => ({
          name: r.language.trim(),
          count: 0,
          streams: 0,
          royaltyScaled: 0n,
        }),
        r
      );
    }

    // Optional Genre (only populated when non-empty in source)
    if (r.genre && r.genre.trim() !== "") {
      updateGroup(
        genreMap,
        r.genre.trim(),
        () => ({
          name: r.genre.trim(),
          count: 0,
          streams: 0,
          royaltyScaled: 0n,
        }),
        r
      );
    }

    // Optional Mood (only populated when non-empty in source)
    if (r.mood && r.mood.trim() !== "") {
      updateGroup(
        moodMap,
        r.mood.trim(),
        () => ({
          name: r.mood.trim(),
          count: 0,
          streams: 0,
          royaltyScaled: 0n,
        }),
        r
      );
    }
  }

  const byCountry = finalizeList(countryMap, totalRoyaltyScaled, (e) => {
    let topProductType = "";
    let topPtCount = -1;
    for (const [pt, cnt] of e.productTypes.entries()) {
      if (cnt > topPtCount) {
        topPtCount = cnt;
        topProductType = pt;
      }
    }
    return {
      code: e.code,
      name: e.name,
      uniqueTracks: e.tracks.size,
      uniqueLabels: e.labels.size,
      topProductType,
    };
  });

  const byLabel = finalizeList(labelMap, totalRoyaltyScaled, (e) => ({
    name: e.name,
    uniqueTracks: e.tracks.size,
    uniqueCountries: e.countries.size,
    uniqueArtists: e.artistsSet.size,
    artists: [...e.artistsSet].join(", "),
  }));

  const byUserId = finalizeList(userIdMap, totalRoyaltyScaled, (e) => ({
    userId: e.userId,
    users: [...e.users].join(", "),
    uniqueLabels: e.labels.size,
    uniqueTracks: e.tracks.size,
    uniqueArtists: e.artistsSet.size,
    artists: [...e.artistsSet].join(", "),
  }));

  const byProductType = finalizeList(productTypeMap, totalRoyaltyScaled, (e) => ({
    code: e.code,
    uniqueTracks: e.tracks.size,
    uniqueCountries: e.countries.size,
  }));

  const byTrack = finalizeList(trackMap, totalRoyaltyScaled, (e) => ({
    isrc: e.isrc,
    song: e.song,
    artists: formatCommaSeparatedNames(e.artists),
    album: e.album,
    label: e.label,
    uniqueCountries: e.countries.size,
    productTypes: [...e.productTypes.keys()].sort(),
  }));

  const byArtist = finalizeList(artistMap, totalRoyaltyScaled, (e) => ({
    name: e.name,
    displayName: formatCommaSeparatedNames(e.name),
    uniqueTracks: e.tracks.size,
    uniqueCountries: e.countries.size,
  }));

  const byComposer = finalizeList(composerMap, totalRoyaltyScaled, (e) => ({
    name: formatCommaSeparatedNames(e.name),
    uniqueTracks: e.tracks.size,
  }));

  const byAlbum = finalizeList(albumMap, totalRoyaltyScaled, (e) => ({
    name: e.name,
    artists: [...e.artistsSet].join(", "),
    uniqueTracks: e.tracks.size,
    productTypes: [...e.productTypes.keys()].sort(),
  }));

  const byRoyaltyMonth = [...monthMap.values()]
    .map((e) => ({
      month: e.month,
      periodKey: e.periodKey,
      year: e.year,
      monthNum: e.monthNum,
      monthShort: e.monthShort,
      label: e.label,
      shortLabel: e.shortLabel,
      sortOrder: e.sortOrder,
      count: e.count,
      streams: e.streams,
      royaltyScaled: e.royaltyScaled,
      royaltyNum: scaledToNumber(e.royaltyScaled),
      sharePct: percentOfScaled(e.royaltyScaled, totalRoyaltyScaled),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.month.localeCompare(b.month));

  const byRoyaltyYear = [...yearMap.values()]
    .map((e) => ({
      year: e.year,
      monthsCount: e.months.size,
      count: e.count,
      streams: e.streams,
      royaltyScaled: e.royaltyScaled,
      royaltyNum: scaledToNumber(e.royaltyScaled),
      sharePct: percentOfScaled(e.royaltyScaled, totalRoyaltyScaled),
    }))
    .sort((a, b) => a.year.localeCompare(b.year));

  const namedAlbumsCount = byAlbum.filter((a) => a.name !== "(Unspecified)").length;
  const currentReportingPeriod =
    byRoyaltyMonth.length > 0
      ? byRoyaltyMonth[byRoyaltyMonth.length - 1].label
      : null;

  const byDsp = finalizeList(dspMap, totalRoyaltyScaled, (e) => {
    const topSongs = [...e.songMap.values()]
      .sort((a, b) => compareScaled(b.royaltyScaled, a.royaltyScaled) || b.streams - a.streams)
      .slice(0, 10)
      .map((s) => ({
        isrc: s.isrc,
        song: s.song,
        artists: formatCommaSeparatedNames(s.artists),
        album: s.album,
        count: s.count,
        streams: s.streams,
        royaltyScaled: s.royaltyScaled,
        royaltyNum: scaledToNumber(s.royaltyScaled),
        sharePct: percentOfScaled(s.royaltyScaled, e.royaltyScaled),
      }));

    return {
      platform: e.platform,
      uniqueTracks: e.tracks.size,
      uniqueCountries: e.countries.size,
      dspIds: [...e.dspIds].sort(),
      topSongs,
    };
  });

  const byLanguage = finalizeList(languageMap, totalRoyaltyScaled, (e) => ({
    name: e.name,
  }));

  const byGenre = finalizeList(genreMap, totalRoyaltyScaled, (e) => ({
    name: e.name,
  }));

  const byMood = finalizeList(moodMap, totalRoyaltyScaled, (e) => ({
    name: e.name,
  }));

  const columnPopulation = METADATA_COLUMNS.map((col) => ({
    header: col.header,
    key: col.key,
    populated: populatedCounts[col.key],
    empty: rows.length - populatedCounts[col.key],
    required: col.required,
  }));

  return {
    recordCount: rows.length,
    totalStreams,
    totalRoyaltyScaled,
    totalRoyaltyNum: scaledToNumber(totalRoyaltyScaled),
    upcScientificCount,
    upcEmptyCount,
    distinctUsers: [...distinctUsers],
    namedAlbumsCount,
    hasReportingPeriod: byRoyaltyMonth.length > 0,
    hasPlatformData: byDsp.length > 0,
    currentReportingPeriod,
    byCountry,
    byLabel,
    byUserId,
    byProductType,
    byTrack,
    byArtist,
    byComposer,
    byAlbum,
    byRoyaltyMonth,
    byRoyaltyYear,
    byDsp,
    byLanguage,
    byGenre,
    byMood,
    columnPopulation,
    emptyColumnHeaders: columnPopulation
      .filter((c) => rows.length > 0 && c.populated === 0)
      .map((c) => c.header),
  };
}

const ANALYTICS_SCALED_LIST_KEYS = [
  "byCountry",
  "byLabel",
  "byUserId",
  "byProductType",
  "byTrack",
  "byArtist",
  "byComposer",
  "byAlbum",
  "byRoyaltyMonth",
  "byRoyaltyYear",
  "byDsp",
  "byLanguage",
  "byGenre",
  "byMood",
];

/**
 * Serializes a single normalized record into JSON-safe shape (converting BigInt royaltyScaled to string).
 */
export function serializeRecord(r) {
  return {
    ...r,
    royaltyScaled:
      typeof r.royaltyScaled === "bigint"
        ? r.royaltyScaled.toString()
        : String(r.royaltyScaled ?? "0"),
  };
}

/**
 * Restores BigInt precision on a hydrated JSON record.
 */
export function hydrateRecord(r) {
  return {
    ...r,
    royaltyScaled: BigInt(r.royaltyScaled ?? "0"),
  };
}

function mapScaledArrays(analytics, transformFn) {
  const out = {
    ...analytics,
    totalRoyaltyScaled: transformFn(analytics.totalRoyaltyScaled),
  };
  for (const key of ANALYTICS_SCALED_LIST_KEYS) {
    if (Array.isArray(analytics[key])) {
      out[key] = analytics[key].map((item) => ({
        ...item,
        royaltyScaled: transformFn(item.royaltyScaled),
        ...(Array.isArray(item.topSongs)
          ? {
              topSongs: item.topSongs.map((s) => ({
                ...s,
                royaltyScaled: transformFn(s.royaltyScaled),
              })),
            }
          : {}),
      }));
    }
  }
  return out;
}

export function serializeAnalytics(analytics) {
  return mapScaledArrays(analytics, (val) =>
    typeof val === "bigint" ? val.toString() : String(val ?? "0")
  );
}

export function hydrateAnalytics(payload) {
  if (!payload) return null;
  return mapScaledArrays(payload, (val) => BigInt(val ?? "0"));
}
