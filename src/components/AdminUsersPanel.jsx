import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Link2,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  createAdminUser,
  fetchAdminUserAnalytics,
  fetchAdminUsers,
  resolveAccessRequest,
  updateAdminUser,
} from "../utils/apiClient";
import { formatCount, formatScaledDecimal } from "../utils/decimal";
import FilterActionButtons from "./FilterActionButtons";

export default function AdminUsersPanel({ datasetMeta, onMappingChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  // Create user form state
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newMobile, setNewMobile] = useState("");
  const [newPassword, setNewPassword] = useState("UserDemo#2026");
  const [newRole, setNewRole] = useState("USER");
  const [newMappedUserIds, setNewMappedUserIds] = useState([]);
  const [allowSharedNew, setAllowSharedNew] = useState(false);

  // Mapping editor modal state
  const [editingUser, setEditingUser] = useState(null);
  const [editMappedIds, setEditMappedIds] = useState([]);
  const [editAllowShared, setEditAllowShared] = useState(false);
  const [draftMapFilter, setDraftMapFilter] = useState("");
  const [appliedMapFilter, setAppliedMapFilter] = useState("");

  // Individual user analytics modal
  const [inspectedAnalytics, setInspectedAnalytics] = useState(null);

  const loadAdminData = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetchAdminUsers();
      setData(res);
    } catch (err) {
      setErrorMsg(err.message || "Failed to load admin management console.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const allUserIds = useMemo(
    () => data?.mappingSummary?.allUserIds || [],
    [data]
  );
  const unmappedUserIds = useMemo(
    () => data?.mappingSummary?.unmappedUserIds || [],
    [data]
  );
  const filteredUsers = useMemo(() => {
    const users = data?.users || [];
    const q = appliedSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.email, u.displayName, u.role, u.status, ...(u.mappedUserIds || [])]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [data, appliedSearch]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setNoticeMsg("");
    try {
      const res = await createAdminUser({
        email: newEmail,
        displayName: newName,
        mobile: newMobile,
        password: newPassword,
        role: newRole,
        mappedUserIds: newMappedUserIds,
        allowSharedMapping: allowSharedNew,
      });
      setNoticeMsg(`Created development account ${res.user.email} (${res.user.role}).`);
      setNewEmail("");
      setNewName("");
      setNewMobile("");
      setNewMappedUserIds([]);
      setAllowSharedNew(false);
      await loadAdminData();
      if (onMappingChanged) onMappingChanged();
    } catch (err) {
      setErrorMsg(err.message || "Failed to create account.");
    }
  };

  const handleRoleToggle = async (u) => {
    setErrorMsg("");
    setNoticeMsg("");
    try {
      const nextRole = u.role === "ADMIN" ? "USER" : "ADMIN";
      await updateAdminUser(u.id, { role: nextRole });
      setNoticeMsg(`Updated ${u.email} role to ${nextRole}.`);
      await loadAdminData();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleStatusToggle = async (u) => {
    setErrorMsg("");
    setNoticeMsg("");
    try {
      const nextStatus = u.status === "ACTIVE" ? "DEACTIVATED" : "ACTIVE";
      await updateAdminUser(u.id, { status: nextStatus });
      setNoticeMsg(`Account ${u.email} is now ${nextStatus}.`);
      await loadAdminData();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const openMappingModal = (u) => {
    setEditingUser(u);
    setEditMappedIds([...(u.mappedUserIds || [])]);
    setEditAllowShared(false);
    setDraftMapFilter("");
    setAppliedMapFilter("");
  };

  const handleSaveMappings = async () => {
    if (!editingUser) return;
    setErrorMsg("");
    setNoticeMsg("");
    try {
      await updateAdminUser(editingUser.id, {
        mappedUserIds: editMappedIds,
        allowSharedMapping: editAllowShared,
      });
      setNoticeMsg(
        `Updated metadata User ID mappings for ${editingUser.email} (${editMappedIds.length} assigned).`
      );
      setEditingUser(null);
      await loadAdminData();
      if (onMappingChanged) onMappingChanged();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleInspectUser = async (u) => {
    setErrorMsg("");
    try {
      const res = await fetchAdminUserAnalytics(u.id);
      setInspectedAnalytics(res);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleResolveRequest = async (reqItem, decision) => {
    setErrorMsg("");
    setNoticeMsg("");
    try {
      await resolveAccessRequest(reqItem.id, { decision });
      setNoticeMsg(
        decision === "APPROVE"
          ? `Approved request for ${reqItem.email} (created inactive/unmapped dev account awaiting User ID assignment).`
          : `Rejected access request for ${reqItem.email}.`
      );
      await loadAdminData();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  if (loading && !data) {
    return (
      <div className="panel report-panel">
        <div className="empty">Loading Admin User Management & Metadata Mapping...</div>
      </div>
    );
  }

  return (
    <div className="reports-page-stack">
      <div className="metrics-note">
        <ShieldCheck size={16} />
        <span>
          <b>Admin RBAC & User-to-Metadata Mapping:</b> User accounts shown here are{" "}
          {datasetMeta?.isDemo
            ? "development/test accounts scoped against demo metadata User IDs (not real production customer accounts)."
            : "scoped against active production metadata User IDs."}
        </span>
      </div>

      {errorMsg && (
        <div className="alert-banner error">
          <AlertTriangle size={16} />
          <div>
            <b>Action Blocked</b>
            <span>{errorMsg}</span>
          </div>
        </div>
      )}

      {noticeMsg && (
        <div className="alert-banner success">
          <CheckCircle2 size={16} />
          <div>
            <b>Updated</b>
            <span>{noticeMsg}</span>
          </div>
        </div>
      )}

      {/* User Directory & Mappings */}
      <div className="panel report-panel">
        <div className="tkd-panel-head">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge pink">
              <Users size={22} />
            </div>
            <div className="tkd-head-titles">
              <h2>Registered Accounts & User ID Mapping</h2>
              <p>
                Configure roles, account status, and metadata User ID assignments. Unmapped users
                see zero royalty rows; duplicate User ID assignments require explicit confirmation.
              </p>
            </div>
          </div>
          <form
            className="table-search-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (draftSearch.trim() === appliedSearch.trim()) return;
              setAppliedSearch(draftSearch.trim());
            }}
          >
            <div className="searchbox">
              <Search size={15} />
              <input
                aria-label="Search accounts or mapped User IDs"
                placeholder="Search accounts or mapped User IDs..."
                value={draftSearch}
                onChange={(e) => setDraftSearch(e.target.value)}
              />
            </div>
            <FilterActionButtons
              compact
              canApply={draftSearch.trim() !== appliedSearch.trim()}
              canClear={Boolean(draftSearch.trim() || appliedSearch.trim())}
              onClear={() => {
                setDraftSearch("");
                setAppliedSearch("");
              }}
            />
          </form>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th>Type</th>
                <th>Role</th>
                <th>Status</th>
                <th>Mapped Metadata User IDs</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => (
                <tr key={u.id}>
                  <td>
                    <b>{u.displayName}</b>
                    <div className="sub-text">{u.email}</div>
                  </td>
                  <td>
                    <span className="dev-tag">{u.accountType || "DEV_TEST"}</span>
                  </td>
                  <td>
                    <span className={`role-pill ${u.role === "ADMIN" ? "admin" : "user"}`}>
                      {u.role}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`status ${
                        u.status === "ACTIVE" ? "approved" : "rejected"
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td>
                    {u.role === "ADMIN" ? (
                      <span className="muted-dash">All authorized dataset records</span>
                    ) : u.mappedUserIds?.length ? (
                      <div className="chip-wrap">
                        {u.mappedUserIds.map((uid) => (
                          <span key={uid} className="type-pill neutral">
                            {uid}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="warn-pill">Unmapped (0 records visible)</span>
                    )}
                  </td>
                  <td>
                    <div className="row-actions-wrap">
                      {u.role !== "ADMIN" && (
                        <button
                          type="button"
                          className="row-inspect-btn"
                          onClick={() => openMappingModal(u)}
                        >
                          <Link2 size={12} /> Map User IDs
                        </button>
                      )}
                      <button
                        type="button"
                        className="row-inspect-btn"
                        onClick={() => handleInspectUser(u)}
                      >
                        <Eye size={12} /> Analytics
                      </button>
                      <button
                        type="button"
                        className="row-inspect-btn"
                        onClick={() => handleRoleToggle(u)}
                      >
                        Set {u.role === "ADMIN" ? "USER" : "ADMIN"}
                      </button>
                      <button
                        type="button"
                        className="row-inspect-btn"
                        onClick={() => handleStatusToggle(u)}
                      >
                        {u.status === "ACTIVE" ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create New Dev/Test Account + Unmapped User IDs Side-by-Side */}
      <div className="charts-grid">
        <div className="panel report-panel">
          <div className="tkd-panel-head">
            <div className="tkd-head-left">
              <div className="tkd-icon-badge blue">
                <UserPlus size={20} />
              </div>
              <div className="tkd-head-titles">
                <h2>Create Development / Test User</h2>
                <p>Adds a new salted-password user account and optionally maps demo User IDs.</p>
              </div>
            </div>
          </div>
          <form onSubmit={handleCreateUser} className="admin-create-form">
            <div className="form-grid-2">
              <label>
                <span>Display Name</span>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Dev Label Partner"
                  required
                />
              </label>
              <label>
                <span>Email</span>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="partner@tkd.dev"
                  required
                />
              </label>
              <label>
                <span>Mobile (Optional)</span>
                <input
                  type="text"
                  value={newMobile}
                  onChange={(e) => setNewMobile(e.target.value)}
                  placeholder="+91..."
                />
              </label>
              <label>
                <span>Initial Password (min 6 chars)</span>
                <input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                />
              </label>
              <label>
                <span>Role</span>
                <select value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                  <option value="USER">USER (Scoped to mapped User IDs)</option>
                  <option value="ADMIN">ADMIN (Full portal access)</option>
                </select>
              </label>
              {newRole === "USER" && (
                <label>
                  <span>Primary Metadata User ID (Optional)</span>
                  <select
                    value={newMappedUserIds[0] || ""}
                    onChange={(e) =>
                      setNewMappedUserIds(e.target.value ? [e.target.value] : [])
                    }
                  >
                    <option value="">Leave unmapped (Pending review)</option>
                    {allUserIds.map((item) => (
                      <option key={item.metadataUserId} value={item.metadataUserId}>
                        {item.metadataUserId} ({formatCount(item.recordCount)} rows
                        {item.isMapped ? ` · mapped to ${item.assignedAccounts[0].email}` : ""})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {newRole === "USER" && newMappedUserIds.length > 0 && (
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={allowSharedNew}
                  onChange={(e) => setAllowSharedNew(e.target.checked)}
                />
                <span>Allow sharing already-assigned metadata User ID (override conflict check)</span>
              </label>
            )}
            <button type="submit" className="primary-btn" style={{ marginTop: 8 }}>
              <UserPlus size={15} /> Create dev user account
            </button>
          </form>
        </div>

        <div className="panel report-panel">
          <div className="tkd-panel-head">
            <div className="tkd-head-left">
              <div className="tkd-icon-badge orange">
                <AlertTriangle size={20} />
              </div>
              <div className="tkd-head-titles">
                <h2>Unmapped Royalty User IDs ({unmappedUserIds.length})</h2>
                <p>
                  Metadata User IDs in the active dataset not yet mapped to any user account.
                  Hidden from normal USER accounts.
                </p>
              </div>
            </div>
          </div>
          <div className="table-scroll" style={{ maxHeight: 270 }}>
            <table>
              <thead>
                <tr>
                  <th>Metadata User ID</th>
                  <th>Records</th>
                  <th>Streams</th>
                  <th>Royalty</th>
                </tr>
              </thead>
              <tbody>
                {unmappedUserIds.slice(0, 40).map((item) => (
                  <tr key={item.metadataUserId}>
                    <td>
                      <b>{item.metadataUserId}</b>
                      <div className="sub-text">{item.metadataUsers || "N/A"}</div>
                    </td>
                    <td className="num-cell">{formatCount(item.recordCount)}</td>
                    <td className="num-cell">{formatCount(item.streams)}</td>
                    <td className="num-cell">
                      {formatScaledDecimal(BigInt(item.royaltyScaled), {
                        minDecimals: 2,
                        maxDecimals: 4,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Pending Access Requests & Audit Log */}
      <div className="charts-grid">
        <div className="panel report-panel">
          <h3 className="subheading">
            Customer Access Requests ({data?.accessRequests?.length || 0})
          </h3>
          {data?.accessRequests?.length ? (
            <div className="table-scroll" style={{ maxHeight: 240 }}>
              <table>
                <thead>
                  <tr>
                    <th>Requester</th>
                    <th>Requested Ref</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.accessRequests.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <b>{r.name}</b>
                        <div className="sub-text">{r.email}</div>
                      </td>
                      <td>{r.requestedUserIdNote || "—"}</td>
                      <td>
                        <span
                          className={`status ${
                            r.status === "APPROVED"
                              ? "approved"
                              : r.status === "REJECTED"
                              ? "rejected"
                              : "pending"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td>
                        {r.status === "PENDING_APPROVAL" ? (
                          <div className="row-actions-wrap">
                            <button
                              type="button"
                              className="row-inspect-btn"
                              onClick={() => handleResolveRequest(r, "APPROVE")}
                            >
                              <UserCheck size={12} /> Approve
                            </button>
                            <button
                              type="button"
                              className="row-inspect-btn"
                              onClick={() => handleResolveRequest(r, "REJECT")}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="muted-dash">Reviewed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">No pending access requests submitted.</div>
          )}
        </div>

        <div className="panel report-panel">
          <h3 className="subheading">Recent Security & Admin Audit Log</h3>
          <div className="table-scroll" style={{ maxHeight: 240 }}>
            <table>
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Target</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {(data?.auditLogs || []).slice(0, 25).map((log) => (
                  <tr key={log.id}>
                    <td>
                      <b>{log.action}</b>
                      {log.details && <div className="sub-text">{log.details}</div>}
                    </td>
                    <td>{log.actorEmail}</td>
                    <td>{log.target}</td>
                    <td>{new Date(log.when).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Mapping Editor Modal */}
      {editingUser && (
        <div className="modal-backdrop" onClick={() => setEditingUser(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="eyebrow">METADATA USER ID ASSIGNMENT</div>
                <h3>Map Records for {editingUser.displayName}</h3>
                <p>{editingUser.email} — Select which metadata User ID values this account can view.</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEditingUser(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form
              className="table-search-form"
              style={{ marginBottom: 10 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (draftMapFilter.trim() === appliedMapFilter.trim()) return;
                setAppliedMapFilter(draftMapFilter.trim());
              }}
            >
              <div className="searchbox">
                <Search size={14} />
                <input
                  aria-label="Filter metadata User IDs"
                  placeholder="Filter metadata User IDs..."
                  value={draftMapFilter}
                  onChange={(e) => setDraftMapFilter(e.target.value)}
                />
              </div>
              <FilterActionButtons
                compact
                canApply={draftMapFilter.trim() !== appliedMapFilter.trim()}
                canClear={Boolean(draftMapFilter.trim() || appliedMapFilter.trim())}
                onClear={() => {
                  setDraftMapFilter("");
                  setAppliedMapFilter("");
                }}
              />
            </form>
            <div className="mapping-checklist">
              {allUserIds
                .filter((u) =>
                  u.metadataUserId.toLowerCase().includes(appliedMapFilter.trim().toLowerCase())
                )
                .map((item) => {
                  const checked = editMappedIds.includes(item.metadataUserId);
                  const assignedOther = item.assignedAccounts.filter(
                    (a) => a.id !== editingUser.id
                  );
                  return (
                    <label key={item.metadataUserId} className="mapping-check-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setEditMappedIds((prev) => [...prev, item.metadataUserId]);
                          } else {
                            setEditMappedIds((prev) =>
                              prev.filter((x) => x !== item.metadataUserId)
                            );
                          }
                        }}
                      />
                      <div>
                        <b>{item.metadataUserId}</b>
                        <small>
                          {formatCount(item.recordCount)} rows · {formatCount(item.streams)} streams
                          {assignedOther.length > 0
                            ? ` · Assigned to: ${assignedOther.map((a) => a.email).join(", ")}`
                            : " · Currently unassigned"}
                        </small>
                      </div>
                    </label>
                  );
                })}
            </div>
            <label className="checkbox-inline" style={{ marginTop: 10 }}>
              <input
                type="checkbox"
                checked={editAllowShared}
                onChange={(e) => setEditAllowShared(e.target.checked)}
              />
              <span>Confirm shared assignment if a selected User ID is already mapped elsewhere</span>
            </label>
            <div className="preview-actions" style={{ marginTop: 14, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setEditingUser(null)}
              >
                Cancel
              </button>
              <button type="button" className="primary-btn" onClick={handleSaveMappings}>
                Save mapping ({editMappedIds.length} User IDs)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* User Analytics Inspector Modal */}
      {inspectedAnalytics && (
        <div className="modal-backdrop" onClick={() => setInspectedAnalytics(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="eyebrow">INDIVIDUAL USER ROYALTY ANALYTICS</div>
                <h3>{inspectedAnalytics.user.displayName}</h3>
                <p>
                  {inspectedAnalytics.user.email} · Role: {inspectedAnalytics.user.role} · Mapped:{" "}
                  {inspectedAnalytics.user.mappedUserIds?.join(", ") || "All (Admin)"}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setInspectedAnalytics(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="preview-stats">
              <div className="preview-stat">
                <span>Authorized Records</span>
                <strong>{formatCount(inspectedAnalytics.recordCount)}</strong>
              </div>
              <div className="preview-stat valid">
                <span>Total Streams</span>
                <strong>{formatCount(inspectedAnalytics.analytics.totalStreams)}</strong>
              </div>
              <div className="preview-stat">
                <span>Total Royalty</span>
                <strong>
                  {formatScaledDecimal(inspectedAnalytics.analytics.totalRoyaltyScaled, {
                    minDecimals: 2,
                    maxDecimals: 6,
                  })}
                </strong>
              </div>
              <div className="preview-stat">
                <span>Countries / Tracks</span>
                <strong>
                  {inspectedAnalytics.analytics.byCountry.length} /{" "}
                  {inspectedAnalytics.analytics.byTrack.length}
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
