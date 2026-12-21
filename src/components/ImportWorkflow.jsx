import React, { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { METADATA_COLUMNS } from "../schema/metadataSchema";
import {
  downloadCsvTemplate,
  downloadExcelTemplate,
} from "../utils/exports";
import {
  fileToUploadPayload,
  previewDatasetOnServer,
} from "../utils/apiClient";
import { formatCount, formatScaledDecimal } from "../utils/decimal";
import { formatCommaSeparatedNames } from "../utils/analytics";

export default function ImportWorkflow({
  existingCount = 0,
  datasetInfo,
  onCommitImport,
  onRestoreDemo,
  onSwitchSource,
  importHistory,
}) {
  const fileRef = useRef(null);
  const [importMode, setImportMode] = useState("replace");
  const [targetClassification, setTargetClassification] = useState("production");
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [preview, setPreview] = useState(null);
  const [pendingPayload, setPendingPayload] = useState(null);
  const [previewTab, setPreviewTab] = useState("valid");
  const [previewPage, setPreviewPage] = useState(1);
  const [statusBanner, setStatusBanner] = useState(null);

  const activeClassification = datasetInfo?.dataClassification || "demo";
  const wouldMixClassification =
    importMode === "append" &&
    existingCount > 0 &&
    targetClassification !== activeClassification;

  const handleFile = async (file) => {
    if (!file) return;
    setIsParsing(true);
    setStatusBanner(null);
    try {
      const payload = await fileToUploadPayload(file);
      const effectiveMode =
        existingCount > 0 && !wouldMixClassification ? importMode : "replace";
      const result = await previewDatasetOnServer(
        payload,
        effectiveMode,
        targetClassification
      );
      setPendingPayload(payload);
      setPreview(result);
      setPreviewPage(1);
      setPreviewTab(
        result.validCount > 0
          ? "valid"
          : result.invalidCount > 0
          ? "invalid"
          : "duplicates"
      );
    } catch (err) {
      setPreview(null);
      setPendingPayload(null);
      setStatusBanner({
        type: "error",
        title: "Import validation failed",
        message: err.message || "Unable to parse the uploaded file.",
      });
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview || !pendingPayload || preview.validCount === 0) return;
    try {
      const committed = await onCommitImport(
        pendingPayload,
        preview.importMode,
        preview.dataClassification
      );
      setStatusBanner({
        type: "success",
        title: "Import completed",
        message: `Imported ${formatCount(committed.importedCount)} valid ${
          preview.dataClassification
        } records from ${preview.fileName} (${formatCount(
          preview.invalidCount
        )} invalid, ${formatCount(preview.duplicateCount)} duplicates skipped).`,
      });
      setPreview(null);
      setPendingPayload(null);
    } catch (err) {
      setStatusBanner({
        type: "error",
        title: "Failed to save imported records",
        message: err.message,
      });
    }
  };

  const previewSliceSize = 25;
  const activePreviewList =
    preview && previewTab === "valid"
      ? preview.validRecords
      : preview && previewTab === "invalid"
      ? preview.invalidRows
      : preview && previewTab === "duplicates"
      ? preview.duplicateRows
      : [];
  const totalPreviewPages = Math.max(
    1,
    Math.ceil(activePreviewList.length / previewSliceSize)
  );
  const safePreviewPage = Math.min(previewPage, totalPreviewPages);
  const pageItems = activePreviewList.slice(
    (safePreviewPage - 1) * previewSliceSize,
    safePreviewPage * previewSliceSize
  );

  return (
    <div className="import-workflow">
      {statusBanner && (
        <div className={`alert-banner ${statusBanner.type}`}>
          {statusBanner.type === "success" ? (
            <CheckCircle2 size={18} />
          ) : (
            <AlertCircle size={18} />
          )}
          <div>
            <b>{statusBanner.title}</b>
            <span>{statusBanner.message}</span>
          </div>
        </div>
      )}

      <div className="panel report-panel">
        <div className="tkd-panel-head">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge blue">
              <UploadCloud size={22} />
            </div>
            <div className="tkd-head-titles">
              <h2>Data Source Selector &amp; Admin Import (CSV or Excel)</h2>
              <p>
                Switch cleanly between Original Demo CSV, Synthetic Test CSV, and Production uploads
                without ever mixing datasets silently.
              </p>
            </div>
          </div>
        </div>

        {/* 3-Concept Clear Data Source Selector */}
        <div className="source-selector-grid">
          <div
            className={`source-card ${
              datasetInfo?.sourceType === "demo-working" ? "active" : ""
            }`}
          >
            <div>
              <span className="dataset-pill demo-working">1. ORIGINAL DEMO CSV</span>
              <b>Metadata-Format.csv (8,460 rows)</b>
              <small>
                Original 21-column sample dataset with empty Royalty Month &amp; DSP fields preserved
                intact.
              </small>
            </div>
            <button
              type="button"
              className={
                datasetInfo?.sourceType === "demo-working"
                  ? "primary-btn compact"
                  : "secondary-btn compact"
              }
              disabled={datasetInfo?.sourceType === "demo-working"}
              onClick={() => (onSwitchSource ? onSwitchSource("demo") : onRestoreDemo?.())}
            >
              {datasetInfo?.sourceType === "demo-working"
                ? "Active Source"
                : "Load Original Demo CSV"}
            </button>
          </div>

          <div
            className={`source-card ${
              datasetInfo?.sourceType === "synthetic-test" ? "active" : ""
            }`}
          >
            <div>
              <span className="dataset-pill synthetic-test">2. SYNTHETIC TEST CSV</span>
              <b>TKD_Synthetic_Test_Metadata.csv (2,520 rows)</b>
              <small>
                5 Synthetic Users (SYN-USR-101..105), 10 Countries, 3 Years × 12 Months, and 7 DSP
                platforms for full testing.
              </small>
            </div>
            <button
              type="button"
              className={
                datasetInfo?.sourceType === "synthetic-test"
                  ? "primary-btn compact"
                  : "secondary-btn compact"
              }
              disabled={datasetInfo?.sourceType === "synthetic-test"}
              onClick={() => onSwitchSource?.("synthetic")}
            >
              {datasetInfo?.sourceType === "synthetic-test"
                ? "Active Source"
                : "Load Synthetic Test Data"}
            </button>
          </div>

          <div
            className={`source-card ${
              datasetInfo?.dataClassification === "production" ? "active" : ""
            }`}
          >
            <div>
              <span className="dataset-pill production-imported">3. FUTURE PRODUCTION DATA</span>
              <b>Admin Production Upload</b>
              <small>
                Protected classification for real customer royalties. Never mixed or overwritten by
                demo/synthetic data without confirmation.
              </small>
            </div>
            <button
              type="button"
              className="secondary-btn compact"
              onClick={() => {
                setTargetClassification("production");
                setImportMode("replace");
                fileRef.current?.click();
              }}
            >
              <UploadCloud size={14} /> Upload Production CSV
            </button>
          </div>
        </div>

        <div className="import-controls-row">
          <div className="mode-toggle" role="group" aria-label="Dataset classification">
            <button
              type="button"
              className={targetClassification === "production" ? "active" : ""}
              onClick={() => {
                setTargetClassification("production");
                if (activeClassification !== "production") setImportMode("replace");
              }}
            >
              Production Dataset (Replace Test)
            </button>
            <button
              type="button"
              className={targetClassification === "synthetic" ? "active" : ""}
              onClick={() => {
                setTargetClassification("synthetic");
                if (activeClassification !== "synthetic") setImportMode("replace");
              }}
            >
              Synthetic Test Data
            </button>
            <button
              type="button"
              className={targetClassification === "demo" ? "active" : ""}
              onClick={() => {
                setTargetClassification("demo");
                if (activeClassification !== "demo") setImportMode("replace");
              }}
            >
              Demo Dataset
            </button>
          </div>

          {existingCount > 0 && (
            <div className="mode-toggle" role="group" aria-label="Import mode">
              <button
                type="button"
                className={importMode === "replace" ? "active" : ""}
                onClick={() => setImportMode("replace")}
              >
                Replace active dataset
              </button>
              <button
                type="button"
                className={importMode === "append" ? "active" : ""}
                disabled={targetClassification !== activeClassification}
                title={
                  targetClassification !== activeClassification
                    ? "Cannot append across Demo and Production classifications"
                    : "Append non-duplicate rows"
                }
                onClick={() => setImportMode("append")}
              >
                Append non-duplicates
              </button>
            </div>
          )}

          <div className="import-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={downloadCsvTemplate}
            >
              <Download size={15} /> CSV template (21 cols)
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={downloadExcelTemplate}
            >
              <FileSpreadsheet size={15} /> Excel template
            </button>
            {onRestoreDemo && datasetInfo?.sourceType !== "demo-working" && (
              <button
                type="button"
                className="secondary-btn"
                onClick={onRestoreDemo}
              >
                <Database size={15} /> Restore 8,460 Demo CSV
              </button>
            )}
          </div>
        </div>

        {wouldMixClassification && (
          <div className="warning-banner" style={{ marginBottom: 12 }}>
            <AlertTriangle size={16} />
            <span>
              Appending <b>{targetClassification}</b> rows onto an active{" "}
              <b>{activeClassification}</b> dataset is blocked to prevent mixing demo and production
              data. Replace mode will be used instead.
            </span>
          </div>
        )}

        <div
          className={`import-dropzone ${isDragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) handleFile(dropped);
          }}
          onClick={() => fileRef.current?.click()}
        >
          <UploadCloud size={28} />
          <div>
            <b>
              {isParsing
                ? "Server is parsing and validating all rows..."
                : `Upload ${
                    targetClassification === "production"
                      ? "Production"
                      : targetClassification === "synthetic"
                      ? "Synthetic Test"
                      : "Demo"
                  } CSV or Excel (.csv, .xlsx, .xls)`}
            </b>
            <span>
              Validates all rows server-side, preserves all 21 columns & text identifiers
              (`upc`, `ISRC`), and enforces Demo vs Production isolation.
            </span>
          </div>
          <button
            type="button"
            className="primary-btn"
            onClick={(e) => {
              e.stopPropagation();
              fileRef.current?.click();
            }}
          >
            <ArrowUpRight size={15} /> Select file
          </button>
          <input
            ref={fileRef}
            hidden
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />
        </div>

        <div className="notice">
          <ShieldCheck size={17} />
          <span>
            Admin-protected backend endpoint (`POST /api/admin/dataset/import`) validates all
            rows and persists active datasets cleanly on the server without rebuilding. Duplicate
            detection uses the full 21-field transaction key.
          </span>
        </div>
      </div>

      {preview && (
        <div className="panel report-panel preview-panel">
          <div className="panel-title">
            <div>
              <h2>Import Preview — {preview.fileName}</h2>
              <p>
                Classification: <b>{preview.dataClassification.toUpperCase()}</b> · Format:{" "}
                {preview.fileType} · Mode:{" "}
                {preview.importMode === "append" ? "Append non-duplicates" : "Replace dataset"} ·{" "}
                Header order:{" "}
                {preview.headerOrderExact
                  ? "Exact 21-column match"
                  : "Reordered (mapped by header name)"}
              </p>
            </div>
            <div className="preview-actions">
              {preview.rejectedCount > 0 && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={preview.downloadRejectedCsv}
                >
                  <ArrowDownToLine size={15} /> Export rejected rows (
                  {formatCount(preview.rejectedCount)})
                </button>
              )}
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setPreview(null);
                  setPendingPayload(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={preview.validCount === 0}
                onClick={handleConfirm}
              >
                <CheckCircle2 size={15} /> Confirm & import {formatCount(preview.validCount)}{" "}
                valid records
              </button>
            </div>
          </div>

          <div className="preview-stats">
            <div className="preview-stat">
              <span>Total Parsed</span>
              <strong>{formatCount(preview.totalRecords)}</strong>
            </div>
            <div className="preview-stat valid">
              <span>Valid Records</span>
              <strong>{formatCount(preview.validCount)}</strong>
            </div>
            <div className="preview-stat invalid">
              <span>Invalid Records</span>
              <strong>{formatCount(preview.invalidCount)}</strong>
            </div>
            <div className="preview-stat dup">
              <span>Duplicate Records</span>
              <strong>{formatCount(preview.duplicateCount)}</strong>
            </div>
          </div>

          {(preview.upcScientificCount > 0 ||
            preview.emptyColumns.length > 0 ||
            preview.legacyMapped) && (
            <div className="warning-stack">
              {preview.legacyMapped && (
                <div className="warning-banner">
                  <AlertTriangle size={16} />
                  <span>
                    Legacy 8-column Excel workbook detected and adapted into the 21-column schema.
                  </span>
                </div>
              )}
              {preview.upcScientificCount > 0 && (
                <div className="warning-banner">
                  <AlertTriangle size={16} />
                  <span>
                    <b>UPC Scientific Notation Flag:</b> {formatCount(preview.upcScientificCount)}{" "}
                    valid rows contain `upc` values formatted in scientific notation (e.g.
                    `8.91E+12`). Source text is preserved verbatim without inventing missing digits.
                  </span>
                </div>
              )}
              {preview.emptyColumns.length > 0 && (
                <div className="warning-banner info">
                  <FileText size={16} />
                  <span>
                    <b>Blank Optional Columns:</b> {preview.emptyColumns.join(", ")} contain no
                    values and will display as N/A.
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="subtabs">
            <button
              type="button"
              className={previewTab === "valid" ? "active" : ""}
              onClick={() => {
                setPreviewTab("valid");
                setPreviewPage(1);
              }}
            >
              Valid Sample ({formatCount(preview.validCount)})
            </button>
            <button
              type="button"
              className={previewTab === "invalid" ? "active" : ""}
              onClick={() => {
                setPreviewTab("invalid");
                setPreviewPage(1);
              }}
            >
              Validation Errors ({formatCount(preview.invalidCount)})
            </button>
            <button
              type="button"
              className={previewTab === "duplicates" ? "active" : ""}
              onClick={() => {
                setPreviewTab("duplicates");
                setPreviewPage(1);
              }}
            >
              Duplicates ({formatCount(preview.duplicateCount)})
            </button>
            <button
              type="button"
              className={previewTab === "mapping" ? "active" : ""}
              onClick={() => {
                setPreviewTab("mapping");
                setPreviewPage(1);
              }}
            >
              21-Column Schema Mapping
            </button>
          </div>

          {previewTab === "mapping" ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Source CSV Header</th>
                    <th>Internal Field</th>
                    <th>Requirement</th>
                    <th>Type / Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {METADATA_COLUMNS.map((col, idx) => (
                    <tr key={col.key}>
                      <td>{idx + 1}</td>
                      <td><b>{col.header}</b></td>
                      <td><span className="mono-text">{col.key}</span></td>
                      <td>
                        <span className={`status ${col.required ? "approved" : "pending"}`}>
                          {col.required ? "Required" : "Optional"}
                        </span>
                      </td>
                      <td>{col.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : previewTab === "valid" ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Row #</th>
                    <th>Country</th>
                    <th>Label</th>
                    <th>User ID</th>
                    <th>Product Type</th>
                    <th>upc</th>
                    <th>ISRC</th>
                    <th>Song</th>
                    <th>Artists (Singers)</th>
                    <th>Stream</th>
                    <th>Royalty</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((r) => (
                    <tr key={r.id}>
                      <td>{r.sourceRowNumber}</td>
                      <td><span className="code-pill">{r.country}</span></td>
                      <td><b>{r.label}</b></td>
                      <td>{r.userId}</td>
                      <td><span className="type-pill neutral">{r.productType}</span></td>
                      <td>
                        {r.upc ? (
                          <span className="id-cell">
                            <span className="mono-text">{r.upc}</span>
                            {r.upcScientific && <span className="warn-pill">Sci.</span>}
                          </span>
                        ) : (
                          <span className="muted-dash">N/A</span>
                        )}
                      </td>
                      <td><span className="mono-text">{r.isrc}</span></td>
                      <td>{r.song}</td>
                      <td>{formatCommaSeparatedNames(r.artists)}</td>
                      <td>{formatCount(r.stream)}</td>
                      <td>
                        <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 8 })}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pageItems.length === 0 && (
                <div className="empty">No valid records in this upload.</div>
              )}
            </div>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Row #</th>
                    <th>Rejection Type</th>
                    <th>Error / Duplicate Description</th>
                    <th>Country</th>
                    <th>Label</th>
                    <th>ISRC</th>
                    <th>Song</th>
                    <th>Stream</th>
                    <th>Royalty</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((item, idx) => (
                    <tr key={`${item.rowNumber}-${idx}`}>
                      <td>{item.rowNumber}</td>
                      <td>
                        <span className="status reversed">{item.rejectionType}</span>
                      </td>
                      <td className="error-reason-cell">{item.reason}</td>
                      <td>{item.sourceRow?.Country || "—"}</td>
                      <td>{item.sourceRow?.Label || "—"}</td>
                      <td><span className="mono-text">{item.sourceRow?.ISRC || "—"}</span></td>
                      <td>{item.sourceRow?.Song || "—"}</td>
                      <td>{item.sourceRow?.Stream || "—"}</td>
                      <td>{item.sourceRow?.Royalty || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pageItems.length === 0 && (
                <div className="empty">
                  {previewTab === "invalid"
                    ? "Zero validation errors detected."
                    : "Zero exact 21-field duplicates detected."}
                </div>
              )}
            </div>
          )}

          {previewTab !== "mapping" && totalPreviewPages > 1 && (
            <div className="table-footer">
              <span>
                Showing {(safePreviewPage - 1) * previewSliceSize + 1}–
                {Math.min(safePreviewPage * previewSliceSize, activePreviewList.length)} of{" "}
                {formatCount(activePreviewList.length)} rows
              </span>
              <div className="pagination">
                <button
                  type="button"
                  className="page-btn"
                  disabled={safePreviewPage <= 1}
                  onClick={() => setPreviewPage(Math.max(1, safePreviewPage - 1))}
                >
                  Prev
                </button>
                <span className="page-indicator">
                  Page {safePreviewPage} / {totalPreviewPages}
                </span>
                <button
                  type="button"
                  className="page-btn"
                  disabled={safePreviewPage >= totalPreviewPages}
                  onClick={() => setPreviewPage(Math.min(totalPreviewPages, safePreviewPage + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="panel report-panel">
        <h3 className="subheading">Recent import activity</h3>
        {importHistory.length > 0 ? (
          importHistory.map((item, i) => (
            <div className="import-row" key={`${item.when}-${i}`}>
              <FileSpreadsheet size={18} />
              <div>
                <b>{item.name}</b>
                <span>
                  {new Date(item.when).toLocaleString()} · {formatCount(item.added)} imported
                  {item.invalid ? ` · ${formatCount(item.invalid)} invalid` : ""}
                  {item.duplicates ? ` · ${formatCount(item.duplicates)} duplicates` : ""}
                  {" · "}Class: {item.classification || "demo"} · Mode: {item.mode || "replace"}
                </span>
              </div>
              <span className="status approved">{item.result}</span>
            </div>
          ))
        ) : (
          <div className="empty">No imports recorded yet.</div>
        )}
      </div>
    </div>
  );
}
