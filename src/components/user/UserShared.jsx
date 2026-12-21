import React from "react";
import { ArrowDownRight, ArrowUpRight, CalendarClock, Info, Minus } from "lucide-react";
import { formatCount, formatScaledDecimal } from "../../utils/decimal";

export function SimpleStatCard({
  title,
  value,
  icon: Icon,
  subtitle,
  variant = "blue",
  badge,
}) {
  return (
    <div className="stat-card">
      <div className="stat-card-top">
        <div className={`tkd-icon-badge sm ${variant}`}>
          <Icon size={20} />
        </div>
        <div className="stat-meta">
          <span>{title}</span>
          <strong>{value}</strong>
        </div>
      </div>
      <div className="stat-card-divider" />
      <div className="user-stat-foot">
        {badge}
        {subtitle && <small>{subtitle}</small>}
      </div>
    </div>
  );
}

export function SimpleChartTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload || {};
  const heading = item.fullName || item.label || item.name || label;
  return (
    <div className="chart-tooltip">
      <b>{heading}</b>
      {item.royaltyScaled !== undefined && (
        <div>
          Royalty:{" "}
          <b>
            {formatScaledDecimal(item.royaltyScaled, {
              minDecimals: 2,
              maxDecimals: 6,
            })}
          </b>
          {typeof item.sharePct === "number" ? ` (${item.sharePct.toFixed(1)}%)` : ""}
        </div>
      )}
      {item.streams !== undefined && (
        <div>
          Streams: <b>{formatCount(item.streams)}</b>
        </div>
      )}
      {item.count !== undefined && (
        <div>
          Records: <b>{formatCount(item.count)}</b>
        </div>
      )}
    </div>
  );
}

export function ComparisonBadge({
  diffScaled,
  pct,
  streamsDiff,
  streamsPct,
  previousLabel,
  mode = "royalty",
}) {
  if (!previousLabel) {
    return (
      <span className="delta-pill neutral">
        <Minus size={12} /> No earlier period to compare
      </span>
    );
  }

  if (mode === "streams") {
    const up = streamsDiff > 0;
    const down = streamsDiff < 0;
    const pctText =
      streamsPct === null || streamsPct === undefined
        ? ""
        : ` (${streamsPct > 0 ? "+" : ""}${streamsPct.toFixed(1)}%)`;
    return (
      <span className={`delta-pill ${up ? "up" : down ? "down" : "neutral"}`}>
        {up ? <ArrowUpRight size={13} /> : down ? <ArrowDownRight size={13} /> : <Minus size={12} />}
        {streamsDiff > 0 ? `+${formatCount(streamsDiff)}` : formatCount(streamsDiff)} streams
        {pctText} vs {previousLabel}
      </span>
    );
  }

  const scaled = typeof diffScaled === "bigint" ? diffScaled : BigInt(diffScaled || 0);
  const up = scaled > 0n;
  const down = scaled < 0n;
  const pctText =
    pct === null || pct === undefined ? "" : ` (${pct > 0 ? "+" : ""}${pct.toFixed(1)}%)`;

  return (
    <span className={`delta-pill ${up ? "up" : down ? "down" : "neutral"}`}>
      {up ? <ArrowUpRight size={13} /> : down ? <ArrowDownRight size={13} /> : <Minus size={12} />}
      {up ? "+" : ""}
      {formatScaledDecimal(scaled, { minDecimals: 2, maxDecimals: 4 })}
      {pctText} vs {previousLabel}
    </span>
  );
}

export function MissingPeriodState({
  title,
  description,
  explanation = "Monthly and yearly reports only calculate from verified reporting-period dates in your statement (`Royalty Month`). Because the current dataset does not include reporting dates, no fake months or years are shown.",
  icon: Icon = CalendarClock,
  onGoToOverview,
  onGoToRoyalties,
}) {
  return (
    <div className="panel report-panel missing-period-card">
      <div className="missing-period-icon">
        <Icon size={26} />
      </div>
      <h2>{title}</h2>
      <p>{description}</p>
      <div className="missing-period-note">
        <Info size={16} />
        <span>{explanation}</span>
      </div>
      <div className="missing-period-actions">
        {onGoToRoyalties && (
          <button type="button" className="primary-btn" onClick={onGoToRoyalties}>
            View My Royalties
          </button>
        )}
        {onGoToOverview && (
          <button type="button" className="secondary-btn" onClick={onGoToOverview}>
            Back to Dashboard
          </button>
        )}
      </div>
    </div>
  );
}
