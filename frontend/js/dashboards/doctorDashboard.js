import { apiRequest, openAuthenticatedFile } from "../core/api.js";
import { requireAuth } from "../core/auth.js";
import { connectSocket, onSocketEvent } from "../core/socketClient.js";
import {
  escapeHtml,
  formatDate,
  formatDateTime,
  openModal,
  openPrintablePrescription,
  renderAppShell,
  renderEmptyState,
  renderMessagingWorkspace,
  renderNotificationsSection,
  renderSettingsSection,
  renderSkeletonCards,
  renderStatusBadge,
  renderTimeline,
  showToast
} from "../core/components.js";

let authCtx = null;
let overviewData = null;
let currentSection = "overview";
let selectedPatientId = null;

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: "fa-stethoscope" },
  { id: "appointments", label: "Appointments", icon: "fa-calendar-check" },
  { id: "patients", label: "My Patients", icon: "fa-users" },
  { id: "records", label: "Patient Records", icon: "fa-folder-open" },
  { id: "prescriptions", label: "Prescriptions", icon: "fa-file-prescription" },
  { id: "careteam", label: "Care Team", icon: "fa-user-nurse" },
  { id: "messages", label: "Messages", icon: "fa-comments" },
  { id: "reports", label: "Reports", icon: "fa-chart-column" },
  { id: "notifications", label: "Notifications", icon: "fa-bell" },
  { id: "settings", label: "Settings", icon: "fa-gear" }
];

document.addEventListener("DOMContentLoaded", async () => {
  authCtx = await requireAuth(["DOCTOR"]);
  if (!authCtx) return;

  connectSocket();
  renderAppShell({
    user: authCtx.user,
    roleLabel: "Doctor Portal",
    navItems: NAV_ITEMS,
    activeSection: currentSection,
    onNavigate: (sec) => {
      currentSection = sec;
      loadSection(sec);
    },
    onSearch: (q) => {
      if (currentSection === "patients") filterDisplayedPatients(q);
    },
    searchPlaceholder: "Search assigned patients..."
  });

  onSocketEvent("care_timeline_updated", () => {
    if (currentSection === "overview") loadSection("overview");
  });

  await loadSection("overview");
});

function switchNav(sectionId) {
  const btn = document.querySelector(`#sidebarNav .nav-item[data-section="${sectionId}"]`);
  if (btn) btn.click();
}

async function fetchOverview() {
  const res = await apiRequest("/doctors/me/overview");
  overviewData = res.data;
  if (!selectedPatientId && overviewData.patients?.length) {
    selectedPatientId = overviewData.patients[0]._id;
  }
  return overviewData;
}

async function loadSection(section) {
  const main = document.getElementById("mainContentArea");
  main.innerHTML = renderSkeletonCards(3);
  try {
    if (section === "overview") await renderOverview(main);
    else if (section === "appointments") await renderAppointments(main);
    else if (section === "patients") await renderPatients(main);
    else if (section === "records") await renderPatientRecords(main);
    else if (section === "prescriptions") await renderPrescriptions(main);
    else if (section === "careteam") await renderCareTeam(main);
    else if (section === "messages") await renderMessages(main);
    else if (section === "reports") await renderReports(main);
    else if (section === "notifications") await renderNotificationsSection(main);
    else if (section === "settings") {
      renderSettingsSection(main, {
        user: authCtx.user,
        profile: authCtx.profile,
        onUpdated: (d) => {
          authCtx.user = d.user;
          authCtx.profile = d.profile;
        }
      });
    }
  } catch (err) {
    main.innerHTML = renderEmptyState("Error loading workspace", err.message, "fa-circle-exclamation");
    showToast(err.message, "error");
  }
}

