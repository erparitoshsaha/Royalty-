import * as XLSX from "xlsx";
import {
  METADATA_COLUMNS,
  METADATA_HEADERS,
  LEGACY_EXCEL_HEADERS,
  buildTransactionDuplicateKey,
  isScientificNotation,
  recordToSourceObject,
} from "../schema/metadataSchema.js";
import { parseDecimalToScaled } from "./decimal.js";
import { parseCsvText, serializeCsv } from "./csvParser.js";

const COUNTRY_CODE_RE = /^[A-Za-z]{2}$/;
const ISRC_RE = /^[A-Za-z0-9-]{5,24}$/;
const INTEGER_RE = /^\d+$/;

function readExcelSheetAsGrid(ws) {
  const ref = ws["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const grid = [];

  // Read header row first to know which columns are identifier vs numeric
  const headerRow = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    const addr = XLSX.utils.encode_cell({ r: range.s.r, c });
    const cell = ws[addr];
    headerRow.push(cell ? String(cell.w ?? cell.v ?? "").trim() : "");
  }
  grid.push({ lineNumber: range.s.r + 1, cells: headerRow });

  const identifierHeaders = new Set(["upc", "ISRC", "DSP ID", "User ID"]);
  const numericHeaders = new Set(["Stream", "Royalty"]);

  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const rowCells = [];
    let nonEmpty = false;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      const headerName = headerRow[c - range.s.c] || "";
      let val = "";
      if (cell) {
        if (identifierHeaders.has(headerName)) {
          // Preserve displayed text (e.g. "8.91E+12" or full string UPC/ISRC) without numeric conversion
          val = String(cell.w ?? cell.v ?? "");
        } else if (numericHeaders.has(headerName) && cell.t === "n") {
          // Preserve full floating-point digits rather than truncated display format
          val = String(cell.v);
        } else {
          val = String(cell.w ?? cell.v ?? "");
        }
      }
      if (val.trim() !== "") nonEmpty = true;
      rowCells.push(val);
    }
    if (nonEmpty) {
      grid.push({ lineNumber: r + 1, cells: rowCells });
    }
  }
  return grid;
}

function adaptLegacyExcelGrid(grid) {
  const header = grid[0].cells.map((h) => h.trim());
  const colIdx = Object.fromEntries(header.map((h, i) => [h, i]));
  const adaptedRows = grid.slice(1).map((entry) => {
    const get = (name) => String(entry.cells[colIdx[name]] ?? "").trim();
    const txDate = get("Transaction Date");
    const legacyRow = new Array(METADATA_HEADERS.length).fill("");
    legacyRow[0] = get("Country Code").toUpperCase(); // Country
    legacyRow[1] = "Legacy Excel Import"; // Label
    legacyRow[2] = "Legacy Import"; // User
    legacyRow[3] = "LEGACY-IMPORT"; // User ID
    legacyRow[4] = get("Royalty Type") || "UNKNOWN"; // Product Type
    legacyRow[5] = ""; // upc
    legacyRow[6] = get("Transaction ID") || `LEGACY-${entry.lineNumber}`; // ISRC fallback
    legacyRow[7] = get("Transaction ID") || `Record ${entry.lineNumber}`; // Song
    legacyRow[8] = "Unspecified (Legacy Excel)"; // Artists (Singers)
    legacyRow[9] = ""; // Composer
    legacyRow[10] = ""; // Album
    legacyRow[11] = ""; // Producer
    legacyRow[12] = "0"; // Stream
    legacyRow[13] = get("Royalty Amount"); // Royalty
    legacyRow[18] = txDate ? txDate.slice(0, 7) : ""; // Royalty Month
    return { lineNumber: entry.lineNumber, cells: legacyRow };
  });

  return {
    header: [...METADATA_HEADERS],
    rows: adaptedRows,
    legacyMapped: true,
    headerOrderExact: true,
  };
}

function buildSourceRowObject(cells, colIndexByHeader) {
  const obj = {};
  for (const header of METADATA_HEADERS) {
    const idx = colIndexByHeader.get(header);
    obj[header] = idx !== undefined && idx < cells.length ? String(cells[idx] ?? "") : "";
  }
  return obj;
}

