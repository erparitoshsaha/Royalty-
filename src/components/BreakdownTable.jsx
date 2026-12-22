import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { compareScaled } from "../utils/decimal";
import FilterActionButtons from "./FilterActionButtons";

/**
 * Reusable searchable, sortable, and paginated table for analytical breakdowns
 * (Countries, Labels, User IDs, Product Types, Tracks, Artists, Composers, Albums).
 */
export default function BreakdownTable({
  title,
  subtitle,
  rows,
  columns,
  defaultSortKey = "royaltyScaled",
  defaultSortDir = "desc",
  searchPlaceholder = "Search breakdown...",
  pageSizeDefault = 15,
  getRowKey,
  footnote,
}) {
  const [draftQuery, setDraftQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [sortKey, setSortKey] = useState(defaultSortKey);
  const [sortDir, setSortDir] = useState(defaultSortDir);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(pageSizeDefault);

  useEffect(() => {
    setPage(1);
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = appliedQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      columns.some((col) => {
        const val = col.searchValue ? col.searchValue(row) : row[col.key];
        return String(val ?? "").toLowerCase().includes(q);
      })
    );
  }, [rows, columns, appliedQuery]);

  const canApplySearch = draftQuery.trim() !== appliedQuery.trim();
  const canClearSearch = Boolean(draftQuery.trim() || appliedQuery.trim());

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!canApplySearch) return;
    setAppliedQuery(draftQuery.trim());
    setPage(1);
  };

  const handleClearSearch = () => {
    setDraftQuery("");
    setAppliedQuery("");
    setPage(1);
  };

  const sortedRows = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return filteredRows;
    const copy = [...filteredRows];
    copy.sort((a, b) => {
      let cmp = 0;
      if (col.sortType === "bigint") {
        cmp = compareScaled(a[sortKey], b[sortKey]);
      } else if (col.sortType === "number") {
        cmp = (Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0);
      } else {
        cmp = String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? ""));
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [filteredRows, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageRows = sortedRows.slice(startIdx, startIdx + pageSize);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      const col = columns.find((c) => c.key === key);
      setSortDir(col?.sortType === "string" ? "asc" : "desc");
    }
    setPage(1);
  };

  return (
    <section className="panel table-panel">
      <div className="panel-title table-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="table-actions">
          <form className="table-search-form" onSubmit={handleSearchSubmit}>
            <div className="searchbox">
              <Search size={14} />
              <input
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                value={draftQuery}
                onChange={(e) => setDraftQuery(e.target.value)}
              />
            </div>
            <FilterActionButtons
              compact
              canApply={canApplySearch}
              canClear={canClearSearch}
              onClear={handleClearSearch}
            />
          </form>
          <select
            className="page-size-select"
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
          >
            <option value={10}>10 / page</option>
            <option value={15}>15 / page</option>
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>
        </div>
      </div>

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((col) => {
                const isActive = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    className={col.sortable !== false ? "sortable" : ""}
                    onClick={col.sortable !== false ? () => toggleSort(col.key) : undefined}
                  >
                    <span className="th-inner">
                      {col.label}
                      {col.sortable !== false &&
                        (isActive ? (
                          sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                        ) : (
                          <ArrowUpDown size={11} className="sort-idle" />
                        ))}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, idx) => (
              <tr key={getRowKey ? getRowKey(row, startIdx + idx) : startIdx + idx}>
                {columns.map((col) => (
                  <td key={col.key}>
                    {col.render ? col.render(row) : row[col.key] || <span className="muted-dash">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {pageRows.length === 0 && (
          <div className="empty">No breakdown entries match the active filters or search.</div>
        )}
      </div>

      <div className="table-footer">
        <span>
          Showing {sortedRows.length ? startIdx + 1 : 0}–
          {Math.min(startIdx + pageSize, sortedRows.length)} of {sortedRows.length.toLocaleString()} entries
        </span>
        {totalPages > 1 && (
          <div className="pagination">
            <button
              type="button"
              className="page-btn"
              disabled={safePage <= 1}
              onClick={() => setPage(1)}
            >
              First
            </button>
            <button
              type="button"
              className="page-btn"
              disabled={safePage <= 1}
              onClick={() => setPage(Math.max(1, safePage - 1))}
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
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
            >
              Next
            </button>
            <button
              type="button"
              className="page-btn"
              disabled={safePage >= totalPages}
              onClick={() => setPage(totalPages)}
            >
              Last
            </button>
          </div>
        )}
      </div>
      {footnote && <p className="footnote">{footnote}</p>}
    </section>
  );
}