async function renderOverview(container) {
  const data = await fetchOverview();
  const { stats, todayAppointments = [], pendingRequests = [], upcomingFollowUps = [], patientsRequiringAttention = [], recentUpdates = [] } = data;

  container.innerHTML = `
    <div class="grid-stats">
      <div class="stat-card">
        <div>
          <div class="stat-label">Today's Appointments</div>
          <div class="stat-value">${stats.todayAppointmentsCount}</div>
          <div class="stat-meta">Approved consultations today</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-calendar-day"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Pending Requests</div>
          <div class="stat-value" style="color:var(--brand-coral-dark);">${stats.pendingRequestsCount}</div>
          <div class="stat-meta">Awaiting your approval</div>
        </div>
        <div class="stat-icon coral"><i class="fa-solid fa-hourglass-half"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Assigned Patients</div>
          <div class="stat-value">${stats.totalAssignedPatients}</div>
          <div class="stat-meta">${stats.upcomingFollowUpsCount} upcoming follow-up(s)</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-users"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Attention Required</div>
          <div class="stat-value" style="color:${stats.attentionRequiredCount > 0 ? "var(--brand-coral-dark)" : "var(--brand-teal)"};">${stats.attentionRequiredCount}</div>
          <div class="stat-meta">Missed doses or high priority</div>
        </div>
        <div class="stat-icon ${stats.attentionRequiredCount > 0 ? "coral" : ""}"><i class="fa-solid fa-triangle-exclamation"></i></div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:24px;">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Pending Appointment Requests</h2>
          <button class="btn btn-sm btn-outline" id="ovManageAppts">Manage All</button>
        </div>
        ${
          pendingRequests.length
            ? pendingRequests
                .map(
                  (a) => `
              <div style="padding:14px; border:1px solid var(--border-color); border-left:4px solid var(--brand-coral); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                <div>
                  <strong>${escapeHtml(a.patientName)}</strong> • <span style="font-size:13px; color:var(--text-muted);">${escapeHtml(a.date)} at ${escapeHtml(a.time)}</span>
                  <div style="font-size:13px; color:var(--text-muted);">${escapeHtml(a.reason)} (${escapeHtml(a.type)})</div>
                </div>
                <div style="display:flex; gap:8px;">
                  <button class="btn btn-sm btn-primary doc-approve-btn" data-id="${a._id}">Approve</button>
                  <button class="btn btn-sm btn-danger-outline doc-reject-btn" data-id="${a._id}">Reject</button>
                </div>
              </div>`
                )
                .join("")
            : renderEmptyState("No pending appointment requests")
        }
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Today's Schedule & Follow-Ups</h2>
          <button class="btn btn-sm btn-secondary" id="ovNewRx">+ New Prescription</button>
        </div>
        ${
          todayAppointments.concat(upcomingFollowUps).slice(0, 5).length
            ? todayAppointments
                .concat(upcomingFollowUps)
                .slice(0, 5)
                .map(
                  (a) => `
                <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
                  <div>
                    <strong style="cursor:pointer; color:var(--brand-teal);" class="open-patient-link" data-pid="${a.patientId?._id || a.patientId}">${escapeHtml(a.patientName)}</strong>
                    <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(a.date)} • ${escapeHtml(a.time)} • ${escapeHtml(a.reason)}</div>
                  </div>
                  ${renderStatusBadge(a.status)}
                </div>`
                )
                .join("")
            : renderEmptyState("No consultations scheduled")
        }
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h2 class="card-title" style="margin-bottom:14px;">Patients Requiring Attention</h2>
        ${
          patientsRequiringAttention.length
            ? patientsRequiringAttention
                .map(
                  (p) => `
              <div style="padding:14px; border:1px solid var(--border-color); border-left:4px solid var(--brand-coral); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <strong>${escapeHtml(p.name)}</strong> ${renderStatusBadge(p.carePriority)}
                  <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">
                    Adherence: ${p.adherence?.adherencePercent !== null ? `${p.adherence.adherencePercent}%` : "N/A"} • Missed doses (14d): ${p.adherence?.missedCount || 0}
                  </div>
                </div>
                <button class="btn btn-sm btn-secondary open-patient-link" data-pid="${p._id}">Open Chart</button>
              </div>`
                )
                .join("")
            : renderEmptyState("All assigned patients are stable")
        }
      </div>

      <div class="card">
        <h2 class="card-title" style="margin-bottom:14px;">Recent Care Team & Patient Updates</h2>
        ${renderTimeline(recentUpdates.slice(0, 6))}
      </div>
    </div>
  `;

  document.getElementById("ovManageAppts").onclick = () => switchNav("appointments");
  document.getElementById("ovNewRx").onclick = () => switchNav("prescriptions");

  container.querySelectorAll(".doc-approve-btn").forEach((b) => {
    b.onclick = async () => {
      await apiRequest(`/appointments/${b.dataset.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Approved" })
      });
      showToast("Appointment approved");
      renderOverview(container);
    };
  });

  container.querySelectorAll(".doc-reject-btn").forEach((b) => {
    b.onclick = () => openRejectAppointmentModal(b.dataset.id, () => renderOverview(container));
  });

  container.querySelectorAll(".open-patient-link").forEach((el) => {
    el.onclick = () => {
      selectedPatientId = el.dataset.pid;
      switchNav("records");
    };
  });
}

function openRejectAppointmentModal(apptId, onDone) {
  openModal(
    "Reject Appointment",
    `
      <form id="rejectApptForm">
        <div class="form-group">
          <label class="form-label">Reason for Rejection (Required)</label>
          <textarea class="form-control" id="rejReason" rows="3" required placeholder="e.g. Clinic unavailable at this hour; please reschedule to morning slot"></textarea>
        </div>
        <button type="submit" class="btn btn-coral" style="width:100%;">Confirm Rejection & Notify Patient</button>
      </form>
    `
  );
  document.getElementById("rejectApptForm").onsubmit = async (e) => {
    e.preventDefault();
    await apiRequest(`/appointments/${apptId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "Rejected", rejectionReason: document.getElementById("rejReason").value.trim() })
    });
    document.getElementById("mbGlobalModal").classList.remove("open");
    showToast("Appointment rejected and patient notified", "warning");
    onDone();
  };
}

