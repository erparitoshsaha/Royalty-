import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Music2,
  PieChart as PieChartIcon,
  Radio,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import BreakdownTable from "../BreakdownTable";
import FilterActionButtons, {
  areFiltersEqual,
  hasActiveFilters,
  validateFilterDraft,
} from "../FilterActionButtons";
import { getCountryDisplayName } from "../../schema/metadataSchema";
import {
  fetchRoyaltySummary,
  fetchRoyaltyTransactions,
} from "../../utils/apiClient";
import { formatCount, formatScaledDecimal } from "../../utils/decimal";
import { formatCommaSeparatedNames } from "../../utils/analytics";
import { parseReportingPeriod } from "../../utils/period";
import {
  MissingPeriodState,
  SimpleChartTooltip,
  SimpleStatCard,
} from "./UserShared";

const PLATFORM_PIE_COLORS = [
  "#e91e63",
  "#1e88e5",
  "#fb8c00",
  "#4bc0c0",
  "#9966ff",
  "#2e9d6f",
  "#5c6bc0",
  "#ffcd56",
  "#ec407a",
  "#2b2f36",
];

export default function PlatformsPage({
  hasPlatformData,
  filterOptions,
  initialScopedOptions,
  onNavigate,
  onDownloadExcel,
  onDownloadCsv,
  exportBusy,
}) {
  const defaultYear = useMemo(() => {
    const yrs = filterOptions?.years || [];
    return yrs.length > 0 ? yrs[yrs.length - 1] : "ALL";
  }, [filterOptions]);

  const defaultFilters = useMemo(
    () => ({
      dspPlatform: "ALL",
      monthNum: "ALL",
      royaltyYear: defaultYear,
      q: "",
    }),
    [defaultYear]
  );

  const [draftFilters, setDraftFilters] = useState(() => ({
    dspPlatform: "ALL",
    monthNum: "ALL",
    royaltyYear: defaultYear,
    q: "",
  }));
  const [appliedFilters, setAppliedFilters] = useState(() => ({
    dspPlatform: "ALL",
    monthNum: "ALL",
    royaltyYear: defaultYear,
    q: "",
  }));
  const [filterError, setFilterError] = useState("");

  const [analytics, setAnalytics] = useState(null);
  const [scopedOptions, setScopedOptions] = useState(initialScopedOptions || null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [rows, setRows] = useState([]);
  const [totalRows, setTotalRows] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [sortKey, setSortKey] = useState("royalty");
  const [sortDir, setSortDir] = useState("desc");
  const [txLoading, setTxLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Synchronize default latest year once filterOptions load if nothing customized yet
  useEffect(() => {
    if (defaultYear === "ALL") return;
    setDraftFilters((prev) =>
      prev.royaltyYear === "ALL" && prev.dspPlatform === "ALL" && prev.monthNum === "ALL"
        ? { ...prev, royaltyYear: defaultYear }
        : prev
    );
    setAppliedFilters((prev) =>
      prev.royaltyYear === "ALL" && prev.dspPlatform === "ALL" && prev.monthNum === "ALL"
        ? { ...prev, royaltyYear: defaultYear }
        : prev
    );
  }, [defaultYear]);

  useEffect(() => {
    if (!hasPlatformData) return;
    let active = true;
    async function loadSummary() {
      setSummaryLoading(true);
      setErrorMsg("");
      try {
        const res = await fetchRoyaltySummary(appliedFilters);
        if (!active) return;
        setAnalytics(res.analytics);
        if (res.scopedOptions) setScopedOptions(res.scopedOptions);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err.message || "Unable to load platform summary.");
      } finally {
        if (active) setSummaryLoading(false);
      }
    }
    loadSummary();
    return () => {
      active = false;
    };
  }, [hasPlatformData, appliedFilters]);

  useEffect(() => {
    if (!hasPlatformData) return;
    let active = true;
    async function loadRows() {
      setTxLoading(true);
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
        setErrorMsg(err.message || "Unable to load platform records.");
      } finally {
        if (active) setTxLoading(false);
      }
    }
    loadRows();
    return () => {
      active = false;
    };
  }, [hasPlatformData, appliedFilters, sortKey, sortDir, page, pageSize]);

  const byPlatformIndex = (scopedOptions || initialScopedOptions)?.cascadeIndex?.byPlatform || null;
  const availablePlatforms = filterOptions?.platforms || [];

  const draftPlatformMeta =
    byPlatformIndex?.[draftFilters.dspPlatform] || byPlatformIndex?.ALL || null;
  const availableMonths = draftPlatformMeta?.months || scopedOptions?.platformMonths || [];
  const availableYears =
    draftPlatformMeta?.yearsByMonth?.[draftFilters.monthNum] ||
    draftPlatformMeta?.yearsByMonth?.ALL ||
    filterOptions?.years ||
    [];

  const hasPendingChanges = useMemo(
    () => !areFiltersEqual(draftFilters, appliedFilters),
    [draftFilters, appliedFilters]
  );

  const canClearFilters = useMemo(
    () =>
      hasActiveFilters(draftFilters, defaultFilters) ||
      hasActiveFilters(appliedFilters, defaultFilters),
    [draftFilters, appliedFilters, defaultFilters]
  );

  if (!hasPlatformData) {
    return (
      <MissingPeriodState
        icon={Radio}
        title="Platform Analytics Not Available Yet"
        description="Platform data will appear when platform information is available."
        explanation="The DSP (Platform) and DSP ID columns are empty in the current dataset, so no streaming platform names or statistics are fabricated. Once a dataset containing platform names is imported, all platform comparisons, charts, and reports will populate automatically."
        onGoToRoyalties={() => onNavigate("My Royalties")}
        onGoToOverview={() => onNavigate("Dashboard")}
      />
    );
  }

  const handleDraftPlatformChange = (nextPlat) => {
    setFilterError("");
    const platMeta = byPlatformIndex?.[nextPlat] || byPlatformIndex?.ALL;
    const nextYears = platMeta?.yearsByMonth?.ALL || filterOptions?.years || [];
    const nextYr = nextYears.length > 0 ? nextYears[nextYears.length - 1] : "ALL";
    setDraftFilters((prev) => ({
      ...prev,
      dspPlatform: nextPlat,
      monthNum: "ALL",
      royaltyYear: nextYr,
    }));
  };

  const handleDraftMonthChange = (nextMonth) => {
    setFilterError("");
    const platMeta =
      byPlatformIndex?.[draftFilters.dspPlatform] || byPlatformIndex?.ALL;
    const nextYears =
      platMeta?.yearsByMonth?.[nextMonth] ||
      platMeta?.yearsByMonth?.ALL ||
      filterOptions?.years ||
      [];
    const nextYr = nextYears.includes(draftFilters.royaltyYear)
      ? draftFilters.royaltyYear
      : nextYears.length > 0
      ? nextYears[nextYears.length - 1]
      : "ALL";
    setDraftFilters((prev) => ({
      ...prev,
      monthNum: nextMonth,
      royaltyYear: nextYr,
    }));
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
    setDraftFilters({ ...defaultFilters });
    setAppliedFilters({ ...defaultFilters });
    setPage(1);
  };

  const byDsp = analytics?.byDsp || [];
  const byTrack = analytics?.byTrack || [];
  const totalSongsAcrossSelection = byTrack.length;
  const topPlatform = byDsp[0] || null;
  const isFetching = summaryLoading || txLoading;

  const comparisonChartData = byDsp.slice(0, 12).map((p) => ({
    name: p.platform.length > 15 ? `${p.platform.slice(0, 14)}…` : p.platform,
    fullName: p.platform,
    royalty: p.royaltyNum,
    royaltyScaled: p.royaltyScaled,
    streams: p.streams,
    count: p.count,
    sharePct: p.sharePct,
  }));

  const pieData = byDsp.slice(0, 8).map((p) => ({
    name: p.platform,
    value: p.royaltyNum,
    royaltyScaled: p.royaltyScaled,
    streams: p.streams,
    count: p.count,
    sharePct: p.sharePct,
  }));

  const appliedPlat = appliedFilters.dspPlatform;
  const appliedYear = appliedFilters.royaltyYear;
  const fileTag =
    appliedPlat && appliedPlat !== "ALL"
      ? appliedPlat.replace(/[^A-Za-z0-9_-]+/g, "_")
      : "All_Platforms";

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "royalty" || key === "stream" ? "desc" : "asc");
    }
    setPage(1);
  };

  const startIdx = (page - 1) * pageSize;

  return (
    <div className="user-page-stack">
      {/* Platform Summary KPI Cards */}
      <div className="user-stats-grid-4">
        <SimpleStatCard
          title="Platforms"
          value={formatCount(byDsp.length)}
          icon={Radio}
          variant="blue"
          subtitle={
            topPlatform
              ? `Top: ${topPlatform.platform} (${topPlatform.sharePct.toFixed(1)}%)`
              : "Active streaming services"
          }
        />
        <SimpleStatCard
          title="Platform Royalty"
          value={formatScaledDecimal(analytics?.totalRoyaltyScaled || 0n, {
            minDecimals: 2,
            maxDecimals: 4,
          })}
          icon={Wallet}
          variant="pink"
          subtitle={
            appliedYear !== "ALL"
              ? `Total across matching platforms (${appliedYear})`
              : "Total across matching platforms"
          }
        />
        <SimpleStatCard
          title="Platform Streams"
          value={formatCount(analytics?.totalStreams || 0)}
          icon={Activity}
          variant="orange"
          subtitle={
            appliedYear !== "ALL"
              ? `Total streams in ${appliedYear}`
              : "Total streams on selected platforms"
          }
        />
        <SimpleStatCard
          title="Songs on Platforms"
          value={formatCount(totalSongsAcrossSelection)}
          icon={Music2}
          variant="dark"
          subtitle="Unique tracks earning royalties"
        />
      </div>

      {/* Search, Platform Selector & Platform Report Downloads (Country removed; applies on GO) */}
      <form className="filter-bar" onSubmit={handleGoSubmit}>
        <div className="filter-title">
          <SlidersHorizontal size={15} />
          <span>Platform Filters</span>
        </div>

        <div className="filter-search">
          <Search size={14} />
          <input
            aria-label="Search by platform or song"
            placeholder="Search by platform, DSP ID, or song..."
            value={draftFilters.q}
            onChange={(e) => {
              setFilterError("");
              setDraftFilters((prev) => ({ ...prev, q: e.target.value }));
            }}
          />
        </div>

        <select
          aria-label="Select Platform"
          value={draftFilters.dspPlatform}
          onChange={(e) => handleDraftPlatformChange(e.target.value)}
        >
          <option value="ALL">All Platforms ({availablePlatforms.length})</option>
          {availablePlatforms.map((plat) => (
            <option key={plat} value={plat}>
              {plat}
            </option>
          ))}
        </select>

        {availableMonths.length > 0 && (
          <select
            aria-label="Select Month"
            value={draftFilters.monthNum}
            onChange={(e) => handleDraftMonthChange(e.target.value)}
          >
            <option value="ALL">All Months ({availableMonths.length})</option>
            {availableMonths.map((mo) => (
              <option key={mo.value} value={mo.value}>
                {mo.label}
              </option>
            ))}
          </select>
        )}

        {availableYears.length > 0 && (
          <select
            aria-label="Select Year"
            value={
              availableYears.includes(draftFilters.royaltyYear)
                ? draftFilters.royaltyYear
                : availableYears[availableYears.length - 1]
            }
            onChange={(e) => {
              setFilterError("");
              setDraftFilters((prev) => ({ ...prev, royaltyYear: e.target.value }));
            }}
          >
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        )}

        {hasPendingChanges && (
          <span className="pending-filter-badge">Click GO to apply</span>
        )}

        <FilterActionButtons
          loading={isFetching}
          canApply={hasPendingChanges}
          canClear={canClearFilters}
          onClear={resetFilters}
        />

        <button
          type="button"
          className="secondary-btn compact"
          disabled={totalRows === 0}
          onClick={() =>
            onDownloadCsv(appliedFilters, `TKD_Platform_Report_${fileTag}.csv`)
          }
        >
          <Download size={14} /> CSV
        </button>
        <button
          type="button"
          className="primary-btn compact"
          disabled={totalRows === 0 || exportBusy}
          onClick={() =>
            onDownloadExcel(appliedFilters, `TKD_Platform_Report_${fileTag}.xlsx`)
          }
        >
          <Download size={14} /> {exportBusy ? "Preparing..." : "Excel"}
        </button>
      </form>

      {(errorMsg || filterError) && (
        <div className="warning-banner">{filterError || errorMsg}</div>
      )}

      {/* Platform Comparison Charts */}
      {summaryLoading && !analytics ? (
        <div className="panel report-panel">
          <div className="empty">Loading platform comparison charts...</div>
        </div>
      ) : (
        <div className="charts-grid">
          <section className="panel chart-panel">
            <div className="tkd-panel-head">
              <div className="tkd-head-left">
                <div className="tkd-icon-badge blue">
                  <TrendingUp size={21} />
                </div>
                <div className="tkd-head-titles">
                  <h2>Platform Royalty &amp; Streams Comparison</h2>
                  <p>Compare earnings against stream count per platform.</p>
                </div>
              </div>
              <div className="dot-legend">
                <span>
                  <i style={{ background: "#e91e63" }} /> Royalty
                </span>
                <span>
                  <i style={{ background: "#1e88e5" }} /> Streams
                </span>
              </div>
            </div>
            {comparisonChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <ComposedChart
                  data={comparisonChartData}
                  margin={{ top: 10, right: 12, left: 4, bottom: 18 }}
                >
                  <CartesianGrid stroke="#eceff3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={58}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#344767", fontSize: 11 }}
                  />
                  <YAxis
                    yAxisId="r"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#7b809a", fontSize: 10.5 }}
                  />
                  <YAxis
                    yAxisId="s"
                    orientation="right"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#7b809a", fontSize: 10.5 }}
                  />
                  <Tooltip content={<SimpleChartTooltip />} />
                  <Bar
                    isAnimationActive={false}
                    yAxisId="r"
                    dataKey="royalty"
                    name="Royalty"
                    fill="#e91e63"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={36}
                  />
                  <Line
                    isAnimationActive={false}
                    yAxisId="s"
                    type="monotone"
                    dataKey="streams"
                    name="Streams"
                    stroke="#1e88e5"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: "#1e88e5" }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="empty">No platform records match your filter.</div>
            )}
          </section>

          <section className="panel chart-panel">
            <div className="tkd-panel-head">
              <div className="tkd-head-left">
                <div className="tkd-icon-badge orange">
                  <PieChartIcon size={21} />
                </div>
                <div className="tkd-head-titles">
                  <h2>Platform Royalty Contribution</h2>
                  <p>Share of total royalty earned from each service.</p>
                </div>
              </div>
              <span className="chart-label">{byDsp.length} PLATFORMS</span>
            </div>
            {pieData.length > 0 ? (
              <>
                <div className="pie-wrap">
                  <ResponsiveContainer width="100%" height={205}>
                    <PieChart>
                      <Pie
                        isAnimationActive={false}
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        outerRadius={82}
                        stroke="#ffffff"
                        strokeWidth={2}
                      >
                        {pieData.map((entry, i) => (
                          <Cell
                            key={entry.name}
                            fill={PLATFORM_PIE_COLORS[i % PLATFORM_PIE_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip content={<SimpleChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="legend-list">
                  {pieData.map((x, i) => (
                    <div key={x.name}>
                      <span>
                        <i
                          style={{
                            background:
                              PLATFORM_PIE_COLORS[i % PLATFORM_PIE_COLORS.length],
                          }}
                        />
                        {x.name}
                      </span>
                      <b>
                        {formatScaledDecimal(x.royaltyScaled, {
                          minDecimals: 2,
                          maxDecimals: 4,
                        })}{" "}
                        <small>({x.sharePct.toFixed(1)}%)</small>
                      </b>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="empty">No platform share data to plot.</div>
            )}
          </section>
        </div>
      )}

      {/* Platform-wise Royalty & Stream Breakdown Table */}
      <BreakdownTable
        title="Platform-wise Royalty & Stream Breakdown"
        subtitle="Click column headers to sort by streams, royalty, song count, or contribution share."
        rows={byDsp}
        getRowKey={(p) => p.platform}
        searchPlaceholder="Search platform..."
        pageSizeDefault={15}
        columns={[
          {
            key: "platform",
            label: "Platform",
            sortType: "string",
            render: (p) => <b>{p.platform}</b>,
          },
          {
            key: "dspIds",
            label: "DSP ID(s)",
            sortType: "string",
            searchValue: (p) => (p.dspIds || []).join(", "),
            render: (p) =>
              p.dspIds?.length ? (
                <span className="mono-text">{p.dspIds.slice(0, 3).join(", ")}</span>
              ) : (
                <span className="muted-dash">—</span>
              ),
          },
          {
            key: "uniqueTracks",
            label: "Songs",
            sortType: "number",
            render: (p) => formatCount(p.uniqueTracks ?? 0),
          },
          {
            key: "streams",
            label: "Streams",
            sortType: "number",
            render: (p) => formatCount(p.streams),
          },
          {
            key: "royaltyScaled",
            label: "Total Royalty",
            sortType: "bigint",
            render: (p) => (
              <b>
                {formatScaledDecimal(p.royaltyScaled, {
                  minDecimals: 2,
                  maxDecimals: 6,
                })}
              </b>
            ),
          },
          {
            key: "sharePct",
            label: "Contribution",
            sortType: "number",
            render: (p) => `${p.sharePct.toFixed(1)}%`,
          },
        ]}
      />

      {/* Top-Performing Songs on Each Platform */}
      {byDsp.length > 0 && (
        <section className="panel report-panel">
          <div className="tkd-panel-head">
            <div className="tkd-head-left">
              <div className="tkd-icon-badge pink">
                <Music2 size={21} />
              </div>
              <div className="tkd-head-titles">
                <h2>Top-Performing Songs on Each Platform</h2>
                <p>Best performing tracks broken down per streaming service.</p>
              </div>
            </div>
          </div>

          <div className="platform-top-grid">
            {byDsp.slice(0, 8).map((plat) => (
              <div key={plat.platform} className="platform-song-card">
                <div className="platform-song-head">
                  <div>
                    <b>{plat.platform}</b>
                    <span>
                      {formatCount(plat.uniqueTracks ?? 0)} songs ·{" "}
                      {formatCount(plat.streams)} streams
                    </span>
                  </div>
                  <span className="type-pill neutral">
                    {formatScaledDecimal(plat.royaltyScaled, {
                      minDecimals: 2,
                      maxDecimals: 4,
                    })}{" "}
                    ({plat.sharePct.toFixed(1)}%)
                  </span>
                </div>

                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Song</th>
                        <th>Streams</th>
                        <th>Royalty</th>
                        <th>Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(plat.topSongs || []).slice(0, 5).map((song) => (
                        <tr key={`${plat.platform}-${song.isrc}-${song.song}`}>
                          <td>
                            <b>{song.song}</b>
                            <div className="sub-text">{formatCommaSeparatedNames(song.artists)}</div>
                          </td>
                          <td className="num-cell">{formatCount(song.streams)}</td>
                          <td className="num-cell">
                            <b>
                              {formatScaledDecimal(song.royaltyScaled, {
                                minDecimals: 2,
                                maxDecimals: 6,
                              })}
                            </b>
                          </td>
                          <td className="num-cell">{song.sharePct.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Song-wise Performance for Active Platform Selection */}
      <BreakdownTable
        title={`Song-wise Performance${appliedPlat !== "ALL" ? ` on ${appliedPlat}` : ""}`}
        subtitle="Songs ranked by royalty across your selected platform, month, and year."
        rows={byTrack}
        getRowKey={(r) => `${r.isrc}-${r.song}`}
        searchPlaceholder="Search song or artist..."
        pageSizeDefault={15}
        columns={[
          {
            key: "song",
            label: "Song",
            sortType: "string",
            render: (r) => (
              <div>
                <b>{r.song}</b>
                <div className="sub-text">{formatCommaSeparatedNames(r.artists)}</div>
              </div>
            ),
          },
          { key: "album", label: "Album", sortType: "string" },
          {
            key: "streams",
            label: "Streams",
            sortType: "number",
            render: (r) => formatCount(r.streams),
          },
          {
            key: "royaltyScaled",
            label: "Royalty",
            sortType: "bigint",
            render: (r) => (
              <b>
                {formatScaledDecimal(r.royaltyScaled, {
                  minDecimals: 2,
                  maxDecimals: 6,
                })}
              </b>
            ),
          },
          {
            key: "sharePct",
            label: "Share",
            sortType: "number",
            render: (r) => `${r.sharePct.toFixed(1)}%`,
          },
        ]}
      />

      {/* Detailed Platform-wise Records */}
      <section className="panel table-panel">
        <div className="panel-title table-heading">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge dark">
              <Radio size={20} />
            </div>
            <div className="tkd-head-titles">
              <h2>Detailed Platform-wise Records</h2>
              <p>
                Showing {formatCount(totalRows)} matching records
                {appliedPlat !== "ALL" ? ` on ${appliedPlat}` : ""}.
              </p>
            </div>
          </div>
          <div className="table-actions">
            <select
              className="page-size-select"
              aria-label="Platform records per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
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
                {[
                  { key: "dspPlatform", label: "Platform" },
                  { key: "dspId", label: "DSP ID" },
                  { key: "song", label: "Song Name" },
                  { key: "artists", label: "Artist" },
                  { key: "country", label: "Country" },
                  { key: "stream", label: "Streams" },
                  { key: "royalty", label: "Royalty" },
                  { key: "royaltyMonth", label: "Period" },
                ].map((col) => {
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
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const region = getCountryDisplayName(r.country);
                const period = parseReportingPeriod(r.royaltyMonth);
                return (
                  <tr key={r.id}>
                    <td>
                      <b>{r.dspPlatform || "—"}</b>
                    </td>
                    <td>
                      {r.dspId ? (
                        <span className="mono-text">{r.dspId}</span>
                      ) : (
                        <span className="muted-dash">—</span>
                      )}
                    </td>
                    <td>{r.song}</td>
                    <td>{formatCommaSeparatedNames(r.artists)}</td>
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
                    <td className="num-cell">{formatCount(r.stream)}</td>
                    <td className="num-cell">
                      <b>
                        {formatScaledDecimal(r.royaltyScaled, {
                          minDecimals: 2,
                          maxDecimals: 6,
                        })}
                      </b>
                    </td>
                    <td>
                      {period ? (
                        <span className="type-pill neutral">{period.label}</span>
                      ) : (
                        <span className="muted-dash">Not specified</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {txLoading ? (
            <div className="empty">Loading platform records...</div>
          ) : (
            rows.length === 0 && (
              <div className="empty">No platform records match the current filter.</div>
            )
          )}
        </div>

        <div className="table-footer">
          <span>
            Showing {totalRows ? startIdx + 1 : 0}–
            {Math.min(startIdx + pageSize, totalRows)} of {formatCount(totalRows)} records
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
    </div>
  );
}
