import { apiRequest } from "../core/api.js";
import { requireAuth } from "../core/auth.js";
import {
  escapeHtml,
  formatDateTime,
  renderAppShell,
  renderEmptyState,
  renderSettingsSection,
  renderSkeletonCards,
  renderStatusBadge,
  showToast
} from "../core/components.js";

let authCtx = null;
let currentSection = "overview";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: "fa-gauge-high" },
  { id: "users", label: "Account Management", icon: "fa-users-gear" },
  { id: "assignments", label: "Care Assignments", icon: "fa-link" },
  { id: "audit", label: "Audit Logs", icon: "fa-shield-halved" },
  { id: "platform", label: "Platform Settings", icon: "fa-sliders" },
  { id: "settings", label: "My Settings", icon: "fa-gear" }
];

document.addEventListener("DOMContentLoaded", async () => {
  authCtx = await requireAuth(["ADMIN"]);
  if (!authCtx) return;

  renderAppShell({
    user: authCtx.user,
    roleLabel: "Platform Admin",
    navItems: NAV_ITEMS,
    activeSection: currentSection,
    onNavigate: (sec) => {
      currentSection = sec;
      loadSection(sec);
    }
  });

  await loadSection("overview");
});

async function loadSection(sec) {
  const main = document.getElementById("mainContentArea");
  main.innerHTML = renderSkeletonCards(3);
  try {
    if (sec === "overview") await renderOverview(main);
    else if (sec === "users") await renderUsers(main);
    else if (sec === "assignments") await renderCareAssignments(main);
    else if (sec === "audit") await renderAuditLogs(main);
    else if (sec === "platform") await renderPlatformSettings(main);
    else if (sec === "settings") {
      renderSettingsSection(main, {
        user: authCtx.user,
        profile: authCtx.profile,
        onUpdated: (d) => (authCtx.user = d.user)
      });
    }
  } catch (err) {
    main.innerHTML = renderEmptyState("Error loading admin panel", err.message, "fa-circle-exclamation");
    showToast(err.message, "error");
  }
}

async function renderOverview(container) {
  const res = await apiRequest("/admin/overview");
  const { metrics, appointmentStats, recentAuditLogs = [] } = res.data;

  container.innerHTML = `
    <div class="card" style="background:var(--brand-mint-soft); margin-bottom:24px; padding:14px 20px;">
      <strong style="color:var(--brand-teal); font-size:13px;"><i class="fa-solid fa-lock"></i> Least-Privilege Governance Active:</strong>
      <span style="font-size:13px; color:var(--text-dark);"> Administrator accounts manage verification, relationships, and audit logs without unrestricted access to private clinical records.</span>
    </div>

    <div class="grid-stats">
      <div class="stat-card"><div><div class="stat-label">Total Patients</div><div class="stat-value">${metrics.totalPatients}</div></div><div class="stat-icon"><i class="fa-solid fa-hospital-user"></i></div></div>
      <div class="stat-card"><div><div class="stat-label">Verified Doctors</div><div class="stat-value">${metrics.totalDoctors}</div></div><div class="stat-icon"><i class="fa-solid fa-user-doctor"></i></div></div>
      <div class="stat-card"><div><div class="stat-label">Care Coordinator Nurses</div><div class="stat-value">${metrics.totalNurses}</div></div><div class="stat-icon"><i class="fa-solid fa-user-nurse"></i></div></div>
      <div class="stat-card"><div><div class="stat-label">Active Family Accounts</div><div class="stat-value">${metrics.activeFamilyAccounts}</div></div><div class="stat-icon"><i class="fa-solid fa-people-roof"></i></div></div>
      <div class="stat-card"><div><div class="stat-label">Pending Approvals</div><div class="stat-value" style="color:${metrics.pendingApprovalsCount > 0 ? "var(--brand-coral-dark)" : "var(--brand-teal)"};">${metrics.pendingApprovalsCount}</div></div><div class="stat-icon coral"><i class="fa-solid fa-user-clock"></i></div></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h2 class="card-title" style="margin-bottom:12px;">Appointment Platform Statistics</h2>
        <div class="table-wrap">
          <table class="data-table">
            <tbody>
              <tr><td>Total Appointments</td><td><strong>${appointmentStats.total}</strong></td></tr>
              <tr><td>Pending</td><td><strong>${appointmentStats.Pending || 0}</strong></td></tr>
              <tr><td>Approved</td><td><strong>${appointmentStats.Approved || 0}</strong></td></tr>
              <tr><td>Completed</td><td><strong>${appointmentStats.Completed || 0}</strong></td></tr>
              <tr><td>Rejected / Cancelled</td><td><strong>${(appointmentStats.Rejected || 0) + (appointmentStats.Cancelled || 0)}</strong></td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title" style="margin-bottom:12px;">Recent System Activity</h2>
        ${
          recentAuditLogs.length
            ? `<div style="display:flex; flex-direction:column; gap:8px;">
                ${recentAuditLogs
                  .slice(0, 8)
                  .map(
                    (l) => `
                  <div style="padding:10px; border:1px solid var(--border-color); border-radius:8px; font-size:12px; display:flex; justify-content:space-between;">
                    <div><strong>${escapeHtml(l.action)}</strong> • ${escapeHtml(l.actorEmail || l.actorRole)}</div>
                    <span style="color:var(--text-muted);">${formatDateTime(l.createdAt)}</span>
                  </div>`
                  )
                  .join("")}
              </div>`
            : renderEmptyState("No audit logs yet")
        }
      </div>
    </div>
  `;
}

