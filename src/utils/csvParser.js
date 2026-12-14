/**
 * RFC-4180 compliant CSV parser and serializer.
 * Keeps all cells strictly as raw strings so identifiers (upc, ISRC) and
 * high-precision decimals (Royalty) are never silently mangled before validation.
 */

/**
 * Parses raw CSV text into an array of { lineNumber, cells } entries.
 * Strips UTF-8 BOM and ignores completely empty trailing lines.
 */
export function parseCsvText(rawText) {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let lineNumber = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") lineNumber++;
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        if (text[i + 1] === "\n") i++;
        row.push(field);
        rows.push({ lineNumber: rowStartLine, cells: row });
        row = [];
        field = "";
        lineNumber++;
        rowStartLine = lineNumber;
      } else if (ch === "\n") {
        row.push(field);
        rows.push({ lineNumber: rowStartLine, cells: row });
        row = [];
        field = "";
        lineNumber++;
        rowStartLine = lineNumber;
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push({ lineNumber: rowStartLine, cells: row });
  }

  // Filter blank lines (e.g., final newline)
  return rows.filter((entry) => entry.cells.some((cell) => cell.trim() !== ""));
}

/**
 * Escapes a single CSV field according to RFC-4180.
 */
export function escapeCsvCell(value) {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes headers and row objects/arrays into a UTF-8 CSV string.
 */
export function serializeCsv(headers, rowObjects) {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rowObjects) {
    if (Array.isArray(row)) {
      lines.push(row.map(escapeCsvCell).join(","));
    } else {
      lines.push(headers.map((h) => escapeCsvCell(row[h] ?? "")).join(","));
    }
  }
  return lines.join("\r\n");
}
