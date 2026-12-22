import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Eye,
  Search,
  SlidersHorizontal,
  Wallet,
  X,
} from "lucide-react";
import {
  METADATA_COLUMNS,
  getCountryDisplayName,
} from "../../schema/metadataSchema";
import { fetchRoyaltyTransactions } from "../../utils/apiClient";
import { formatCount, formatScaledDecimal } from "../../utils/decimal";
import { formatCommaSeparatedNames } from "../../utils/analytics";
import { parseReportingPeriod } from "../../utils/period";
import FilterActionButtons, {
  areFiltersEqual,
  hasActiveFilters,
  validateFilterDraft,
} from "../FilterActionButtons";

const DEFAULT_MY_ROYALTIES_FILTERS = {
  artist: "ALL",
  album: "ALL",
  royaltyMonth: "ALL",
  q: "",
};

export default function MyRoyaltiesPage({
  filterOptions,
  onDownloadExcel,
  onDownloadCsv,
  exportBusy,
}) {
  const [draftFilters, setDraftFilters] = useState(() => ({
    ...DEFAULT_MY_ROYALTIES_FILTERS,
  }));
  const [appliedFilters, setAppliedFilters] = useState(() => ({
    ...DEFAULT_MY_ROYALTIES_FILTERS,
  }));
  const [filterError, setFilterError] = useState("");

  const [sortKey, setSortKey] = useState("royalty");
  const [sortDir, setSortDir] = useState("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [rows, setRows] = useState([]);
  const [totalRows, setTotalRows] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const [inspectedRow, setInspectedRow] = useState(null);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const hasPendingChanges = useMemo(
    () => !areFiltersEqual(draftFilters, appliedFilters),
    [draftFilters, appliedFilters]
  );

  const canClearFilters = useMemo(
    () =>
      hasActiveFilters(draftFilters, DEFAULT_MY_ROYALTIES_FILTERS) ||
      hasActiveFilters(appliedFilters, DEFAULT_MY_ROYALTIES_FILTERS),
    [draftFilters, appliedFilters]
  );

  useEffect(() => {
    let active = true;
    async function loadRows() {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetchRoyaltyTransactions(appliedFilters, {
          sortKey,
          sortDir,
          page,
          pageSize,
        });
        if (!active) return;
        setRows(res.rows || []);
        setTotalRows(res.totalRows || 0);
        setTotalPages(res.totalPages || 1);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err.message || "Unable to load your royalty records.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadRows();
    return () => {
      active = false;
    };
  }, [appliedFilters, sortKey, sortDir, page, pageSize]);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "royalty" || key === "stream" ? "desc" : "asc");
    }
    setPage(1);
  };

  const updateDraft = (key, value) => {
    setFilterError("");
    setDraftFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleGoSubmit = (e) => {
    if (e?.preventDefault) e.preventDefault();
    const check = validateFilterDraft(draftFilters);
    if (!check.valid) {
      setFilterError(check.error);
      return;
    }
    setFilterError("");
    if (areFiltersEqual(check.filters, appliedFilters)) return;
    setDraftFilters(check.filters);
    setAppliedFilters(check.filters);
    setPage(1);
  };

  const resetFilters = () => {
    setFilterError("");
    setDraftFilters({ ...DEFAULT_MY_ROYALTIES_FILTERS });
    setAppliedFilters({ ...DEFAULT_MY_ROYALTIES_FILTERS });
    setPage(1);
  };

  const periodMonths = filterOptions?.periodMonths || [];
  const startIdx = (page - 1) * pageSize;

  const columns = [
    { key: "song", label: "Song Name" },
    { key: "artists", label: "Artist" },
    { key: "album", label: "Album" },
    { key: "country", label: "Country" },
    { key: "royalty", label: "Royalty Amount" },
    { key: "stream", label: "Streams" },
    { key: "royaltyMonth", label: "Royalty Period" },
  ];

  return (
    <div className="user-page-stack">
      {/* Simple User Filter Bar (Country filter removed; applies only on GO) */}
      <form className="filter-bar" onSubmit={handleGoSubmit}>
        <div className="filter-title">
          <SlidersHorizontal size={15} />
          <span>Find Royalties</span>
        </div>

        <div className="filter-search">
          <Search size={14} />
          <input
            aria-label="Search my royalties"
            placeholder="Search by song, artist, or album..."
            value={draftFilters.q}
            onChange={(e) => updateDraft("q", e.target.value)}
          />
        </div>

        <select
          aria-label="Filter by Artist"
          value={draftFilters.artist}
          onChange={(e) => updateDraft("artist", e.target.value)}
        >
          <option value="ALL">All Artists ({(filterOptions?.artists || []).length})</option>
          {(filterOptions?.artists || []).map((a) => (
            <option key={a} value={a}>
              {formatCommaSeparatedNames(a)}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Album"
          value={draftFilters.album}
          onChange={(e) => updateDraft("album", e.target.value)}
        >
          <option value="ALL">All Albums ({(filterOptions?.albums || []).length})</option>
          {(filterOptions?.albums || []).map((al) => (
            <option key={al} value={al}>
              {al}
            </option>
          ))}
        </select>

        {periodMonths.length > 0 && (
          <select
            aria-label="Filter by Royalty Period"
            value={draftFilters.royaltyMonth}
            onChange={(e) => updateDraft("royaltyMonth", e.target.value)}
          >
            <option value="ALL">All Periods ({periodMonths.length})</option>
            {periodMonths.map((pm) => (
              <option key={pm.periodKey} value={pm.periodKey}>
                {pm.label}
              </option>
            ))}
          </select>
        )}

        {hasPendingChanges && (
          <span className="pending-filter-badge">Click GO to apply</span>
        )}

        <FilterActionButtons
          loading={loading}
          canApply={hasPendingChanges}
          canClear={canClearFilters}
          onClear={resetFilters}
        />
      </form>

      {(errorMsg || filterError) && (
        <div className="warning-banner">{filterError || errorMsg}</div>
      )}

      <section className="panel table-panel">
        <div className="panel-title table-heading">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge pink">
              <Wallet size={21} />
            </div>
            <div className="tkd-head-titles">
              <h2>My Royalty Records</h2>
              <p>
                Showing {formatCount(totalRows)} matching royalty entries in your account.
              </p>
            </div>
          </div>

          <div className="table-actions">
            <select
              className="page-size-select"
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
              <option value={15}>15 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
            <button
              type="button"
              className="secondary-btn compact"
              disabled={totalRows === 0}
              onClick={() => onDownloadCsv(appliedFilters, "TKD_My_Royalties.csv")}
            >
              <Download size={14} /> CSV
            </button>
            <button
              type="button"
              className="secondary-btn compact"
              disabled={totalRows === 0 || exportBusy}
              onClick={() => onDownloadExcel(appliedFilters, "TKD_My_Royalties.xlsx")}
            >
              <Download size={14} /> Excel
            </button>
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
                      className="sortable"
                      onClick={() => toggleSort(col.key)}
                    >
                      <span className="th-inner">
                        {col.label}
                        {isActive ? (
                          sortDir === "asc" ? (
                            <ArrowUp size={12} />
                          ) : (
                            <ArrowDown size={12} />
                          )
                        ) : (
                          <ArrowUpDown size={11} className="sort-idle" />
                        )}
                      </span>
                    </th>
                  );
                })}
                <th>Info</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const region = getCountryDisplayName(r.country);
                const period = parseReportingPeriod(r.royaltyMonth);
                return (
                  <tr key={r.id}>
                    <td>
                      <b>{r.song}</b>
                    </td>
                    <td>{formatCommaSeparatedNames(r.artists)}</td>
                    <td>{r.album || <span className="muted-dash">Not listed</span>}</td>
                    <td>
                      {region && region !== r.country ? (
                        <span className="country-cell">
                          <span>{region}</span>
                          <span className="code-pill">{r.country}</span>
                        </span>
                      ) : (
                        <span className="code-pill">{r.country}</span>
                      )}
                    </td>
                    <td className="num-cell">
                      <b>
                        {formatScaledDecimal(r.royaltyScaled, {
                          minDecimals: 2,
                          maxDecimals: 8,
                        })}
                      </b>
                    </td>
                    <td className="num-cell">{formatCount(r.stream)}</td>
                    <td>
                      {period ? (
                        <span className="type-pill neutral">{period.label}</span>
                      ) : (
                        <span className="muted-dash">Not specified</span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="row-inspect-btn"
                        onClick={() => {
                          setInspectedRow(r);
                          setShowTechDetails(false);
                        }}
                      >
                        <Eye size={13} /> View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {loading ? (
            <div className="empty">Loading your royalty records...</div>
          ) : (
            rows.length === 0 && (
              <div className="empty">No royalty records match your current search or filters.</div>
            )
          )}
        </div>

        <div className="table-footer">
          <span>
            Showing {totalRows ? startIdx + 1 : 0}–{Math.min(startIdx + pageSize, totalRows)} of{" "}
            {formatCount(totalRows)} records
          </span>
          {totalPages > 1 && (
            <div className="pagination">
              <button
                type="button"
                className="page-btn"
                disabled={page <= 1}
                onClick={() => setPage(1)}
              >
                First
              </button>
              <button
                type="button"
                className="page-btn"
                disabled={page <= 1}
                onClick={() => setPage(Math.max(1, page - 1))}
              >
                Prev
              </button>
              <span className="page-indicator">
                Page {page} / {totalPages}
              </span>
              <button
                type="button"
                className="page-btn"
                disabled={page >= totalPages}
                onClick={() => setPage(Math.min(totalPages, page + 1))}
              >
                Next
              </button>
              <button
                type="button"
                className="page-btn"
                disabled={page >= totalPages}
                onClick={() => setPage(totalPages)}
              >
                Last
              </button>
            </div>
          )}
        </div>
      </section>

      {inspectedRow && (
        <div className="modal-backdrop" onClick={() => setInspectedRow(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="eyebrow">ROYALTY RECORD SUMMARY</div>
                <h3>{inspectedRow.song}</h3>
                <p>{formatCommaSeparatedNames(inspectedRow.artists)}</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close record summary"
                onClick={() => setInspectedRow(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Song Name</span>
                <div className="detail-value">{inspectedRow.song}</div>
              </div>
              <div className="detail-item">
                <span className="detail-label">Artist</span>
                <div className="detail-value">{formatCommaSeparatedNames(inspectedRow.artists)}</div>
              </div>
              <div className="detail-item">
                <span className="detail-label">Album</span>
                <div className="detail-value">{inspectedRow.album || "Not specified"}</div>
              </div>
              <div className="detail-item">
                <span className="detail-label">Country</span>
                <div className="detail-value">
                  {getCountryDisplayName(inspectedRow.country)} ({inspectedRow.country})
                </div>
              </div>
              <div className="detail-item">
                <span className="detail-label">Streams</span>
                <div className="detail-value">{formatCount(inspectedRow.stream)}</div>
              </div>
              <div className="detail-item">
                <span className="detail-label">Royalty Amount</span>
                <div className="detail-value">
                  <b>
                    {formatScaledDecimal(inspectedRow.royaltyScaled, {
                      minDecimals: 2,
                      maxDecimals: 8,
                    })}
                  </b>
                </div>
              </div>
              <div className="detail-item">
                <span className="detail-label">Royalty Period</span>
                <div className="detail-value">
                  {parseReportingPeriod(inspectedRow.royaltyMonth)?.label || "Not specified"}
                </div>
              </div>
              <div className="detail-item">
                <span className="detail-label">Label</span>
                <div className="detail-value">{inspectedRow.label || "Not specified"}</div>
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <button
                type="button"
                className="secondary-btn compact"
                onClick={() => setShowTechDetails((v) => !v)}
              >
                {showTechDetails ? "Hide full technical fields" : "Show all 21 metadata fields"}
              </button>
            </div>

            {showTechDetails && (
              <div className="detail-grid" style={{ marginTop: 12 }}>
                {METADATA_COLUMNS.map((col, idx) => {
                  const val =
                    col.key === "stream"
                      ? inspectedRow.streamRaw ?? String(inspectedRow.stream)
                      : col.key === "royalty"
                      ? inspectedRow.royaltyRaw
                      : inspectedRow[col.key];
                  return (
                    <div className="detail-item" key={col.key}>
                      <span className="detail-label">
                        #{idx + 1} {col.header}
                      </span>
                      <div className="detail-value">
                        {String(val ?? "").trim()
                          ? col.key === "artists" || col.key === "composer" || col.key === "producer"
                            ? formatCommaSeparatedNames(val)
                            : val
                          : <em className="muted-dash">(blank)</em>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