async function renderAppointments(container) {
  const res = await apiRequest("/appointments");
  const appointments = res.data || [];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">All Clinical Appointments</h2>
          <p class="card-subtitle">Approve, reject with reason, reschedule, or complete consultations with notes</p>
        </div>
      </div>
      ${
        appointments.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Patient</th><th>Date & Time</th><th>Mode</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  ${appointments
                    .map(
                      (a) => `
                    <tr>
                      <td><strong style="cursor:pointer; color:var(--brand-teal);" class="open-pat-cell" data-pid="${a.patientId?._id || a.patientId}">${escapeHtml(a.patientName)}</strong></td>
                      <td>${escapeHtml(a.date)}<br><small>${escapeHtml(a.time)}</small></td>
                      <td>${escapeHtml(a.type)}</td>
                      <td>${escapeHtml(a.reason)}${a.consultationNotes ? `<br><small style="color:var(--brand-teal);">Notes: ${escapeHtml(a.consultationNotes)}</small>` : ""}</td>
                      <td>${renderStatusBadge(a.status)}</td>
                      <td>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                          ${a.status === "Pending" ? `<button class="btn btn-sm btn-primary ap-approve" data-id="${a._id}">Approve</button><button class="btn btn-sm btn-danger-outline ap-reject" data-id="${a._id}">Reject</button>` : ""}
                          ${["Pending", "Approved", "Rescheduled"].includes(a.status) ? `<button class="btn btn-sm btn-outline ap-resched" data-id="${a._id}" data-date="${a.date}" data-time="${a.time}">Reschedule</button>` : ""}
                          ${["Approved", "Rescheduled"].includes(a.status) ? `<button class="btn btn-sm btn-secondary ap-complete" data-id="${a._id}">Complete</button>` : ""}
                        </div>
                      </td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : renderEmptyState("No appointments found")
      }
    </div>
  `;

  container.querySelectorAll(".open-pat-cell").forEach((el) => {
    el.onclick = () => {
      selectedPatientId = el.dataset.pid;
      switchNav("records");
    };
  });

  container.querySelectorAll(".ap-approve").forEach((b) => {
    b.onclick = async () => {
      await apiRequest(`/appointments/${b.dataset.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Approved" })
      });
      showToast("Appointment approved");
      renderAppointments(container);
    };
  });

  container.querySelectorAll(".ap-reject").forEach((b) => {
    b.onclick = () => openRejectAppointmentModal(b.dataset.id, () => renderAppointments(container));
  });

  container.querySelectorAll(".ap-resched").forEach((b) => {
    b.onclick = () => {
      openModal(
        "Reschedule Appointment",
        `
          <form id="reschedForm">
            <div class="form-grid">
              <div class="form-group"><label class="form-label">New Date</label><input type="date" class="form-control" id="rsDate" value="${escapeHtml(b.dataset.date)}" required></div>
              <div class="form-group"><label class="form-label">New Time</label><input type="text" class="form-control" id="rsTime" value="${escapeHtml(b.dataset.time)}" required></div>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Confirm Reschedule</button>
          </form>
        `
      );
      document.getElementById("reschedForm").onsubmit = async (e) => {
        e.preventDefault();
        await apiRequest(`/appointments/${b.dataset.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({
            status: "Rescheduled",
            newDate: document.getElementById("rsDate").value,
            newTime: document.getElementById("rsTime").value.trim()
          })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Appointment rescheduled");
        renderAppointments(container);
      };
    };
  });

  container.querySelectorAll(".ap-complete").forEach((b) => {
    b.onclick = () => {
      openModal(
        "Complete Consultation",
        `
          <form id="completeForm">
            <div class="form-group">
              <label class="form-label">Consultation Summary & Clinical Notes</label>
              <textarea class="form-control" id="compNotes" rows="4" required placeholder="Assessment, vitals review, follow-up plan"></textarea>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Mark Consultation Completed</button>
          </form>
        `
      );
      document.getElementById("completeForm").onsubmit = async (e) => {
        e.preventDefault();
        await apiRequest(`/appointments/${b.dataset.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({
            status: "Completed",
            consultationNotes: document.getElementById("compNotes").value.trim()
          })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Consultation marked completed");
        renderAppointments(container);
      };
    };
  });
}

let cachedPatients = [];
async function renderPatients(container) {
  const res = await apiRequest("/doctors/me/patients");
  cachedPatients = res.data || [];
  renderPatientsGrid(container, cachedPatients);
}

function filterDisplayedPatients(query) {
  const container = document.getElementById("mainContentArea");
  const q = String(query || "").toLowerCase();
  const filtered = cachedPatients.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      (p.medicalHistory || []).some((m) => m.toLowerCase().includes(q))
  );
  renderPatientsGrid(container, filtered);
}

function renderPatientsGrid(container, patients) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">My Authorized Patients (${patients.length})</h2>
          <p class="card-subtitle">Click any patient to inspect full clinical history, adherence, and nurse observations</p>
        </div>
      </div>
      ${
        patients.length
          ? `<div class="grid-3">
              ${patients
                .map(
                  (p) => `
                <div style="border:1px solid var(--border-color); border-radius:12px; padding:18px; display:flex; flex-direction:column; gap:10px;">
                  <div style="display:flex; justify-content:space-between; align-items:start;">
                    <div>
                      <strong style="font-size:16px;">${escapeHtml(p.name)}</strong>
                      <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(p.age)} yrs • ${escapeHtml(p.gender)} • ${escapeHtml(p.bloodGroup)}</div>
                    </div>
                    ${renderStatusBadge(p.carePriority)}
                  </div>
                  <div style="font-size:13px; color:var(--text-dark);">
                    <strong>Conditions:</strong> ${escapeHtml((p.medicalHistory || []).join(", ") || "None recorded")}<br>
                    <strong>Allergies:</strong> ${escapeHtml((p.allergies || []).join(", ") || "None")}
                  </div>
                  <div style="font-size:12px; color:var(--text-muted); background:var(--bg-offwhite); padding:8px 10px; border-radius:6px;">
                    BP: <strong>${escapeHtml(p.vitals?.bloodPressure || "—")}</strong> • Sugar: <strong>${escapeHtml(p.vitals?.bloodSugar || "—")}</strong><br>
                    Adherence: <strong>${p.adherence?.adherencePercent !== null ? `${p.adherence.adherencePercent}%` : "N/A"}</strong> • Nurse: ${escapeHtml(p.assignedNurseId?.name || "Unassigned")}
                  </div>
                  <div style="display:flex; gap:8px; margin-top:auto;">
                    <button class="btn btn-primary btn-sm view-chart-btn" data-pid="${p._id}" style="flex:1;">Open Full Record</button>
                    <button class="btn btn-secondary btn-sm rx-for-pat-btn" data-pid="${p._id}">Prescribe</button>
                  </div>
                </div>`
                )
                .join("")}
            </div>`
          : renderEmptyState("No authorized patients found")
      }
    </div>
  `;

  container.querySelectorAll(".view-chart-btn").forEach((b) => {
    b.onclick = () => {
      selectedPatientId = b.dataset.pid;
      switchNav("records");
    };
  });
  container.querySelectorAll(".rx-for-pat-btn").forEach((b) => {
    b.onclick = () => {
      selectedPatientId = b.dataset.pid;
      switchNav("prescriptions");
    };
  });
}

async function renderPatientRecords(container) {
  const patRes = await apiRequest("/doctors/me/patients");
  const patients = patRes.data || [];
  if (!patients.length) {
    container.innerHTML = renderEmptyState("No assigned patients");
    return;
  }
  if (!selectedPatientId || !patients.some((p) => p._id === selectedPatientId)) {
    selectedPatientId = patients[0]._id;
  }

  const detailRes = await apiRequest(`/patients/${selectedPatientId}`);
  const {
    patient,
    prescriptions = [],
    appointments = [],
    todayMedications = [],
    adherence,
    checkIns = [],
    medicalRecords = [],
    timeline = []
  } = detailRes.data;

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <label class="form-label">Select Patient Chart</label>
          <select class="form-control" id="chartPatientSelector" style="min-width:260px;">
            ${patients.map((p) => `<option value="${p._id}" ${p._id === selectedPatientId ? "selected" : ""}>${escapeHtml(p.name)} (${escapeHtml(p.age)}y, ${escapeHtml(p.bloodGroup)})</option>`).join("")}
          </select>
        </div>
        <div style="display:flex; gap:10px;">
          <button class="btn btn-secondary" id="btnAddClinicalNote"><i class="fa-solid fa-notes-medical"></i> Add Clinical Note</button>
          <button class="btn btn-primary" id="btnWriteRxFromChart"><i class="fa-solid fa-file-prescription"></i> Issue Prescription</button>
        </div>
      </div>

      <div class="grid-stats" style="margin-top:20px; margin-bottom:0;">
        <div class="stat-card"><div><div class="stat-label">Conditions</div><div style="font-size:14px; font-weight:700; margin-top:6px;">${escapeHtml((patient.medicalHistory || []).join(", ") || "None")}</div></div></div>
        <div class="stat-card"><div><div class="stat-label">Allergies</div><div style="font-size:14px; font-weight:700; color:var(--brand-coral-dark); margin-top:6px;">${escapeHtml((patient.allergies || []).join(", ") || "None reported")}</div></div></div>
        <div class="stat-card"><div><div class="stat-label">Latest Vitals</div><div style="font-size:14px; font-weight:700; margin-top:6px;">BP ${escapeHtml(patient.vitals?.bloodPressure || "—")} • Sugar ${escapeHtml(patient.vitals?.bloodSugar || "—")}</div></div></div>
        <div class="stat-card"><div><div class="stat-label">14d Adherence</div><div class="stat-value" style="font-size:22px;">${adherence?.adherencePercent !== null ? `${adherence.adherencePercent}%` : "N/A"}</div></div></div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:24px;">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Nurse Observations & Check-ins</h3>
        ${
          checkIns.length
            ? checkIns
                .map(
                  (c) => `
              <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px;">
                <div style="display:flex; justify-content:space-between;">
                  <strong>${escapeHtml(c.nurseId?.name || "Nurse")}</strong>
                  ${renderStatusBadge(c.patientStatus)}
                </div>
                <div style="font-size:12px; color:var(--text-muted);">${formatDateTime(c.checkInDate)} • Adherence: ${escapeHtml(c.medicationAdherenceStatus)}</div>
                <p style="font-size:13px; margin-top:6px;">${escapeHtml(c.nurseObservations)}</p>
                ${c.symptomsReported ? `<div style="font-size:12px; color:var(--brand-coral-dark); margin-top:4px;">Symptoms: ${escapeHtml(c.symptomsReported)}</div>` : ""}
              </div>`
                )
                .join("")
            : renderEmptyState("No nurse check-ins recorded")
        }
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Uploaded Lab & Consultation Reports</h3>
        ${
          medicalRecords.length
            ? medicalRecords
                .map(
                  (r) => `
              <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <strong>${escapeHtml(r.title)}</strong>
                  <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(r.category.replace(/_/g, " "))} • ${formatDate(r.recordDate)}</div>
                </div>
                ${r.storedFilename ? `<button class="btn btn-sm btn-outline doc-dl-rec" data-rid="${r._id}" data-fn="${escapeHtml(r.originalFilename)}">View</button>` : `<span class="badge badge-neutral">Note</span>`}
              </div>`
                )
                .join("")
            : renderEmptyState("No uploaded reports")
        }
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Previous Prescriptions (${prescriptions.length})</h3>
        ${
          prescriptions.length
            ? prescriptions
                .map(
                  (rx) => `
              <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <strong>${escapeHtml(rx.diagnosis)}</strong>
                  <div style="font-size:12px; color:var(--text-muted);">${formatDate(rx.prescriptionDate)} • ${(rx.medications || []).map((m) => m.name).join(", ")}</div>
                </div>
                <button class="btn btn-sm btn-secondary doc-print-rx" data-rxid="${rx._id}">Print</button>
              </div>`
                )
                .join("")
            : renderEmptyState("No prescriptions")
        }
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Shared Care Timeline & Symptoms</h3>
        ${renderTimeline(timeline.slice(0, 10))}
      </div>
    </div>
  `;

  document.getElementById("chartPatientSelector").onchange = (e) => {
    selectedPatientId = e.target.value;
    renderPatientRecords(container);
  };

  document.getElementById("btnWriteRxFromChart").onclick = () => switchNav("prescriptions");

  document.getElementById("btnAddClinicalNote").onclick = () => {
    openModal(
      `Add Clinical Note for ${patient.name}`,
      `
        <form id="clinNoteForm">
          <div class="form-group">
            <label class="form-label">Clinical Note</label>
            <textarea class="form-control" id="clinNoteText" rows="4" required placeholder="Clinical observation, plan adjustment, or instruction for nurse..."></textarea>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Save Clinical Note</button>
        </form>
      `
    );
    document.getElementById("clinNoteForm").onsubmit = async (e) => {
      e.preventDefault();
      await apiRequest(`/doctors/patients/${patient._id}/clinical-notes`, {
        method: "POST",
        body: JSON.stringify({ note: document.getElementById("clinNoteText").value.trim() })
      });
      document.getElementById("mbGlobalModal").classList.remove("open");
      showToast("Clinical note recorded");
      renderPatientRecords(container);
    };
  };

  container.querySelectorAll(".doc-dl-rec").forEach((b) => {
    b.onclick = () =>
      openAuthenticatedFile(`/medical-records/${b.dataset.rid}/file`, b.dataset.fn).catch((err) =>
        showToast(err.message, "error")
      );
  });

  container.querySelectorAll(".doc-print-rx").forEach((b) => {
    b.onclick = () => {
      const rx = prescriptions.find((r) => r._id === b.dataset.rxid);
      if (rx) openPrintablePrescription(rx);
    };
  });
}

async function renderPrescriptions(container) {
  const patRes = await apiRequest("/doctors/me/patients");
  const patients = patRes.data || [];
  if (!selectedPatientId && patients.length) selectedPatientId = patients[0]._id;

  const rxRes = selectedPatientId ? await apiRequest(`/prescriptions/patient/${selectedPatientId}`) : { data: [] };
  const prescriptions = rxRes.data || [];
  const todayStr = new Date().toISOString().slice(0, 10);

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Digital Prescription Builder</h2>
          <p class="card-subtitle">Finalized prescriptions sync automatically to patient schedule and nurse care tasks</p>
        </div>
      </div>
      <form id="rxBuilderForm">
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Patient</label>
            <select class="form-control" id="rxPatientId" required>
              ${patients.map((p) => `<option value="${p._id}" ${p._id === selectedPatientId ? "selected" : ""}>${escapeHtml(p.name)} (${escapeHtml(p.age)}y • Allergies: ${escapeHtml((p.allergies || []).join(", ") || "None")})</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Diagnosis</label>
            <input class="form-control" id="rxDiagnosis" placeholder="e.g. Type 2 Diabetes & Hypertension" required>
          </div>
          <div class="form-group">
            <label class="form-label">Prescription Date</label>
            <input type="date" class="form-control" id="rxDate" value="${todayStr}" required>
          </div>
          <div class="form-group">
            <label class="form-label">Follow-Up Date</label>
            <input type="date" class="form-control" id="rxFollowUp">
          </div>
        </div>

        <div style="margin:14px 0;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <strong style="font-size:14px;">Medications</strong>
            <button type="button" class="btn btn-sm btn-secondary" id="btnAddMedRow">+ Add Medicine</button>
          </div>
          <div id="rxMedRows" style="display:flex; flex-direction:column; gap:10px;"></div>
        </div>

        <div class="form-group">
          <label class="form-label">Doctor's Notes & Lifestyle Guidance</label>
          <textarea class="form-control" id="rxNotes" rows="2" placeholder="Dietary guidance, monitoring instructions, warning signs"></textarea>
        </div>

        <button type="submit" class="btn btn-primary btn-lg">Finalize & Issue Prescription</button>
      </form>
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:12px;">Issued Prescriptions for Selected Patient</h3>
      ${
        prescriptions.length
          ? prescriptions
              .map(
                (rx) => `
            <div style="padding:14px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
              <div>
                <strong>${escapeHtml(rx.diagnosis)}</strong>
                <div style="font-size:12px; color:var(--text-muted);">${formatDate(rx.prescriptionDate)} • ${(rx.medications || []).map((m) => `${m.name} (${m.dosage})`).join(", ")}</div>
              </div>
              <button type="button" class="btn btn-sm btn-outline rx-print-btn" data-rxid="${rx._id}"><i class="fa-solid fa-print"></i> Printable Rx</button>
            </div>`
              )
              .join("")
          : renderEmptyState("No prescriptions for this patient yet")
      }
    </div>
  `;

  function appendMedRow() {
    const row = document.createElement("div");
    row.className = "rx-med-row";
    row.style = "display:grid; grid-template-columns:1.5fr 1fr 1.2fr 1fr 1.5fr auto; gap:8px; align-items:center;";
    row.innerHTML = `
      <input class="form-control m-name" placeholder="Medicine Name" required>
      <input class="form-control m-dose" placeholder="Dosage (500mg)" required>
      <select class="form-control m-freq">
        <option value="Once daily (1-0-0)">Once daily (Morning)</option>
        <option value="Twice daily (1-0-1)">Twice daily (1-0-1)</option>
        <option value="Thrice daily (1-1-1)">Thrice daily (1-1-1)</option>
        <option value="Once daily (0-0-1)">Bedtime (0-0-1)</option>
      </select>
      <input type="number" class="form-control m-days" value="30" min="1" max="365" placeholder="Days">
      <input class="form-control m-inst" placeholder="Instructions (After food)">
      <button type="button" class="btn btn-sm btn-danger-outline remove-med-row" title="Remove">×</button>
    `;
    row.querySelector(".remove-med-row").onclick = () => {
      if (document.querySelectorAll(".rx-med-row").length > 1) row.remove();
    };
    document.getElementById("rxMedRows").appendChild(row);
  }

  appendMedRow();
  document.getElementById("btnAddMedRow").onclick = appendMedRow;
  document.getElementById("rxPatientId").onchange = (e) => {
    selectedPatientId = e.target.value;
    renderPrescriptions(container);
  };

  document.getElementById("rxBuilderForm").onsubmit = async (e) => {
    e.preventDefault();
    const medications = [...document.querySelectorAll(".rx-med-row")].map((r) => ({
      name: r.querySelector(".m-name").value.trim(),
      dosage: r.querySelector(".m-dose").value.trim(),
      frequency: r.querySelector(".m-freq").value,
      durationDays: Number(r.querySelector(".m-days").value) || 30,
      instructions: r.querySelector(".m-inst").value.trim() || "Take after food"
    }));

    try {
      const res = await apiRequest("/prescriptions", {
        method: "POST",
        body: JSON.stringify({
          patientId: document.getElementById("rxPatientId").value,
          diagnosis: document.getElementById("rxDiagnosis").value.trim(),
          prescriptionDate: document.getElementById("rxDate").value,
          followUpDate: document.getElementById("rxFollowUp").value || undefined,
          medications,
          notes: document.getElementById("rxNotes").value.trim()
        })
      });
      showToast("Digital prescription issued and synced to patient & nurse");
      openPrintablePrescription(res.data.prescription);
      renderPrescriptions(container);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  container.querySelectorAll(".rx-print-btn").forEach((b) => {
    b.onclick = () => {
      const rx = prescriptions.find((r) => r._id === b.dataset.rxid);
      if (rx) openPrintablePrescription(rx);
    };
  });
}

async function renderCareTeam(container) {
  const res = await apiRequest("/doctors/me/patients");
  const patients = res.data || [];

  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:6px;">Assigned Care Coordination Team</h2>
      <p class="card-subtitle" style="margin-bottom:16px;">Nurses assigned to your patients for daily follow-ups & family coordination</p>
      ${
        patients.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Patient</th><th>Priority</th><th>Assigned Nurse</th><th>Nurse Phone</th><th>Action</th></tr></thead>
                <tbody>
                  ${patients
                    .map(
                      (p) => `
                    <tr>
                      <td><strong>${escapeHtml(p.name)}</strong></td>
                      <td>${renderStatusBadge(p.carePriority)}</td>
                      <td>${escapeHtml(p.assignedNurseId?.name || "Unassigned")}</td>
                      <td>${escapeHtml(p.assignedNurseId?.phone || "—")}</td>
                      <td>
                        ${p.assignedNurseId ? `<button class="btn btn-sm btn-secondary msg-nurse-btn" data-pid="${p._id}">Message Nurse</button>` : "—"}
                      </td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : renderEmptyState("No patients assigned")
      }
    </div>
  `;

  container.querySelectorAll(".msg-nurse-btn").forEach((b) => {
    b.onclick = async () => {
      await apiRequest("/messages/conversations", {
        method: "POST",
        body: JSON.stringify({ patientId: b.dataset.pid, channelType: "NURSE_DOCTOR" })
      });
      switchNav("messages");
    };
  });
}

async function renderMessages(container) {
  const patRes = await apiRequest("/doctors/me/patients");
  const firstPid = selectedPatientId || patRes.data?.[0]?._id;
  const opts = firstPid
    ? [
        { label: "Message Selected Patient", payload: { patientId: firstPid, channelType: "PATIENT_DOCTOR" } },
        { label: "Message Patient's Nurse", payload: { patientId: firstPid, channelType: "NURSE_DOCTOR" } }
      ]
    : [];
  await renderMessagingWorkspace(container, authCtx.user, opts);
}

async function renderReports(container) {
  const res = await apiRequest("/analytics/role");
  const { appointmentBreakdown = [], prescriptionCount = 0, patientAdherenceReports = [] } = res.data;

  container.innerHTML = `
    <div class="grid-2" style="margin-bottom:24px;">
      <div class="card">
        <h2 class="card-title">Appointment Statistics</h2>
        <div style="height:240px; margin-top:12px;"><canvas id="docApptChart"></canvas></div>
      </div>
      <div class="card">
        <h2 class="card-title">Patient Medication Adherence Reports</h2>
        <p class="card-subtitle" style="margin-bottom:12px;">Total Digital Prescriptions Issued: <strong>${prescriptionCount}</strong></p>
        ${
          patientAdherenceReports.length
            ? `<div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Patient</th><th>Priority</th><th>14d Adherence</th><th>Taken / Missed</th></tr></thead>
                  <tbody>
                    ${patientAdherenceReports
                      .map(
                        (r) => `
                      <tr>
                        <td><strong>${escapeHtml(r.patientName)}</strong></td>
                        <td>${renderStatusBadge(r.carePriority)}</td>
                        <td><strong>${r.adherence?.adherencePercent !== null ? `${r.adherence.adherencePercent}%` : "N/A"}</strong></td>
                        <td>${r.adherence?.takenCount || 0} / ${r.adherence?.missedCount || 0}</td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : renderEmptyState("No patient adherence data yet")
        }
      </div>
    </div>
  `;

  if (window.Chart) {
    new window.Chart(document.getElementById("docApptChart").getContext("2d"), {
      type: "bar",
      data: {
        labels: appointmentBreakdown.map((a) => a._id),
        datasets: [
          {
            label: "Appointments",
            data: appointmentBreakdown.map((a) => a.count),
            backgroundColor: "#147D78"
          }
        ]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }
}