async function renderUsers(container) {
  const res = await apiRequest("/admin/users?limit=50");
  const users = res.data || [];

  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">User Accounts & Profile Verification</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${users
              .map(
                (u) => `
              <tr>
                <td><strong>${escapeHtml(u.name)}</strong></td>
                <td>${escapeHtml(u.email)}</td>
                <td><span class="badge badge-neutral">${escapeHtml(u.role)}</span></td>
                <td>${renderStatusBadge(u.status)}</td>
                <td>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    ${u.status !== "ACTIVE" ? `<button class="btn btn-sm btn-primary adm-set-status" data-id="${u._id}" data-st="ACTIVE">Approve / Activate</button>` : ""}
                    ${u.status === "ACTIVE" && u.role !== "ADMIN" ? `<button class="btn btn-sm btn-danger-outline adm-set-status" data-id="${u._id}" data-st="SUSPENDED">Suspend</button>` : ""}
                  </div>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelectorAll(".adm-set-status").forEach((b) => {
    b.onclick = async () => {
      await apiRequest(`/admin/users/${b.dataset.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: b.dataset.st })
      });
      showToast(`User status updated to ${b.dataset.st}`);
      renderUsers(container);
    };
  });
}

async function renderCareAssignments(container) {
  const res = await apiRequest("/admin/care-assignments");
  const { patients = [], doctors = [], nurses = [] } = res.data;

  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:6px;">Doctor-Patient & Nurse-Patient Assignments</h2>
      <p class="card-subtitle" style="margin-bottom:16px;">Assign care coordinators and primary physicians to patients</p>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Patient</th><th>Priority</th><th>Primary Doctor</th><th>Assigned Nurse</th><th>Save</th></tr></thead>
          <tbody>
            ${patients
              .map(
                (p) => `
              <tr data-pid="${p._id}">
                <td><strong>${escapeHtml(p.name)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(p.username || "")}</small></td>
                <td>
                  <select class="form-control as-prio" style="min-width:120px;">
                    ${["LOW", "ROUTINE", "MODERATE", "HIGH", "CRITICAL"]
                      .map((pr) => `<option value="${pr}" ${p.carePriority === pr ? "selected" : ""}>${pr}</option>`)
                      .join("")}
                  </select>
                </td>
                <td>
                  <select class="form-control as-doc">
                    <option value="">— Unassigned —</option>
                    ${doctors.map((d) => `<option value="${d._id}" ${p.primaryDoctorId?._id === d._id ? "selected" : ""}>${escapeHtml(d.name)} (${escapeHtml(d.specialty)})</option>`).join("")}
                  </select>
                </td>
                <td>
                  <select class="form-control as-nurse">
                    <option value="">— Unassigned —</option>
                    ${nurses.map((n) => `<option value="${n._id}" ${p.assignedNurseId?._id === n._id ? "selected" : ""}>${escapeHtml(n.name)}</option>`).join("")}
                  </select>
                </td>
                <td><button class="btn btn-sm btn-primary as-save-btn">Update</button></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelectorAll(".as-save-btn").forEach((b) => {
    b.onclick = async () => {
      const row = b.closest("tr");
      await apiRequest(`/admin/care-assignments/${row.dataset.pid}`, {
        method: "PATCH",
        body: JSON.stringify({
          carePriority: row.querySelector(".as-prio").value,
          primaryDoctorId: row.querySelector(".as-doc").value || undefined,
          assignedNurseId: row.querySelector(".as-nurse").value || undefined
        })
      });
      showToast("Care assignment updated");
    };
  });
}

async function renderAuditLogs(container) {
  const res = await apiRequest("/admin/audit-logs?limit=50");
  const logs = res.data || [];
  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">System Security & Access Audit Logs</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Timestamp</th><th>Actor</th><th>Role</th><th>Action</th><th>Resource</th><th>Status</th></tr></thead>
          <tbody>
            ${logs
              .map(
                (l) => `
              <tr>
                <td>${formatDateTime(l.createdAt)}</td>
                <td>${escapeHtml(l.actorEmail || "System")}</td>
                <td>${escapeHtml(l.actorRole)}</td>
                <td><strong>${escapeHtml(l.action)}</strong></td>
                <td>${escapeHtml(l.resourceType)}</td>
                <td>${renderStatusBadge(l.status)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

async function renderPlatformSettings(container) {
  const res = await apiRequest("/admin/settings");
  const settings = res.data || [];
  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">Platform Configuration</h2>
      ${settings
        .map(
          (s) => `
        <div style="padding:14px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:12px; display:flex; justify-content:space-between; align-items:center; gap:12px;">
          <div>
            <strong>${escapeHtml(s.key)}</strong>
            <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(s.description)}</div>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <input class="form-control ps-val" data-key="${escapeHtml(s.key)}" value="${escapeHtml(String(s.value))}" style="width:140px;">
            <button class="btn btn-sm btn-primary ps-save" data-key="${escapeHtml(s.key)}">Save</button>
          </div>
        </div>`
        )
        .join("")}
    </div>
  `;

  container.querySelectorAll(".ps-save").forEach((b) => {
    b.onclick = async () => {
      const inp = container.querySelector(`.ps-val[data-key="${b.dataset.key}"]`);
      let val = inp.value.trim();
      if (val === "true") val = true;
      else if (val === "false") val = false;
      else if (!Number.isNaN(Number(val)) && val !== "") val = Number(val);

      await apiRequest("/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ key: b.dataset.key, value: val })
      });
      showToast(`Saved ${b.dataset.key}`);
    };
  });
}
