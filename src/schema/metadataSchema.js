/**
 * Canonical 21-column schema for the TKD Royalty Metadata CSV/Excel format.
 * Preserves exact source column names and ordering while providing normalized
 * internal property keys for application state, analytics, and UI rendering.
 */

export const METADATA_COLUMNS = [
  { key: "country", header: "Country", required: true, type: "country", defaultVisible: true, description: "ISO country/territory code (2-letter)" },
  { key: "label", header: "Label", required: true, type: "string", defaultVisible: true, description: "Record label name" },
  { key: "user", header: "User", required: true, type: "string", defaultVisible: false, description: "Account/company entity name (distinct from User ID)" },
  { key: "userId", header: "User ID", required: true, type: "string", defaultVisible: true, description: "Account/sub-user identifier (subject to confirmed mapping)" },
  { key: "productType", header: "Product Type", required: true, type: "string", defaultVisible: true, description: "Source product/tier code preserved verbatim" },
  { key: "upc", header: "upc", required: false, type: "identifier", defaultVisible: false, description: "Universal Product Code preserved as text" },
  { key: "isrc", header: "ISRC", required: true, type: "identifier", defaultVisible: true, description: "International Standard Recording Code preserved as text" },
  { key: "song", header: "Song", required: true, type: "string", defaultVisible: true, description: "Track title" },
  { key: "artists", header: "Artists (Singers)", required: true, type: "string", defaultVisible: true, description: "Performing artist(s)" },
  { key: "composer", header: "Composer", required: false, type: "string", defaultVisible: false, description: "Track composer(s)" },
  { key: "album", header: "Album", required: false, type: "string", defaultVisible: false, description: "Release/album title" },
  { key: "producer", header: "Producer", required: false, type: "string", defaultVisible: false, description: "Track producer(s)" },
  { key: "stream", header: "Stream", required: true, type: "integer", defaultVisible: true, description: "Stream count (business definition pending confirmation)" },
  { key: "royalty", header: "Royalty", required: true, type: "decimal", defaultVisible: true, description: "Raw royalty amount (no currency specified)" },
  { key: "language", header: "Language", required: false, type: "string", defaultVisible: false, description: "Optional language metadata" },
  { key: "genre", header: "Genre", required: false, type: "string", defaultVisible: false, description: "Optional genre metadata" },
  { key: "mood", header: "Mood", required: false, type: "string", defaultVisible: false, description: "Optional mood metadata" },
  { key: "releaseDate", header: "Release Date", required: false, type: "date", defaultVisible: false, description: "Optional release date" },
  { key: "royaltyMonth", header: "Royalty Month", required: false, type: "month", defaultVisible: false, description: "Optional reporting month" },
  { key: "dspPlatform", header: "DSP (Platform)", required: false, type: "string", defaultVisible: false, description: "Optional DSP / streaming platform" },
  { key: "dspId", header: "DSP ID", required: false, type: "string", defaultVisible: false, description: "Optional DSP identifier" },
];

export const METADATA_HEADERS = METADATA_COLUMNS.map((c) => c.header);

export const OPTIONAL_EMPTY_TRACKED_KEYS = [
  "language",
  "genre",
  "mood",
  "releaseDate",
  "royaltyMonth",
  "dspPlatform",
  "dspId",
];

export const LEGACY_EXCEL_HEADERS = [
  "Transaction ID",
  "Transaction Date",
  "Country",
  "Country Code",
  "Royalty Type",
  "Royalty Amount",
  "Currency",
  "Transaction Status",
];

const SCIENTIFIC_NOTATION_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)[eE][+-]?\d+$/;

export function isScientificNotation(value) {
  if (value === null || value === undefined) return false;
  return SCIENTIFIC_NOTATION_RE.test(String(value).trim());
}

/**
 * Reconstructs the exact 21-column source object preserving original column names and ordering.
 */
export function recordToSourceObject(record) {
  const out = {};
  for (const col of METADATA_COLUMNS) {
    if (col.key === "stream") {
      out[col.header] = record.streamRaw ?? String(record.stream ?? "");
    } else if (col.key === "royalty") {
      out[col.header] = record.royaltyRaw ?? "";
    } else {
      out[col.header] = record[col.key] ?? "";
    }
  }
  return out;
}

/**
 * Builds the canonical 21-field transaction composite key used for duplicate detection.
 * Includes Stream, canonical Royalty, and optional reporting/DSP fields so rows with identical
 * track metadata (e.g. same ISRC/Country/Product Type) but different Stream or Royalty values
 * are treated as distinct transactions rather than false-positive duplicates.
 */
export function buildTransactionDuplicateKey(record) {
  return [
    String(record.country ?? "").trim().toUpperCase(),
    String(record.label ?? "").trim(),
    String(record.user ?? "").trim(),
    String(record.userId ?? "").trim(),
    String(record.productType ?? "").trim(),
    String(record.upc ?? "").trim(),
    String(record.isrc ?? "").trim().toUpperCase(),
    String(record.song ?? "").trim(),
    String(record.artists ?? "").trim(),
    String(record.composer ?? "").trim(),
    String(record.album ?? "").trim(),
    String(record.producer ?? "").trim(),
    String(record.stream ?? 0),
    String(record.royaltyScaled ?? "0"),
    String(record.language ?? "").trim(),
    String(record.genre ?? "").trim(),
    String(record.mood ?? "").trim(),
    String(record.releaseDate ?? "").trim(),
    String(record.royaltyMonth ?? "").trim(),
    String(record.dspPlatform ?? "").trim(),
    String(record.dspId ?? "").trim(),
  ].join("\x1f");
}

let regionDisplayNames = null;
try {
  if (typeof Intl !== "undefined" && Intl.DisplayNames) {
    regionDisplayNames = new Intl.DisplayNames(["en"], { type: "region" });
  }
} catch {
  regionDisplayNames = null;
}

const countryNameCache = new Map();

export function getCountryDisplayName(code) {
  const clean = String(code ?? "").trim().toUpperCase();
  if (!clean) return "";
  if (countryNameCache.has(clean)) return countryNameCache.get(clean);
  let name = clean;
  if (regionDisplayNames && /^[A-Z]{2}$/.test(clean)) {
    try {
      name = regionDisplayNames.of(clean) || clean;
    } catch {
      name = clean;
    }
  }
  countryNameCache.set(clean, name);
  return name;
}