function validateAndNormalizeRow(cells, rowNumber, headerCount, colIndexByHeader, idPrefix) {
  const errors = [];
  const sourceRow = buildSourceRowObject(cells, colIndexByHeader);

  if (cells.length !== headerCount) {
    errors.push(`Column count mismatch: expected ${headerCount}, found ${cells.length}`);
  }

  const getTrimmed = (header) => String(sourceRow[header] ?? "").trim();
  const getRaw = (header) => String(sourceRow[header] ?? "");

  const countryRaw = getTrimmed("Country");
  if (!countryRaw) {
    errors.push("Missing Country");
  } else if (!COUNTRY_CODE_RE.test(countryRaw)) {
    errors.push(`Invalid Country code "${countryRaw}" (expected 2-letter ISO code)`);
  }

  const label = getRaw("Label");
  if (!label.trim()) errors.push("Missing Label");

  const user = getRaw("User");
  if (!user.trim()) errors.push("Missing User");

  const userId = getRaw("User ID");
  if (!userId.trim()) errors.push("Missing User ID");

  const productType = getRaw("Product Type");
  if (!productType.trim()) errors.push("Missing Product Type");

  // Identifiers preserved verbatim as text
  const upc = getRaw("upc");
  const upcTrimmed = upc.trim();
  const upcScientific = upcTrimmed !== "" && isScientificNotation(upcTrimmed);

  const isrcRaw = getRaw("ISRC");
  const isrcTrimmed = isrcRaw.trim();
  if (!isrcTrimmed) {
    errors.push("Missing ISRC");
  } else if (!ISRC_RE.test(isrcTrimmed)) {
    errors.push(`Invalid ISRC identifier "${isrcTrimmed}"`);
  }

  const song = getRaw("Song");
  if (!song.trim()) errors.push("Missing Song");

  const artists = getRaw("Artists (Singers)");
  if (!artists.trim()) errors.push("Missing Artists (Singers)");

  const composer = getRaw("Composer");
  const album = getRaw("Album");
  const producer = getRaw("Producer");

  const streamRaw = getTrimmed("Stream");
  let streamNum = 0;
  if (!streamRaw) {
    errors.push("Missing Stream");
  } else if (!INTEGER_RE.test(streamRaw)) {
    errors.push(`Invalid Stream count "${streamRaw}" (expected non-negative integer)`);
  } else {
    streamNum = Number(streamRaw);
    if (!Number.isSafeInteger(streamNum)) {
      errors.push(`Stream count "${streamRaw}" exceeds safe integer range`);
    }
  }

  const royaltyRaw = getTrimmed("Royalty");
  let royaltyScaled = 0n;
  if (!royaltyRaw) {
    errors.push("Missing Royalty");
  } else {
    const parsedRoyalty = parseDecimalToScaled(royaltyRaw);
    if (!parsedRoyalty.ok) {
      errors.push(`Invalid Royalty "${royaltyRaw}": ${parsedRoyalty.error}`);
    } else if (parsedRoyalty.scaled < 0n) {
      errors.push(`Negative Royalty "${royaltyRaw}" is not allowed`);
    } else {
      royaltyScaled = parsedRoyalty.scaled;
    }
  }

  const language = getRaw("Language");
  const genre = getRaw("Genre");
  const mood = getRaw("Mood");
  const releaseDate = getRaw("Release Date");
  if (releaseDate.trim() && Number.isNaN(Date.parse(releaseDate.trim()))) {
    errors.push(`Invalid Release Date "${releaseDate.trim()}"`);
  }
  const royaltyMonth = getRaw("Royalty Month");
  const dspPlatform = getRaw("DSP (Platform)");
  const dspId = getRaw("DSP ID");

  if (errors.length > 0) {
    return {
      ok: false,
      rowNumber,
      sourceRow,
      errors,
      reason: errors.join("; "),
    };
  }

  const normalized = {
    id: `${idPrefix}-${rowNumber}`,
    sourceRowNumber: rowNumber,
    country: countryRaw.toUpperCase(),
    label: label.trim(),
    user: user.trim(),
    userId: userId.trim(),
    productType: productType.trim(),
    upc: upcTrimmed,
    isrc: isrcTrimmed.toUpperCase(),
    song,
    artists,
    composer,
    album,
    producer,
    stream: streamNum,
    streamRaw,
    royaltyRaw,
    royaltyScaled,
    language: language.trim(),
    genre: genre.trim(),
    mood: mood.trim(),
    releaseDate: releaseDate.trim(),
    royaltyMonth: royaltyMonth.trim(),
    dspPlatform: dspPlatform.trim(),
    dspId: dspId.trim(),
    upcScientific,
  };

  normalized.duplicateKey = buildTransactionDuplicateKey(normalized);

  return {
    ok: true,
    record: normalized,
    sourceRow,
  };
}

