import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Columns3,
  Download,
  Eye,
  ListChecks,
  Search,
  X,
} from "lucide-react";
import {
  METADATA_COLUMNS,
  getCountryDisplayName,
} from "../schema/metadataSchema";
import {
  formatCount,
  formatScaledDecimal,
} from "../utils/decimal";
import { formatCommaSeparatedNames } from "../utils/analytics";
import { sortTransactions } from "../utils/filters";
import FilterActionButtons from "./FilterActionButtons";

const DEFAULT_KEYS = [
  "country",
  "label",
  "userId",
  "productType",
  "song",
  "artists",
  "isrc",
  "stream",
  "royalty",
];

export default function TransactionTable({
  rows,
  title = "Royalty transactions",
  subtitle = "Actual metadata fields preserved from the active dataset.",
  searchQuery,
  onSearchChange,
  onSearchClear,
  loading = false,
  onExportExcel,
  onExportCsv,
  onViewAll,
  compact = false,
  serverTotalRows,
  serverPage,
  serverTotalPages,
  serverPageSize,
  serverSortKey,
  serverSortDir,
  onServerPageChange,
  onServerPageSizeChange,
  onServerSortChange,
}) {
  const isServerPaged = serverTotalRows !== undefined;
  const [showAllCols, setShowAllCols] = useState(false);
  const [localSortKey, setLocalSortKey] = useState("royalty");
  const [localSortDir, setLocalSortDir] = useState("desc");
  const [localPage, setLocalPage] = useState(1);
  const [localPageSize, setLocalPageSize] = useState(compact ? 15 : 50);
  const [inspectedRow, setInspectedRow] = useState(null);

  const sortKey = isServerPaged ? serverSortKey || "royalty" : localSortKey;
  const sortDir = isServerPaged ? serverSortDir || "desc" : localSortDir;
  const pageSize = isServerPaged ? serverPageSize || 15 : localPageSize;

  const [draftQuery, setDraftQuery] = useState(searchQuery || "");

  useEffect(() => {
    setDraftQuery(searchQuery || "");
  }, [searchQuery]);

  const appliedSearchNorm = String(searchQuery || "").trim();
  const canApplySearch = draftQuery.trim() !== appliedSearchNorm;
  const canClearSearch = Boolean(draftQuery.trim() || appliedSearchNorm);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (loading || !canApplySearch) return;
    if (onSearchChange) onSearchChange(draftQuery.trim());
    handleSetPage(1);
  };

  const handleSearchClear = () => {
    setDraftQuery("");
    if (onSearchClear) onSearchClear();
    else if (onSearchChange) onSearchChange("");
    handleSetPage(1);
  };

  useEffect(() => {
    if (!isServerPaged) setLocalPage(1);
  }, [rows, isServerPaged]);

  const visibleColumns = useMemo(() => {
    if (showAllCols) return METADATA_COLUMNS;
    return DEFAULT_KEYS.map((k) => METADATA_COLUMNS.find((c) => c.key === k)).filter(Boolean);
  }, [showAllCols]);

  const sortedLocalRows = useMemo(() => {
    if (isServerPaged) return rows;
    return sortTransactions(rows, sortKey, sortDir);
  }, [isServerPaged, rows, sortKey, sortDir]);

  const totalCount = isServerPaged ? serverTotalRows : sortedLocalRows.length;
  const totalPages = isServerPaged
    ? Math.max(1, serverTotalPages || 1)
    : Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(isServerPaged ? serverPage || 1 : localPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageRows = isServerPaged
    ? rows
    : sortedLocalRows.slice(startIdx, startIdx + pageSize);

  const handleSetPage = (nextPage) => {
    if (isServerPaged && onServerPageChange) onServerPageChange(nextPage);
    else setLocalPage(nextPage);
  };

  const handleSetPageSize = (nextSize) => {
    if (isServerPaged && onServerPageSizeChange) onServerPageSizeChange(nextSize);
    else {
      setLocalPageSize(nextSize);
      setLocalPage(1);
    }
  };

  const toggleSort = (key) => {
    const nextDir =
      sortKey === key
        ? sortDir === "asc"
          ? "desc"
          : "asc"
        : key === "royalty" || key === "stream"
        ? "desc"
        : "asc";
    if (isServerPaged && onServerSortChange) {
      onServerSortChange(key, nextDir);
    } else {
      setLocalSortKey(key);
      setLocalSortDir(nextDir);
      setLocalPage(1);
    }
  };

  const renderCell = (row, col) => {
    if (col.key === "country") {
      const region = getCountryDisplayName(row.country);
      return (
        <span className="country-cell" title={region !== row.country ? region : undefined}>
          <span className="code-pill">{row.country}</span>
          {region && region !== row.country && <small className="region-sub">{region}</small>}
        </span>
      );
    }
    if (col.key === "productType") {
      return <span className="type-pill neutral">{row.productType}</span>;
    }
    if (col.key === "upc") {
      if (!row.upc) return <span className="muted-dash">N/A</span>;
      return (
        <span className="id-cell">
          <span className="mono-text">{row.upc}</span>
          {row.upcScientific && (
            <span
              className="warn-pill"
              title="Source UPC is in scientific notation; preserved verbatim without fabricating missing digits"
            >
              <AlertTriangle size={11} /> Sci.
            </span>
          )}
        </span>
      );
    }
    if (col.key === "isrc") {
      return <span className="mono-text">{row.isrc}</span>;
    }
    if (col.key === "stream") {
      return <span className="num-cell">{formatCount(row.stream)}</span>;
    }
    if (col.key === "royalty") {
      return (
        <b className="num-cell" title={`Exact source value: ${row.royaltyRaw}`}>
          {formatScaledDecimal(row.royaltyScaled, { minDecimals: 2, maxDecimals: 8 })}
        </b>
      );
    }
    if (col.key === "song" || col.key === "label") {
      const val = row[col.key];
      return val ? <b>{val}</b> : <span className="muted-dash">N/A</span>;
    }
    if (col.key === "artists" || col.key === "composer" || col.key === "producer") {
      const val = row[col.key];
      return val ? formatCommaSeparatedNames(val) : <span className="muted-dash">N/A</span>;
    }
    const val = row[col.key];
    return val ? String(val) : <span className="muted-dash">N/A</span>;
  };

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-title table-heading">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge dark">
              <ListChecks size={21} />
            </div>
            <div className="tkd-head-titles">
              <h2>{title}</h2>
              <p>{subtitle}</p>
            </div>
          </div>
          <div className="table-actions">
            <form className="table-search-form" onSubmit={handleSearchSubmit}>
              <div className="searchbox">
                <Search size={15} />
                <input
                  aria-label="Search transactions"
                  placeholder="Search song, ISRC, artist, label..."
                  value={draftQuery}
                  onChange={(e) => setDraftQuery(e.target.value)}
                />
              </div>
              <FilterActionButtons
                compact
                loading={loading}
                canApply={canApplySearch}
                canClear={canClearSearch}
                onClear={handleSearchClear}
              />
            </form>
            <button
              type="button"
              className={`secondary-btn compact ${showAllCols ? "active-toggle" : ""}`}
              onClick={() => setShowAllCols((v) => !v)}
            >
              <Columns3 size={14} />
              {showAllCols ? "Default 9 cols" : "All 21 cols"}
            </button>
            <select
              className="page-size-select"
              aria-label="Transactions per page"
              value={pageSize}
              onChange={(e) => {
                handleSetPageSize(Number(e.target.value));
              }}
            >
              <option value={15}>15 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
              <option value={250}>250 / page</option>
            </select>
            {onExportCsv && (
              <button type="button" className="secondary-btn compact" onClick={onExportCsv}>
                <Download size={14} /> CSV
              </button>
            )}
            {onExportExcel && (
              <button type="button" className="secondary-btn compact" onClick={onExportExcel}>
                <Download size={14} /> Excel
              </button>
            )}
          </div>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {visibleColumns.map((col) => {
                  const isActive = sortKey === col.key;
                  return (
                    <th
                      key={col.key}
                      className="sortable"
                      onClick={() => toggleSort(col.key)}
                      title={`Sort by ${col.header}`}
                    >
                      <span className="th-inner">
                        {col.header}
                        {isActive ? (
                          sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                        ) : (
                          <ArrowUpDown size={11} className="sort-idle" />
                        )}
                      </span>
                    </th>
                  );
                })}
                <th>21-Field View</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => (
                <tr key={row.id}>
                  {visibleColumns.map((col) => (
                    <td key={col.key}>{renderCell(row, col)}</td>
                  ))}
                  <td>
                    <button
                      type="button"
                      className="row-inspect-btn"
                      onClick={() => setInspectedRow(row)}
                      title="Inspect all 21 source columns"
                    >
                      <Eye size={13} /> Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pageRows.length === 0 && (
            <div className="empty">No transactions match the current filters or search query.</div>
          )}
        </div>

        <div className="table-footer">
          <span>
            Showing {totalCount ? startIdx + 1 : 0}–
            {Math.min(startIdx + pageSize, totalCount)} of{" "}
            {totalCount.toLocaleString()} records
          </span>
          <div className="table-footer-right">
            {totalPages > 1 && (
              <div className="pagination">
                <button
                  type="button"
                  className="page-btn"
                  disabled={safePage <= 1}
                  onClick={() => handleSetPage(1)}
                >
                  First
                </button>
                <button
                  type="button"
                  className="page-btn"
                  disabled={safePage <= 1}
                  onClick={() => handleSetPage(Math.max(1, safePage - 1))}
                >
                  Prev
                </button>
                <span className="page-indicator">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  className="page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => handleSetPage(Math.min(totalPages, safePage + 1))}
                >
                  Next
                </button>
                <button
                  type="button"
                  className="page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => handleSetPage(totalPages)}
                >
                  Last
                </button>
              </div>
            )}
            {onViewAll && (
              <button type="button" className="view-all-btn" onClick={onViewAll}>
                Open full ledger <ArrowUpRight size={14} />
              </button>
            )}
          </div>
        </div>
        <p className="footnote">
          Royalty values are decimal-safe raw source amounts with no invented currency symbol. Empty optional fields display as N/A.
        </p>
      </section>

      {inspectedRow && (
        <div className="modal-backdrop" onClick={() => setInspectedRow(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="eyebrow">21-COLUMN SOURCE RECORD</div>
                <h3>{inspectedRow.song}</h3>
                <p>
                  Source row #{inspectedRow.sourceRowNumber} · ISRC:{" "}
                  <span className="mono-text">{inspectedRow.isrc}</span>
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close detail modal"
                onClick={() => setInspectedRow(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="detail-grid">
              {METADATA_COLUMNS.map((col, index) => {
                const rawVal =
                  col.key === "stream"
                    ? inspectedRow.streamRaw ?? String(inspectedRow.stream)
                    : col.key === "royalty"
                    ? inspectedRow.royaltyRaw
                    : inspectedRow[col.key];
                const isEmpty = String(rawVal ?? "").trim() === "";
                return (
                  <div className="detail-item" key={col.key}>
                    <span className="detail-label">
                      #{index + 1} {col.header}
                    </span>
                    <div className="detail-value">
                      {isEmpty ? (
                        <em className="muted-dash">(blank / not provided in source)</em>
                      ) : col.key === "country" ? (
                        <span>
                          {rawVal} ({getCountryDisplayName(rawVal)})
                        </span>
                      ) : col.key === "upc" && inspectedRow.upcScientific ? (
                        <span>
                          <span className="mono-text">{rawVal}</span>{" "}
                          <span className="warn-pill">
                            <AlertTriangle size={11} /> Scientific notation in source
                          </span>
                        </span>
                      ) : (
                        <span className={col.type === "identifier" ? "mono-text" : ""}>
                          {col.key === "artists" || col.key === "composer" || col.key === "producer"
                            ? formatCommaSeparatedNames(rawVal)
                            : rawVal}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
