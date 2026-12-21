import React, { useState } from "react";
import {
  AlertTriangle,
  Database,
  Disc3,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import {
  loginWithDevSession,
  loginWithPassword,
  submitAccessRequest,
} from "../utils/apiClient";
import { formatCount } from "../utils/decimal";

export default function LoginPortal({
  sessionInfo,
  connectionError,
  onRetrySession,
  onAuthenticated,
}) {
  const [tab, setTab] = useState("login");
  const [identifier, setIdentifier] = useState("admin@tkd.dev");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [reqSuccess, setReqSuccess] = useState("");

  // Request Access form fields
  const [reqName, setReqName] = useState("");
  const [reqEmail, setReqEmail] = useState("");
  const [reqMobile, setReqMobile] = useState("");
  const [reqUserIdNote, setReqUserIdNote] = useState("");
  const [reqReason, setReqReason] = useState("");

  const datasetMeta = sessionInfo?.datasetMeta;
  const devAccounts = sessionInfo?.devAccounts || [];
  const devQuickEnabled = Boolean(sessionInfo?.devSessionEnabled);
  const activeClassification = datasetMeta?.dataClassification || "demo";

  const visibleDevAccounts = devAccounts.filter((acc) => {
    if (acc.role === "ADMIN" || !acc.mappedUserIds?.length) return true;
    if (activeClassification === "synthetic") {
      return Boolean(acc.isSyntheticTestAccount);
    }
    return !acc.isSyntheticTestAccount;
  });

  const sortedDevAccounts = [...visibleDevAccounts].sort((a, b) => {
    const score = (acc) => {
      if (acc.role === "ADMIN") return 0;
      if (acc.mappedUserIds?.length) return 1;
      return 2;
    };
    return score(a) - score(b);
  });

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await loginWithPassword(identifier, password);
      await onAuthenticated(res.user);
    } catch (err) {
      setErrorMsg(err.message || "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDevQuickLogin = async (email) => {
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await loginWithDevSession(email);
      await onAuthenticated(res.user);
    } catch (err) {
      setErrorMsg(err.message || "Unable to start development session.");
    } finally {
      setBusy(false);
    }
  };

  const handleAccessSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    setReqSuccess("");
    try {
      const res = await submitAccessRequest({
        name: reqName,
        email: reqEmail,
        mobile: reqMobile,
        requestedUserIdNote: reqUserIdNote,
        reason: reqReason,
      });
      setReqSuccess(res.message);
      setReqName("");
      setReqEmail("");
      setReqMobile("");
      setReqUserIdNote("");
      setReqReason("");
    } catch (err) {
      setErrorMsg(err.message || "Failed to submit access request.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-header">
          <div className="brand-mark">
            <Disc3 size={22} />
          </div>
          <div>
            <div className="eyebrow">TKD ROYALTY ANALYTICS · MULTI-USER PORTAL</div>
            <h1>Sign in to Royalty Analytics</h1>
          </div>
        </div>

        <div className="demo-warning-strip" style={{ marginTop: 14, marginBottom: 14 }}>
          <AlertTriangle size={18} />
          <div>
            <b>
              {datasetMeta?.isSynthetic
                ? "SYNTHETIC TEST DATA ACTIVE — NON-PRODUCTION TESTING ENVIRONMENT"
                : datasetMeta?.isDemo
                ? "DEMO WORKING DATASET ACTIVE — NON-PRODUCTION ENVIRONMENT"
                : "PRODUCTION DATASET ACTIVE"}
            </b>
            <span>
              {" "}
              Active file: <b>{datasetMeta?.fileName || "TKD_Synthetic_Test_Metadata.csv"}</b> (
              {formatCount(datasetMeta?.summary?.validCount || 2520)} records).{" "}
              {datasetMeta?.isSynthetic
                ? "Synthetic User IDs (SYN-USR-101..105) and test accounts below are synthetic fixtures only and never represent real TKD customers."
                : datasetMeta?.isDemo
                ? "Demo User IDs and dev test accounts below are for role-based testing only and do not represent real TKD customer accounts."
                : "Authenticated production portal."}
            </span>
          </div>
        </div>

        <div className="auth-tabs">
          <button
            type="button"
            className={tab === "login" ? "active" : ""}
            onClick={() => {
              setTab("login");
              setErrorMsg("");
            }}
          >
            <KeyRound size={14} /> Account Sign In
          </button>
          <button
            type="button"
            className={tab === "request" ? "active" : ""}
            onClick={() => {
              setTab("request");
              setErrorMsg("");
            }}
          >
            <UserPlus size={14} /> Request Customer Access
          </button>
        </div>

        {connectionError && (
          <div className="alert-banner error" style={{ marginTop: 12, marginBottom: 12 }}>
            <AlertTriangle size={16} />
            <div style={{ flex: 1 }}>
              <b>Backend API Connection Issue</b>
              <span>{connectionError}</span>
            </div>
            {onRetrySession && (
              <button type="button" className="secondary-btn compact" onClick={onRetrySession}>
                Retry
              </button>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="alert-banner error" style={{ marginBottom: 14 }}>
            <AlertTriangle size={16} />
            <div>
              <b>Sign-In Notice</b>
              <span>{errorMsg}</span>
            </div>
          </div>
        )}

        {sessionInfo?.storageMode === "vercel-ephemeral" && (
          <div className="notice" style={{ marginBottom: 14 }}>
            <Database size={16} />
            <span>
              <b>Vercel Ephemeral Mode (`/tmp`):</b> All{" "}
              {formatCount(datasetMeta?.summary?.validCount || 2520)}{" "}
              {datasetMeta?.isDemo ? "demo" : datasetMeta?.isSynthetic ? "synthetic test" : "active"}{" "}
              rows & seeded accounts work across requests. Set <code>POSTGRES_URL</code> or{" "}
              <code>DATABASE_URL</code> in Vercel Environment Variables for permanent storage of new
              users/uploads.
            </span>
          </div>
        )}

        {tab === "login" ? (
          <>
            <form onSubmit={handlePasswordSubmit} className="auth-form">
              <label>
                <span>Email or Account ID</span>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin@tkd.dev or user1@tkd.dev"
                  required
                />
              </label>
              <label>
                <span>Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter account password"
                  required
                />
              </label>
              <button type="submit" className="primary-btn" disabled={busy}>
                <Lock size={15} /> {busy ? "Signing in..." : "Sign in"}
              </button>
            </form>

            {devQuickEnabled && devAccounts.length > 0 && (
              <div className="dev-quick-box">
                <div className="dev-quick-head">
                  <Database size={15} />
                  <div>
                    <b>
                      {activeClassification === "synthetic"
                        ? "Synthetic & Development Test Accounts (SYNTHETIC TEST DATA)"
                        : "Development Test Accounts (Non-Production Demo Access)"}
                    </b>
                    <span>
                      Starts a real server-side HTTP-only session to verify strict per-User-ID
                      isolation (Admin all records vs single Customer User). Disabled automatically in
                      Production mode.
                    </span>
                  </div>
                </div>
                <div className="dev-account-grid">
                  {sortedDevAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      className="dev-account-btn"
                      disabled={busy}
                      onClick={() => handleDevQuickLogin(acc.email)}
                    >
                      <div className="dev-acc-top">
                        <span className={`role-pill ${acc.role === "ADMIN" ? "admin" : "user"}`}>
                          {acc.role}
                        </span>
                        <span
                          className={`dev-tag ${acc.isSyntheticTestAccount ? "synthetic" : ""}`}
                        >
                          {acc.isSyntheticTestAccount ? "SYNTHETIC USER" : "DEV TEST"}
                        </span>
                      </div>
                      <b>{acc.displayName}</b>
                      <small>{acc.email}</small>
                      <small className="muted">
                        {acc.role === "ADMIN"
                          ? "Authorized: All active records"
                          : acc.mappedUserIds?.length
                          ? `User ID: ${acc.mappedUserIds.join(", ")}`
                          : "Unmapped: 0 records (Pending state)"}
                      </small>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={handleAccessSubmit} className="auth-form">
            {reqSuccess && (
              <div className="alert-banner success" style={{ marginBottom: 8 }}>
                <UserCheck size={16} />
                <div>
                  <b>Request Submitted</b>
                  <span>{reqSuccess}</span>
                </div>
              </div>
            )}
            <label>
              <span>Full Name</span>
              <input
                type="text"
                value={reqName}
                onChange={(e) => setReqName(e.target.value)}
                required
              />
            </label>
            <label>
              <span>Email Address</span>
              <input
                type="email"
                value={reqEmail}
                onChange={(e) => setReqEmail(e.target.value)}
                required
              />
            </label>
            <label>
              <span>Registered Mobile Number</span>
              <input
                type="text"
                value={reqMobile}
                onChange={(e) => setReqMobile(e.target.value)}
                placeholder="+91..."
              />
            </label>
            <label>
              <span>Label / Expected Metadata Reference</span>
              <input
                type="text"
                value={reqUserIdNote}
                onChange={(e) => setReqUserIdNote(e.target.value)}
                placeholder="Label or account identifier for admin review"
              />
            </label>
            <label>
              <span>Notes</span>
              <input
                type="text"
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="Reason for royalty portal access"
              />
            </label>
            <button type="submit" className="primary-btn" disabled={busy}>
              <UserPlus size={15} /> {busy ? "Submitting..." : "Submit access request"}
            </button>
          </form>
        )}

        <div className="notice" style={{ marginTop: 16 }}>
          <ShieldCheck size={17} />
          <span>
            <b>Backend Authorization Enforced:</b> Sessions use signed HTTP-only cookies and
            server-side per-User-ID filtering. Production customer authentication & KHRONIQ SMS OTP
            integration require connecting the live VPS auth provider.
          </span>
        </div>
      </div>
    </div>
  );
}
