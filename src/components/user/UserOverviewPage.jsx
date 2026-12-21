import React from "react";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  Disc3,
  Info,
  Music2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getCountryDisplayName } from "../../schema/metadataSchema";
import { formatCount, formatScaledDecimal } from "../../utils/decimal";
import { formatCommaSeparatedNames } from "../../utils/analytics";
import { parseReportingPeriod } from "../../utils/period";
import { SimpleChartTooltip, SimpleStatCard } from "./UserShared";

export default function UserOverviewPage({
  analytics,
  recentRows,
  loading,
  onNavigate,
}) {
  const trendData = (analytics.byRoyaltyMonth || []).map((m) => ({
    name: m.shortLabel || m.month,
    fullName: m.label || m.month,
    royalty: m.royaltyNum,
    royaltyScaled: m.royaltyScaled,
    streams: m.streams,
    count: m.count,
  }));

  const currentPeriodLabel =
    analytics.currentReportingPeriod || "Not included in current dataset";

  return (
    <div className="user-page-stack">
      {/* Compact Current Reporting Period Pill */}
      <div className="user-period-strip">
        <div className="user-period-left">
          <CalendarDays size={17} />
          <div>
            <span>Current reporting period</span>
            <b>{currentPeriodLabel}</b>
          </div>
        </div>
        {analytics.hasReportingPeriod ? (
          <button
            type="button"
            className="secondary-btn compact"
            onClick={() => onNavigate("Monthly Reports")}
          >
            Open Monthly Reports <ArrowRight size={14} />
          </button>
        ) : (
          <span className="muted-pill">Reporting dates not populated in active dataset</span>
        )}
      </div>

      {/* 4 Essential Non-Technical KPI Cards */}
      <div className="user-stats-grid-4">
        <SimpleStatCard
          title="Total Royalty"
          value={formatScaledDecimal(analytics.totalRoyaltyScaled, {
            minDecimals: 2,
            maxDecimals: 4,
          })}
          icon={Wallet}
          variant="pink"
          subtitle="Total earned across your music"
        />
        <SimpleStatCard
          title="Total Streams"
          value={formatCount(analytics.totalStreams)}
          icon={Activity}
          variant="orange"
          subtitle="Combined stream count"
        />
        <SimpleStatCard
          title="Total Songs"
          value={formatCount(analytics.byTrack.length)}
          icon={Music2}
          variant="blue"
          subtitle="Unique tracks in your catalogue"
        />
        <SimpleStatCard
          title="Total Albums"
          value={formatCount(analytics.namedAlbumsCount ?? analytics.byAlbum.length)}
          icon={Disc3}
          variant="dark"
          subtitle="Releases with royalty activity"
        />
      </div>

      {/* Single Clean Royalty Trend Chart */}
      <section className="panel chart-panel">
        <div className="tkd-panel-head">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge blue">
              <TrendingUp size={21} />
            </div>
            <div className="tkd-head-titles">
              <h2>Royalty Trend Over Time</h2>
              <p>
                {trendData.length > 0
                  ? "Your monthly royalty earnings across reporting periods."
                  : "Shows monthly royalty progress once reporting dates are included."}
              </p>
            </div>
          </div>
          {trendData.length > 0 && (
            <span className="chart-label">{trendData.length} PERIODS</span>
          )}
        </div>

        {trendData.length > 0 ? (
          <div className="bar-wrap">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={trendData} margin={{ top: 10, right: 14, left: 4, bottom: 8 }}>
                <CartesianGrid stroke="#eceff3" vertical={false} />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#344767", fontSize: 11.5 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#7b809a", fontSize: 10.5 }}
                />
                <Tooltip content={<SimpleChartTooltip />} />
                <Bar
                  isAnimationActive={false}
                  dataKey="royalty"
                  name="Royalty"
                  fill="#e91e63"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={46}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="data-unavailable-box">
            <Info size={18} />
            <b>Royalty trend chart not available yet</b>
            <span>
              Your active dataset has no reporting-month dates (`Royalty Month` is blank), so a
              month-by-month trend cannot be plotted. You can still view your earnings by{" "}
              <b>Songs &amp; Albums</b> or <b>Countries</b>.
            </span>
          </div>
        )}
      </section>

      {/* Recently Updated Royalty Records */}
      <section className="panel table-panel">
        <div className="panel-title table-heading">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge dark">
              <Music2 size={20} />
            </div>
            <div className="tkd-head-titles">
              <h2>Recently Updated Royalty Records</h2>
              <p>Latest entries from your authorized royalty statement.</p>
            </div>
          </div>
          <button
            type="button"
            className="view-all-btn"
            onClick={() => onNavigate("My Royalties")}
          >
            View all in My Royalties <ArrowRight size={14} />
          </button>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Song Name</th>
                <th>Artist</th>
                <th>Country</th>
                <th>Streams</th>
                <th>Royalty Amount</th>
                <th>Royalty Period</th>
              </tr>
            </thead>
            <tbody>
              {recentRows.map((r) => {
                const region = getCountryDisplayName(r.country);
                const period = parseReportingPeriod(r.royaltyMonth);
                return (
                  <tr key={r.id}>
                    <td>
                      <b>{r.song}</b>
                    </td>
                    <td>{formatCommaSeparatedNames(r.artists)}</td>
                    <td>
                      {region && region !== r.country
                        ? `${region} (${r.country})`
                        : r.country}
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
          {loading ? (
            <div className="empty">Loading your royalty records...</div>
          ) : (
            recentRows.length === 0 && (
              <div className="empty">No royalty records found for your account yet.</div>
            )
          )}
        </div>
      </section>
    </div>
  );
}
