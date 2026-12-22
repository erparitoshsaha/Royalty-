import React, { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  CalendarDays,
  Download,
  Globe2,
  Music2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import BreakdownTable from "../BreakdownTable";
import FilterActionButtons from "../FilterActionButtons";
import { fetchPeriodAnalytics } from "../../utils/apiClient";
import { formatCount, formatScaledDecimal } from "../../utils/decimal";
import { formatCommaSeparatedNames } from "../../utils/analytics";
import {
  ComparisonBadge,
  MissingPeriodState,
  SimpleChartTooltip,
  SimpleStatCard,
} from "./UserShared";

export function MonthlyReportsPage({
  onNavigate,
  onDownloadExcel,
  onDownloadCsv,
  exportBusy,
}) {
  const [defaultSelection, setDefaultSelection] = useState({ year: "", period: "" });
  const [draftYear, setDraftYear] = useState("");
  const [draftPeriod, setDraftPeriod] = useState("");
  const [requestedSelection, setRequestedSelection] = useState(null);
  const [periodData, setPeriodData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetchPeriodAnalytics({
          mode: "monthly",
          monthYear: requestedSelection?.year || "ALL",
          period: requestedSelection?.period || "",
        });
        if (!active) return;
        setPeriodData(res);
        const resolvedYr =
          res.monthly?.selectedPeriod?.year ||
          res.availableYears?.[res.availableYears.length - 1] ||
          "";
        const resolvedPeriod = res.monthly?.selectedPeriod?.periodKey || "";
        if (!requestedSelection && resolvedYr) {
          setDefaultSelection((prev) =>
            prev.year ? prev : { year: resolvedYr, period: resolvedPeriod }
          );
          setDraftYear((prev) => prev || resolvedYr);
          setDraftPeriod((prev) => prev || resolvedPeriod);
        }
      } catch (err) {
        if (!active) return;
        setErrorMsg(err.message || "Unable to load monthly analytics.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [requestedSelection]);

  if (loading && !periodData) {
    return (
      <div className="panel report-panel">
        <div className="empty">Loading monthly royalty report...</div>
      </div>
    );
  }

  if (errorMsg) {
    return <div className="warning-banner">{errorMsg}</div>;
  }

  if (!periodData?.hasReportingPeriod || !periodData.monthly) {
    return (
      <MissingPeriodState
        title="Monthly Reports Not Available Yet"
        description="Your current royalty dataset does not contain monthly reporting dates."
        onGoToRoyalties={() => onNavigate("My Royalties")}
        onGoToOverview={() => onNavigate("Dashboard")}
      />
    );
  }

  const { availableYears = [], availableMonths = [], monthly } = periodData;
  const currentDraftYear =
    draftYear ||
    monthly.selectedPeriod?.year ||
    availableYears[availableYears.length - 1] ||
    "ALL";
  const draftMonthsForYear =
    currentDraftYear === "ALL"
      ? availableMonths
      : availableMonths.filter((m) => m.year === currentDraftYear);
  const monthOptions = draftMonthsForYear.length > 0 ? draftMonthsForYear : availableMonths;
  const currentDraftPeriod = monthOptions.some((m) => m.periodKey === draftPeriod)
    ? draftPeriod
    : monthOptions[monthOptions.length - 1]?.periodKey || "";

  const activeKey = monthly.selectedPeriod?.periodKey || "";
  const activeLabel = monthly.selectedPeriod?.label || activeKey;
  const activeYearApplied = monthly.selectedPeriod?.year || "";
  const mAnalytics = monthly.analytics;
  const comp = monthly.comparison;

  const hasPendingMonthly =
    currentDraftYear !== activeYearApplied || currentDraftPeriod !== activeKey;
  const canClearMonthly =
    hasPendingMonthly ||
    Boolean(
      defaultSelection.year &&
        (activeYearApplied !== defaultSelection.year ||
          activeKey !== defaultSelection.period)
    );

  const handleDraftYearChange = (nextYear) => {
    setDraftYear(nextYear);
    const matching = availableMonths.filter((m) => m.year === nextYear);
    const fallbackPeriod =
      matching[matching.length - 1]?.periodKey ||
      availableMonths[availableMonths.length - 1]?.periodKey ||
      "";
    setDraftPeriod(fallbackPeriod);
  };

  const handleMonthlyGo = (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (loading || !hasPendingMonthly) return;
    setDraftYear(currentDraftYear);
    setDraftPeriod(currentDraftPeriod);
    setRequestedSelection({ year: currentDraftYear, period: currentDraftPeriod });
  };

  const handleMonthlyClear = () => {
    const defYr =
      defaultSelection.year || availableYears[availableYears.length - 1] || "";
    const defPr =
      defaultSelection.period ||
      availableMonths[availableMonths.length - 1]?.periodKey ||
      "";
    setDraftYear(defYr);
    setDraftPeriod(defPr);
    if (activeYearApplied !== defYr || activeKey !== defPr) {
      setRequestedSelection({ year: defYr, period: defPr });
    }
  };

  const trendChartData = (monthly.trend || []).map((m) => ({
    periodKey: m.periodKey,
    year: m.year,
    name: m.shortLabel || m.month,
    fullName: m.label || m.month,
    royalty: m.royaltyNum,
    royaltyScaled: m.royaltyScaled,
    streams: m.streams,
    count: m.count,
  }));

  return (
    <div className="user-page-stack">
      {/* Month & Year Selector (applies on GO) + Downloads */}
      <div className="panel report-controls-card">
        <form className="report-controls-left" onSubmit={handleMonthlyGo}>
          <div className="control-group">
            <label htmlFor="monthly-year-select">Year</label>
            <select
              id="monthly-year-select"
              value={currentDraftYear}
              onChange={(e) => handleDraftYearChange(e.target.value)}
            >
              {availableYears.length > 0 ? (
                availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))
              ) : (
                <option value="ALL">Reporting Periods</option>
              )}
            </select>
          </div>

          <div className="control-group">
            <label htmlFor="monthly-period-select">Month</label>
            <select
              id="monthly-period-select"
              value={currentDraftPeriod}
              onChange={(e) => setDraftPeriod(e.target.value)}
            >
              {monthOptions.map((mo) => (
                <option key={mo.periodKey} value={mo.periodKey}>
                  {mo.label}
                </option>
              ))}
            </select>
          </div>

          {hasPendingMonthly && (
            <span className="pending-filter-badge">Click GO to apply</span>
          )}

          <FilterActionButtons
            loading={loading}
            canApply={hasPendingMonthly}
            canClear={canClearMonthly}
            onClear={handleMonthlyClear}
          />
        </form>

        <div className="report-controls-right">
          <button
            type="button"
            className="secondary-btn compact"
            disabled={mAnalytics.recordCount === 0}
            onClick={() =>
              onDownloadCsv(
                { royaltyMonth: activeKey },
                `TKD_Monthly_Report_${activeKey}.csv`
              )
            }
          >
            <Download size={14} /> Monthly CSV
          </button>
          <button
            type="button"
            className="primary-btn compact"
            disabled={mAnalytics.recordCount === 0 || exportBusy}
            onClick={() =>
              onDownloadExcel(
                { royaltyMonth: activeKey },
                `TKD_Monthly_Report_${activeKey}.xlsx`
              )
            }
          >
            <Download size={14} /> {exportBusy ? "Preparing..." : "Monthly Excel"}
          </button>
        </div>
      </div>

      {/* 3 Simple Monthly Summary Cards */}
      <div className="user-stats-grid-3">
        <SimpleStatCard
          title={`Royalty — ${activeLabel}`}
          value={formatScaledDecimal(mAnalytics.totalRoyaltyScaled, {
            minDecimals: 2,
            maxDecimals: 4,
          })}
          icon={Wallet}
          variant="pink"
          badge={
            <ComparisonBadge
              diffScaled={comp?.royaltyDiffScaled}
              pct={comp?.royaltyChangePct}
              previousLabel={comp?.previousLabel}
              mode="royalty"
            />
          }
        />
        <SimpleStatCard
          title={`Streams — ${activeLabel}`}
          value={formatCount(mAnalytics.totalStreams)}
          icon={Activity}
          variant="orange"
          badge={
            <ComparisonBadge
              streamsDiff={comp?.streamsDiff}
              streamsPct={comp?.streamsChangePct}
              previousLabel={comp?.previousLabel}
              mode="streams"
            />
          }
        />
        <SimpleStatCard
          title="Previous Month Reference"
          value={
            comp
              ? formatScaledDecimal(comp.previousRoyaltyScaled, {
                  minDecimals: 2,
                  maxDecimals: 4,
                })
              : "N/A"
          }
          icon={CalendarDays}
          variant="blue"
          subtitle={
            comp
              ? `${comp.previousLabel}: ${formatCount(comp.previousStreams)} streams`
              : `${mAnalytics.byTrack.length} songs across ${mAnalytics.byCountry.length} countries`
          }
        />
      </div>

      {/* Month-wise Royalty Trend Chart */}
      <section className="panel chart-panel">
        <div className="tkd-panel-head">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge blue">
              <TrendingUp size={21} />
            </div>
            <div className="tkd-head-titles">
              <h2>Month-wise Royalty Trend</h2>
              <p>Choose Year &amp; Month above and click GO to inspect another month. Selected month highlighted in pink.</p>
            </div>
          </div>
          <span className="chart-label">{trendChartData.length} MONTHS</span>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={trendChartData} margin={{ top: 10, right: 14, left: 4, bottom: 8 }}>
            <CartesianGrid stroke="#eceff3" vertical={false} />
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              minTickGap={14}
              tick={{ fill: "#344767", fontSize: 11.5 }}
            />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10.5 }} />
            <Tooltip content={<SimpleChartTooltip />} />
            <Bar
              isAnimationActive={false}
              dataKey="royalty"
              radius={[6, 6, 0, 0]}
              maxBarSize={44}
              cursor="pointer"
              onClick={(barData) => {
                const pk = barData?.periodKey || barData?.payload?.periodKey;
                const yr = barData?.year || barData?.payload?.year || pk?.slice(0, 4);
                if (pk) {
                  if (yr) setDraftYear(yr);
                  setDraftPeriod(pk);
                }
              }}
            >
              {trendChartData.map((entry) => (
                <Cell
                  key={entry.periodKey}
                  fill={entry.periodKey === activeKey ? "#e91e63" : "#36a2eb"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </section>

      {/* Country-wise & Song-wise Breakdown for Selected Month */}
      <div className="user-tables-split">
        <BreakdownTable
          title={`Countries in ${activeLabel}`}
          subtitle="Where your royalties came from this month."
          rows={mAnalytics.byCountry}
          getRowKey={(r) => r.code}
          searchPlaceholder="Search country..."
          pageSizeDefault={10}
          columns={[
            {
              key: "name",
              label: "Country",
              sortType: "string",
              render: (r) => (
                <span className="country-cell">
                  <b>{r.name || r.code}</b>
                  <span className="code-pill">{r.code}</span>
                </span>
              ),
            },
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
                <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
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

        <BreakdownTable
          title={`Songs in ${activeLabel}`}
          subtitle="Track performance during the selected month."
          rows={mAnalytics.byTrack}
          getRowKey={(r) => `${r.isrc}-${r.song}`}
          searchPlaceholder="Search song or artist..."
          pageSizeDefault={10}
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
                <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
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
      </div>
    </div>
  );
}

export function YearlyReportsPage({
  onNavigate,
  onDownloadExcel,
  onDownloadCsv,
  exportBusy,
}) {
  const [defaultYear, setDefaultYear] = useState("");
  const [draftYear, setDraftYear] = useState("");
  const [requestedYear, setRequestedYear] = useState("");
  const [periodData, setPeriodData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetchPeriodAnalytics({
          mode: "yearly",
          year: requestedYear,
        });
        if (!active) return;
        setPeriodData(res);
        const resolvedYr = res.yearly?.selectedYear || "";
        if (!requestedYear && resolvedYr) {
          setDefaultYear((prev) => prev || resolvedYr);
          setDraftYear((prev) => prev || resolvedYr);
        }
      } catch (err) {
        if (!active) return;
        setErrorMsg(err.message || "Unable to load yearly analytics.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [requestedYear]);

  if (loading && !periodData) {
    return (
      <div className="panel report-panel">
        <div className="empty">Loading yearly royalty report...</div>
      </div>
    );
  }

  if (errorMsg) {
    return <div className="warning-banner">{errorMsg}</div>;
  }

  if (!periodData?.hasReportingPeriod || !periodData.yearly) {
    return (
      <MissingPeriodState
        title="Yearly Reports Not Available Yet"
        description="Your current royalty dataset does not contain yearly reporting dates."
        onGoToRoyalties={() => onNavigate("My Royalties")}
        onGoToOverview={() => onNavigate("Dashboard")}
      />
    );
  }

  const { availableYears = [], yearly } = periodData;
  const activeYear = yearly.selectedYear;
  const currentDraftYear = draftYear || activeYear;
  const hasPendingYearly = currentDraftYear !== activeYear;
  const canClearYearly =
    hasPendingYearly || Boolean(defaultYear && activeYear !== defaultYear);

  const handleYearlyGo = (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (loading || !hasPendingYearly) return;
    setRequestedYear(currentDraftYear);
  };

  const handleYearlyClear = () => {
    const defYr = defaultYear || availableYears[availableYears.length - 1] || "";
    setDraftYear(defYr);
    if (activeYear !== defYr) {
      setRequestedYear(defYr);
    }
  };

  const yAnalytics = yearly.analytics;
  const comp = yearly.comparison;

  const calendarData = (yearly.calendarMonths || []).map((m) => ({
    name: m.monthShort,
    fullName: m.label,
    royalty: m.royaltyNum,
    royaltyScaled: m.royaltyScaled,
    streams: m.streams,
    count: m.count,
  }));

  return (
    <div className="user-page-stack">
      {/* Year Selector (applies on GO) + Downloads */}
      <div className="panel report-controls-card">
        <form className="report-controls-left" onSubmit={handleYearlyGo}>
          <div className="control-group">
            <label htmlFor="yearly-year-select">Reporting Year</label>
            <select
              id="yearly-year-select"
              value={currentDraftYear}
              onChange={(e) => setDraftYear(e.target.value)}
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          {hasPendingYearly && (
            <span className="pending-filter-badge">Click GO to apply</span>
          )}

          <FilterActionButtons
            loading={loading}
            canApply={hasPendingYearly}
            canClear={canClearYearly}
            onClear={handleYearlyClear}
          />
        </form>

        <div className="report-controls-right">
          <button
            type="button"
            className="secondary-btn compact"
            disabled={yAnalytics.recordCount === 0}
            onClick={() =>
              onDownloadCsv(
                { royaltyYear: activeYear },
                `TKD_Yearly_Report_${activeYear}.csv`
              )
            }
          >
            <Download size={14} /> Yearly CSV
          </button>
          <button
            type="button"
            className="primary-btn compact"
            disabled={yAnalytics.recordCount === 0 || exportBusy}
            onClick={() =>
              onDownloadExcel(
                { royaltyYear: activeYear },
                `TKD_Yearly_Report_${activeYear}.xlsx`
              )
            }
          >
            <Download size={14} /> {exportBusy ? "Preparing..." : "Yearly Excel"}
          </button>
        </div>
      </div>

      {/* 3 Simple Yearly Summary Cards */}
      <div className="user-stats-grid-3">
        <SimpleStatCard
          title={`Total Royalty (${activeYear})`}
          value={formatScaledDecimal(yAnalytics.totalRoyaltyScaled, {
            minDecimals: 2,
            maxDecimals: 4,
          })}
          icon={Wallet}
          variant="pink"
          badge={
            <ComparisonBadge
              diffScaled={comp?.royaltyDiffScaled}
              pct={comp?.royaltyChangePct}
              previousLabel={comp?.previousYear}
              mode="royalty"
            />
          }
        />
        <SimpleStatCard
          title={`Total Streams (${activeYear})`}
          value={formatCount(yAnalytics.totalStreams)}
          icon={Activity}
          variant="orange"
          badge={
            <ComparisonBadge
              streamsDiff={comp?.streamsDiff}
              streamsPct={comp?.streamsChangePct}
              previousLabel={comp?.previousYear}
              mode="streams"
            />
          }
        />
        <SimpleStatCard
          title="Previous Year Reference"
          value={
            comp
              ? formatScaledDecimal(comp.previousRoyaltyScaled, {
                  minDecimals: 2,
                  maxDecimals: 4,
                })
              : "N/A"
          }
          icon={BarChart3}
          variant="dark"
          subtitle={
            comp
              ? `${comp.previousYear}: ${formatCount(comp.previousStreams)} streams`
              : `${yAnalytics.byTrack.length} songs · ${yAnalytics.byCountry.length} countries`
          }
        />
      </div>

      {/* Month-by-Month Chart for Selected Year */}
      <section className="panel chart-panel">
        <div className="tkd-panel-head">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge orange">
              <BarChart3 size={21} />
            </div>
            <div className="tkd-head-titles">
              <h2>Month-by-Month Royalty in {activeYear}</h2>
              <p>Breakdown across all 12 calendar months for {activeYear}.</p>
            </div>
          </div>
          <span className="chart-label">{yAnalytics.byRoyaltyMonth.length} ACTIVE MONTHS</span>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={calendarData} margin={{ top: 10, right: 14, left: 4, bottom: 8 }}>
            <CartesianGrid stroke="#eceff3" vertical={false} />
            <XAxis
              dataKey="name"
              interval={0}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#344767", fontSize: 11 }}
            />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10.5 }} />
            <Tooltip content={<SimpleChartTooltip />} />
            <Bar
              isAnimationActive={false}
              dataKey="royalty"
              fill="#fb8c00"
              radius={[6, 6, 0, 0]}
              maxBarSize={38}
            />
          </BarChart>
        </ResponsiveContainer>
      </section>

      {/* Country-wise & Platform-wise Breakdown for Year */}
      <div className="user-tables-split">
        <BreakdownTable
          title={`Countries in ${activeYear}`}
          subtitle="Yearly royalty performance by territory."
          rows={yAnalytics.byCountry}
          getRowKey={(r) => r.code}
          searchPlaceholder="Search country..."
          pageSizeDefault={10}
          columns={[
            {
              key: "name",
              label: "Country",
              sortType: "string",
              render: (r) => (
                <span className="country-cell">
                  <b>{r.name || r.code}</b>
                  <span className="code-pill">{r.code}</span>
                </span>
              ),
            },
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
                <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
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

        {yAnalytics.byDsp && yAnalytics.byDsp.length > 0 ? (
          <BreakdownTable
            title={`Platforms in ${activeYear}`}
            subtitle="Yearly royalty and stream performance by DSP."
            rows={yAnalytics.byDsp}
            getRowKey={(r) => r.platform}
            searchPlaceholder="Search platform..."
            pageSizeDefault={10}
            columns={[
              {
                key: "platform",
                label: "Platform",
                sortType: "string",
                render: (r) => <b>{r.platform}</b>,
              },
              {
                key: "uniqueTracks",
                label: "Songs",
                sortType: "number",
                render: (r) => formatCount(r.uniqueTracks ?? 0),
              },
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
                  <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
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
        ) : (
          <section className="panel report-panel">
            <div className="tkd-panel-head">
              <div className="tkd-head-left">
                <div className="tkd-icon-badge blue">
                  <BarChart3 size={20} />
                </div>
                <div className="tkd-head-titles">
                  <h2>Platforms in {activeYear}</h2>
                  <p>Yearly royalty performance by streaming platform.</p>
                </div>
              </div>
            </div>
            <div className="empty">
              Platform data will appear when DSP (Platform) values are available for {activeYear}.
            </div>
          </section>
        )}
      </div>

      {/* Top-Performing Songs for Year */}
      <BreakdownTable
        title={`Top-Performing Songs in ${activeYear}`}
        subtitle="Ranked by total royalty earned during the year."
        rows={yAnalytics.byTrack}
        getRowKey={(r) => `${r.isrc}-${r.song}`}
        searchPlaceholder="Search song..."
        pageSizeDefault={10}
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
              <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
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
    </div>
  );
}