/**
 * Parses and validates an uploaded CSV or Excel file against the 21-column TKD Metadata format.
 * Also supports legacy 8-column Excel workbooks by adapting them into the canonical structure.
 */
export async function parseAndValidateFile(file, existingRecords = [], importMode = "replace") {
  const name = file.name || "uploaded_file";
  const lower = name.toLowerCase();
  const isCsv = lower.endsWith(".csv");
  const isExcel = lower.endsWith(".xlsx") || lower.endsWith(".xls");

  if (!isCsv && !isExcel) {
    throw new Error("Unsupported file format. Please upload a .csv, .xlsx, or .xls file.");
  }

  let header = [];
  let dataRows = [];
  let legacyMapped = false;
  let headerOrderExact = true;

  if (isCsv) {
    const text = await file.text();
    const parsed = parseCsvText(text);
    if (parsed.length === 0) {
      throw new Error("The uploaded CSV file is empty.");
    }
    header = parsed[0].cells.map((h) => h.trim());
    dataRows = parsed.slice(1);
  } else {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array", raw: false });
    if (!wb.SheetNames.length) {
      throw new Error("The uploaded Excel workbook contains no worksheets.");
    }

    // Prefer a sheet matching all 21 METADATA_HEADERS (e.g. "Transactions"), fallback to Sheet 0
    let chosenSheet = wb.Sheets[wb.SheetNames[0]];
    for (const sName of wb.SheetNames) {
      const candidateGrid = readExcelSheetAsGrid(wb.Sheets[sName]);
      if (candidateGrid.length > 0) {
        const candHeaders = new Set(candidateGrid[0].cells.map((c) => c.trim()));
        if (METADATA_HEADERS.every((h) => candHeaders.has(h))) {
          chosenSheet = wb.Sheets[sName];
          break;
        }
      }
    }

    const grid = readExcelSheetAsGrid(chosenSheet);
    if (grid.length === 0) {
      throw new Error("The selected worksheet is empty.");
    }

    const rawHeader = grid[0].cells.map((h) => h.trim());
    const rawHeaderSet = new Set(rawHeader);
    const matchesPrimary = METADATA_HEADERS.every((h) => rawHeaderSet.has(h));
    const matchesLegacy = !matchesPrimary && LEGACY_EXCEL_HEADERS.every((h) => rawHeaderSet.has(h));

    if (matchesLegacy) {
      const adapted = adaptLegacyExcelGrid(grid);
      header = adapted.header;
      dataRows = adapted.rows;
      legacyMapped = true;
      headerOrderExact = true;
    } else {
      header = rawHeader;
      dataRows = grid.slice(1);
    }
  }

  // Validate required 21 headers
  const colIndexByHeader = new Map();
  const duplicateHeaders = [];
  header.forEach((h, idx) => {
    if (!h) return;
    if (colIndexByHeader.has(h)) duplicateHeaders.push(h);
    else colIndexByHeader.set(h, idx);
  });

  if (duplicateHeaders.length > 0) {
    throw new Error(`Duplicate column headers detected: ${duplicateHeaders.join(", ")}`);
  }

  const missingHeaders = METADATA_HEADERS.filter((h) => !colIndexByHeader.has(h));
  if (missingHeaders.length > 0) {
    throw new Error(
      `Missing required metadata columns (${missingHeaders.length}): ${missingHeaders.join(", ")}. Expected exact 21 columns: ${METADATA_HEADERS.join(", ")}`
    );
  }

  headerOrderExact = METADATA_HEADERS.every((h, idx) => colIndexByHeader.get(h) === idx);
  const extraHeaders = header.filter((h) => h && !METADATA_HEADERS.includes(h));

  const existingKeyMap = new Map();
  if (importMode === "append") {
    existingRecords.forEach((r, idx) => {
      const key = r.duplicateKey || buildTransactionDuplicateKey(r);
      if (!existingKeyMap.has(key)) {
        existingKeyMap.set(key, r.sourceRowNumber || idx + 1);
      }
    });
  }

  const intraFileKeyMap = new Map();
  const validRecords = [];
  const invalidRows = [];
  const duplicateRows = [];
  let upcScientificCount = 0;
  let upcEmptyCount = 0;

  const populatedCounts = Object.fromEntries(METADATA_COLUMNS.map((c) => [c.key, 0]));
  const batchPrefix = `imp-${Date.now().toString(36)}`;

  for (const rowEntry of dataRows) {
    const res = validateAndNormalizeRow(
      rowEntry.cells,
      rowEntry.lineNumber,
      header.length,
      colIndexByHeader,
      batchPrefix
    );

    if (!res.ok) {
      invalidRows.push({
        rejectionType: "Validation Error",
        rowNumber: res.rowNumber,
        sourceRow: res.sourceRow,
        errors: res.errors,
        reason: res.reason,
      });
      continue;
    }

    const rec = res.record;

    // Duplicate detection using full 21-field transaction signature
    if (intraFileKeyMap.has(rec.duplicateKey)) {
      const firstRow = intraFileKeyMap.get(rec.duplicateKey);
      duplicateRows.push({
        rejectionType: "Duplicate Record",
        rowNumber: rec.sourceRowNumber,
        sourceRow: res.sourceRow,
        reason: `Exact 21-field duplicate of row #${firstRow} in uploaded file`,
        duplicateOfRow: firstRow,
      });
      continue;
    }

    if (importMode === "append" && existingKeyMap.has(rec.duplicateKey)) {
      duplicateRows.push({
        rejectionType: "Duplicate Record",
        rowNumber: rec.sourceRowNumber,
        sourceRow: res.sourceRow,
        reason: `Exact 21-field duplicate already exists in active dataset (row #${existingKeyMap.get(rec.duplicateKey)})`,
        duplicateOfRow: existingKeyMap.get(rec.duplicateKey),
      });
      continue;
    }

    intraFileKeyMap.set(rec.duplicateKey, rec.sourceRowNumber);
    if (rec.upcScientific) upcScientificCount++;
    if (!rec.upc) upcEmptyCount++;

    for (const col of METADATA_COLUMNS) {
      const val = col.key === "stream" ? rec.streamRaw : col.key === "royalty" ? rec.royaltyRaw : rec[col.key];
      if (String(val ?? "").trim() !== "") {
        populatedCounts[col.key]++;
      }
    }

    validRecords.push(rec);
  }

  const emptyColumns = METADATA_COLUMNS.filter(
    (col) => validRecords.length > 0 && populatedCounts[col.key] === 0
  ).map((c) => c.header);

  const rejectedRows = [
    ...invalidRows,
    ...duplicateRows,
  ].sort((a, b) => a.rowNumber - b.rowNumber);

  return {
    fileName: name,
    fileType: isCsv ? "CSV" : legacyMapped ? "Excel (Legacy Mapped)" : "Excel",
    importMode,
    legacyMapped,
    headerOrderExact,
    extraHeaders,
    detectedHeaders: header,
    totalRecords: dataRows.length,
    validCount: validRecords.length,
    invalidCount: invalidRows.length,
    duplicateCount: duplicateRows.length,
    upcScientificCount,
    upcEmptyCount,
    emptyColumns,
    validRecords,
    invalidRows,
    duplicateRows,
    rejectedRows,
  };
}

/**
 * Builds the rejected rows CSV string (validation errors + duplicates + all 21 columns).
 */
export function buildRejectedRowsCsvText(previewResult) {
  if (!previewResult || !previewResult.rejectedRows?.length) return "";
  const headers = ["Rejection Type", "Source Row #", "Error / Duplicate Reason", ...METADATA_HEADERS];
  const rows = previewResult.rejectedRows.map((item) => {
    const base = item.sourceRow || recordToSourceObject({});
    return {
      "Rejection Type": item.rejectionType,
      "Source Row #": item.rowNumber,
      "Error / Duplicate Reason": item.reason,
      ...base,
    };
  });
  return serializeCsv(headers, rows);
}

/**
 * Exports all rejected rows (both validation errors and duplicates) with error descriptions
 * and all 21 original metadata columns preserved.
 */
export function exportRejectedRowsCsv(previewResult, options = {}) {
  const csv = buildRejectedRowsCsvText(previewResult);
  if (!csv) return "";
  if (options?.returnText) return csv;
  const baseName = (previewResult.fileName || "import").replace(/\.[^.]+$/, "");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${baseName}_rejected_rows.csv`;
  link.click();
  URL.revokeObjectURL(url);
  return csv;
}
