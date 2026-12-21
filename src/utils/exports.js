import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import {
  METADATA_HEADERS,
  recordToSourceObject,
} from "../schema/metadataSchema.js";
import {
  formatCount,
  formatScaledDecimal,
  scaledToExactString,
  scaledToNumber,
} from "./decimal.js";
import { formatCommaSeparatedNames } from "./analytics.js";
import { serializeCsv } from "./csvParser.js";

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function getExportSourceLabel(datasetInfo) {
  if (datasetInfo?.dataClassification === "production") {
    return datasetInfo?.label || "Production Royalty Dataset";
  }
  if (
    datasetInfo?.isDemo ||
    datasetInfo?.dataClassification === "demo" ||
    datasetInfo?.sourceType === "demo-working" ||
    datasetInfo?.sourceType === "demo-fixture"
  ) {
    return "DEMO WORKING DATASET (Metadata-Format.csv — Non-Production)";
  }
  return datasetInfo?.label || "Active Royalty Dataset";
}

/**
 * Exports an Excel workbook with the exact required sheets from currently filtered data:
 * Summary, Country Breakdown, Label Breakdown, Product Type Breakdown, Track Breakdown, Transactions.
 */
export function exportWorkbookXlsx({
  rows,
  analytics,
  datasetInfo,
  filterSummary,
  fileName = "TKD_Royalty_Report.xlsx",
}) {
  const wb = XLSX.utils.book_new();
  const sourceBanner = getExportSourceLabel(datasetInfo);

  const summaryRows = [
    { Metric: "Dataset Source", Value: sourceBanner },
    { Metric: "Dataset File", Value: datasetInfo?.fileName || "N/A" },
    { Metric: "Export Generated", Value: new Date().toISOString() },
    { Metric: "Active Filters", Value: filterSummary || "None (all loaded records)" },
    { Metric: "Filtered Transactions", Value: analytics.recordCount },
    { Metric: "Total Streams (raw count)", Value: analytics.totalStreams },
    {
      Metric: "Total Royalty (currency unspecified)",
      Value: scaledToExactString(analytics.totalRoyaltyScaled),
    },
    { Metric: "Countries", Value: analytics.byCountry.length },
    { Metric: "Labels", Value: analytics.byLabel.length },
    { Metric: "User IDs", Value: analytics.byUserId.length },
    { Metric: "Product Types", Value: analytics.byProductType.length },
    { Metric: "Unique Tracks (ISRC)", Value: analytics.byTrack.length },
    { Metric: "Unique Artists", Value: analytics.byArtist.length },
    {
      Metric: "UPC Scientific Notation Rows",
      Value: analytics.upcScientificCount,
    },
    {
      Metric: "Empty Source Columns",
      Value: analytics.emptyColumnHeaders.length
        ? analytics.emptyColumnHeaders.join(", ")
        : "None",
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), "Summary");

  const countrySheetRows = analytics.byCountry.map((c) => ({
    Country: c.code,
    "Region Name": c.name,
    Transactions: c.count,
    "Unique Tracks": c.uniqueTracks,
    "Unique Labels": c.uniqueLabels,
    "Top Product Type": c.topProductType,
    Stream: c.streams,
    Royalty: scaledToNumber(c.royaltyScaled),
    "Royalty Exact": scaledToExactString(c.royaltyScaled),
    "Share (%)": c.sharePct,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(countrySheetRows),
    "Country Breakdown"
  );

  const labelSheetRows = analytics.byLabel.map((l) => ({
    Label: l.name,
    "Artists (Singers)": l.artists || "",
    "Unique Artists": l.uniqueArtists ?? 0,
    Transactions: l.count,
    "Unique Tracks": l.uniqueTracks,
    "Unique Countries": l.uniqueCountries,
    Stream: l.streams,
    Royalty: scaledToNumber(l.royaltyScaled),
    "Royalty Exact": scaledToExactString(l.royaltyScaled),
    "Share (%)": l.sharePct,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(labelSheetRows),
    "Label Breakdown"
  );

  const productTypeSheetRows = analytics.byProductType.map((p) => ({
    "Product Type": p.code,
    Transactions: p.count,
    "Unique Tracks": p.uniqueTracks,
    "Unique Countries": p.uniqueCountries,
    Stream: p.streams,
    Royalty: scaledToNumber(p.royaltyScaled),
    "Royalty Exact": scaledToExactString(p.royaltyScaled),
    "Share (%)": p.sharePct,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(productTypeSheetRows),
    "Product Type Breakdown"
  );

  const trackSheetRows = analytics.byTrack.map((t) => ({
    ISRC: t.isrc,
    Song: t.song,
    "Artists (Singers)": formatCommaSeparatedNames(t.artists),
    Album: t.album,
    Label: t.label,
    Transactions: t.count,
    Stream: t.streams,
    Royalty: scaledToNumber(t.royaltyScaled),
    "Royalty Exact": scaledToExactString(t.royaltyScaled),
    "Share (%)": t.sharePct,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(trackSheetRows),
    "Track Breakdown"
  );

  if (Array.isArray(analytics.byDsp) && analytics.byDsp.length > 0) {
    const dspSheetRows = analytics.byDsp.map((p) => ({
      Platform: p.platform,
      "DSP ID(s)": (p.dspIds || []).join(", "),
      Songs: p.uniqueTracks ?? 0,
      Countries: p.uniqueCountries ?? 0,
      Transactions: p.count,
      Stream: p.streams,
      Royalty: scaledToNumber(p.royaltyScaled),
      "Royalty Exact": scaledToExactString(p.royaltyScaled),
      "Share (%)": p.sharePct,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(dspSheetRows),
      "Platform Breakdown"
    );
  }

  // Transactions sheet: exact 21 original columns, keeping upc & ISRC as text
  const txRows = rows.map((r) => {
    const obj = recordToSourceObject(r);
    obj.Stream = r.stream;
    obj.Royalty = scaledToNumber(r.royaltyScaled);
    return obj;
  });
  const txSheet = XLSX.utils.json_to_sheet(txRows, { header: METADATA_HEADERS });
  // Enforce string cell type ('s') on upc (col 5) and ISRC (col 6)
  if (txSheet["!ref"]) {
    const range = XLSX.utils.decode_range(txSheet["!ref"]);
    for (let rIdx = 1; rIdx <= range.e.r; rIdx++) {
      for (const cIdx of [5, 6]) {
        const addr = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });
        if (txSheet[addr]) {
          txSheet[addr].t = "s";
          txSheet[addr].v = String(txSheet[addr].v ?? "");
        }
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, txSheet, "Transactions");

  XLSX.writeFile(wb, fileName);
}

/**
 * Exports filtered transactions in the exact 21-column metadata CSV format.
 */
export function exportMetadataCsv({ rows, filename = "TKD_Royalty_Transactions.csv" }) {
  const sourceObjects = rows.map(recordToSourceObject);
  const csv = serializeCsv(METADATA_HEADERS, sourceObjects);
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8;" }), filename);
}

/**
 * Generates a readable multi-section PDF report containing summary metrics,
 * selected filters, data quality disclosures, and top breakdowns.
 */
export function exportRoyaltyPdf({
  analytics,
  datasetInfo,
  filterSummary,
  fileName = "TKD_Royalty_Report.pdf",
  reportTitle = "TKD Royalty Analytics Report",
}) {
  const JsPDF = jsPDF?.jsPDF || jsPDF;
  const pdf = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageHeight = pdf.internal.pageSize.getHeight();
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 14;
  const maxWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (needed = 12) => {
    if (y + needed > pageHeight - 14) {
      pdf.addPage();
      y = 16;
    }
  };

  const drawSectionTitle = (title) => {
    ensureSpace(14);
    pdf.setFillColor(240, 242, 255);
    pdf.rect(margin, y - 4, maxWidth, 7, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10);
    pdf.setTextColor(40, 49, 73);
    pdf.text(title, margin + 2, y + 1);
    y += 8;
  };

  const drawSimpleTable = (headers, colWidths, rows, limit = 15) => {
    ensureSpace(14);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.setTextColor(105, 114, 132);
    let x = margin;
    headers.forEach((h, i) => {
      pdf.text(String(h), x, y);
      x += colWidths[i];
    });
    y += 2;
    pdf.setDrawColor(233, 235, 241);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 4;

    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(48, 57, 77);
    const slice = rows.slice(0, limit);
    for (const row of slice) {
      ensureSpace(6);
      x = margin;
      row.forEach((cell, i) => {
        const text = String(cell ?? "");
        const clipped = text.length > Math.floor(colWidths[i] * 0.55)
          ? text.slice(0, Math.floor(colWidths[i] * 0.55) - 1) + "…"
          : text;
        pdf.text(clipped, x, y);
        x += colWidths[i];
      });
      y += 5;
    }
    if (rows.length > limit) {
      pdf.setFontSize(7.5);
      pdf.setTextColor(138, 146, 162);
      pdf.text(`+ ${rows.length - limit} additional entries (see Excel export for full breakdown)`, margin, y);
      y += 5;
    }
    y += 3;
  };

  // Header
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.setTextColor(34, 43, 64);
  pdf.text(reportTitle, margin, y);
  y += 6;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(112, 121, 138);
  const pdfDatasetLabel = getExportSourceLabel(datasetInfo);
  pdf.text(
    `Generated: ${new Date().toLocaleString()} | Dataset: ${pdfDatasetLabel} (${datasetInfo?.fileName || "No file"})`,
    margin,
    y
  );
  y += 5;
  const filterLines = pdf.splitTextToSize(`Filters: ${filterSummary || "All records"}`, maxWidth);
  pdf.text(filterLines, margin, y);
  y += filterLines.length * 4 + 3;

  // Summary Metrics
  drawSectionTitle("Summary Metrics (Raw Source Units; Currency Unspecified)");
  const summaryLines = [
    `Filtered Records: ${formatCount(analytics.recordCount)}`,
    `Total Streams: ${formatCount(analytics.totalStreams)} (source count)`,
    `Total Royalty: ${formatScaledDecimal(analytics.totalRoyaltyScaled, { minDecimals: 2, maxDecimals: 8 })} (no currency specified in CSV)`,
    `Countries: ${analytics.byCountry.length} | Labels: ${analytics.byLabel.length} | User IDs: ${analytics.byUserId.length}`,
    `Product Types: ${analytics.byProductType.length} | Tracks (ISRC): ${analytics.byTrack.length} | Artists: ${analytics.byArtist.length}`,
  ];
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(48, 57, 77);
  for (const line of summaryLines) {
    ensureSpace(5);
    pdf.text(line, margin, y);
    y += 4.5;
  }

  if (analytics.upcScientificCount > 0 || analytics.emptyColumnHeaders.length > 0) {
    pdf.setFontSize(7.5);
    pdf.setTextColor(145, 95, 20);
    if (analytics.upcScientificCount > 0) {
      ensureSpace(5);
      pdf.text(
        `Note: ${formatCount(analytics.upcScientificCount)} records contain scientific-notation upc values preserved verbatim.`,
        margin,
        y
      );
      y += 4;
    }
    if (analytics.emptyColumnHeaders.length > 0) {
      const emptyLines = pdf.splitTextToSize(
        `Empty source columns (not populated in data): ${analytics.emptyColumnHeaders.join(", ")}`,
        maxWidth
      );
      ensureSpace(emptyLines.length * 4);
      pdf.text(emptyLines, margin, y);
      y += emptyLines.length * 4;
    }
  }
  y += 3;

  drawSectionTitle("Country Breakdown (Top 15 by Royalty)");
  drawSimpleTable(
    ["Country", "Region", "Records", "Streams", "Royalty", "Share"],
    [18, 48, 22, 26, 44, 20],
    analytics.byCountry.map((c) => [
      c.code,
      c.name,
      formatCount(c.count),
      formatCount(c.streams),
      formatScaledDecimal(c.royaltyScaled, { minDecimals: 2, maxDecimals: 6 }),
      `${c.sharePct.toFixed(2)}%`,
    ])
  );

  drawSectionTitle("Label Breakdown (Top 15 by Royalty)");
  drawSimpleTable(
    ["Label", "Records", "Tracks", "Streams", "Royalty", "Share"],
    [66, 22, 20, 24, 34, 16],
    analytics.byLabel.map((l) => [
      l.name,
      formatCount(l.count),
      formatCount(l.uniqueTracks),
      formatCount(l.streams),
      formatScaledDecimal(l.royaltyScaled, { minDecimals: 2, maxDecimals: 6 }),
      `${l.sharePct.toFixed(2)}%`,
    ])
  );

  drawSectionTitle("Product Type Breakdown (Top 15 by Royalty)");
  drawSimpleTable(
    ["Product Type", "Records", "Tracks", "Streams", "Royalty", "Share"],
    [56, 24, 22, 26, 36, 18],
    analytics.byProductType.map((p) => [
      p.code,
      formatCount(p.count),
      formatCount(p.uniqueTracks),
      formatCount(p.streams),
      formatScaledDecimal(p.royaltyScaled, { minDecimals: 2, maxDecimals: 6 }),
      `${p.sharePct.toFixed(2)}%`,
    ])
  );

  drawSectionTitle("Top Performing Tracks (Top 15 by Royalty)");
  drawSimpleTable(
    ["ISRC", "Song", "Artists", "Streams", "Royalty"],
    [32, 54, 44, 22, 30],
    analytics.byTrack.map((t) => [
      t.isrc,
      t.song,
      t.artists,
      formatCount(t.streams),
      formatScaledDecimal(t.royaltyScaled, { minDecimals: 2, maxDecimals: 6 }),
    ])
  );

  pdf.save(fileName);
}

export function downloadCsvTemplate() {
  const templateRow = {
    Country: "IN",
    Label: "Label Name",
    User: "True Knock Industries Pvt. Ltd.",
    "User ID": "Account User ID",
    "Product Type": "A",
    upc: "",
    ISRC: "INK542400001",
    Song: "Track Title",
    "Artists (Singers)": "Artist Name",
    Composer: "",
    Album: "",
    Producer: "",
    Stream: "0",
    Royalty: "0.00",
    Language: "",
    Genre: "",
    Mood: "",
    "Release Date": "",
    "Royalty Month": "",
    "DSP (Platform)": "",
    "DSP ID": "",
  };
  const csv = serializeCsv(METADATA_HEADERS, [templateRow]);
  downloadBlob(
    new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    "TKD_Metadata_Import_Template.csv"
  );
}

export function downloadExcelTemplate() {
  const wb = XLSX.utils.book_new();
  const templateRow = {
    Country: "IN",
    Label: "Label Name",
    User: "True Knock Industries Pvt. Ltd.",
    "User ID": "Account User ID",
    "Product Type": "A",
    upc: "",
    ISRC: "INK542400001",
    Song: "Track Title",
    "Artists (Singers)": "Artist Name",
    Composer: "",
    Album: "",
    Producer: "",
    Stream: 0,
    Royalty: 0,
    Language: "",
    Genre: "",
    Mood: "",
    "Release Date": "",
    "Royalty Month": "",
    "DSP (Platform)": "",
    "DSP ID": "",
  };
  const ws = XLSX.utils.json_to_sheet([templateRow], { header: METADATA_HEADERS });
  XLSX.utils.book_append_sheet(wb, ws, "Transactions");
  XLSX.writeFile(wb, "TKD_Metadata_Import_Template.xlsx");
}
