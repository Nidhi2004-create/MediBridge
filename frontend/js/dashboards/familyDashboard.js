import { apiRequest } from "../core/api.js";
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
let selectedLink = null;
let selectedPatientDetail = null;
let currentSection = "overview";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: "fa-house-heart" },
  { id: "linked", label: "My Linked Patients", icon: "fa-users" },
  { id: "medications", label: "Medication Tracking", icon: "fa-pills" },
  { id: "appointments", label: "Appointments", icon: "fa-calendar-check" },
  { id: "careteam", label: "Care Team", icon: "fa-user-nurse" },
  { id: "contactnurse", label: "Contact Nurse", icon: "fa-phone-volume" },
  { id: "updates", label: "Health Updates", icon: "fa-clock-rotate-left" },
  { id: "notifications", label: "Notifications", icon: "fa-bell" },
  { id: "settings", label: "Settings", icon: "fa-gear" }
];

document.addEventListener("DOMContentLoaded", async () => {
  authCtx = await requireAuth(["FAMILY_MEMBER"]);
  if (!authCtx) return;

  connectSocket();
  renderAppShell({
    user: authCtx.user,
    roleLabel: "Family Caregiver",
    navItems: NAV_ITEMS,
    activeSection: currentSection,
    onNavigate: (sec) => {
      currentSection = sec;
      loadSection(sec);
    }
  });

  onSocketEvent("care_timeline_updated", () => {
    if (currentSection === "overview" || currentSection === "updates") loadSection(currentSection);
  });

  await loadSection("overview");
});

function switchNav(sec) {
  const btn = document.querySelector(`#sidebarNav .nav-item[data-section="${sec}"]`);
  if (btn) btn.click();
}

async function ensureData() {
  const ovRes = await apiRequest("/family/overview");
  overviewData = ovRes.data;
  const links = overviewData.linkedPatients || [];
  if (links.length === 0) {
    selectedLink = null;
    selectedPatientDetail = null;
    return;
  }
  if (!selectedLink || !links.some((l) => l.patientId._id === selectedLink.patientId._id)) {
    selectedLink = links[0];
  } else {
    selectedLink = links.find((l) => l.patientId._id === selectedLink.patientId._id);
  }
  const patRes = await apiRequest(`/patients/${selectedLink.patientId._id}`);
  selectedPatientDetail = patRes.data;
}

async function loadSection(sec) {
  const main = document.getElementById("mainContentArea");
  main.innerHTML = renderSkeletonCards(3);
  try {
    await ensureData();
    if (sec === "overview") await renderOverview(main);
    else if (sec === "linked") await renderLinkedPatients(main);
    else if (sec === "medications") await renderMedicationTracking(main);
    else if (sec === "appointments") await renderAppointments(main);
    else if (sec === "careteam") await renderCareTeam(main);
    else if (sec === "contactnurse") await renderContactNurse(main);
    else if (sec === "updates") await renderHealthUpdates(main);
    else if (sec === "notifications") await renderNotificationsSection(main);
    else if (sec === "settings") {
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
    main.innerHTML = renderEmptyState("Unable to load caregiver portal", err.message, "fa-circle-exclamation");
    showToast(err.message, "error");
  }
}

function renderPatientSwitcherBar() {
  const links = overviewData?.linkedPatients || [];
  if (!links.length) return "";
  return `
    <div class="card" style="margin-bottom:24px; padding:16px 20px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
      <div>
        <span class="badge badge-teal">Active Patient Consent • ${escapeHtml(selectedLink.relationship)}</span>
        <div style="font-size:13px; color:var(--text-muted); margin-top:4px;">
          Shared Scopes: ${Object.entries(selectedLink.permissions || {})
            .filter(([, v]) => v)
            .map(([k]) => k.replace(/([A-Z])/g, " $1"))
            .join(" • ") || "Basic profile"}
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:10px;">
        <label class="form-label" style="margin:0;">Linked Patient:</label>
        <select class="form-control" id="familyPatientSwitcher" style="width:240px;">
          ${links.map((l) => `<option value="${l.patientId._id}" ${l.patientId._id === selectedLink.patientId._id ? "selected" : ""}>${escapeHtml(l.patientId.name)} (${escapeHtml(l.relationship)})</option>`).join("")}
        </select>
      </div>
    </div>
  `;
}

function bindSwitcher(onChange) {
  const sw = document.getElementById("familyPatientSwitcher");
  if (sw) {
    sw.onchange = async () => {
      selectedLink = overviewData.linkedPatients.find((l) => l.patientId._id === sw.value);
      await onChange();
    };
  }
}

async function renderOverview(container) {
  if (!selectedLink) {
    container.innerHTML = renderEmptyState(
      "No active patient links yet",
      "Ask your family member to grant caregiver consent from their Patient Portal > My Care Team."
    );
    return;
  }

  const { patient, permissions, todayMedications = [], adherence, appointments = [], checkIns = [] } = selectedPatientDetail;
  const { pendingRequestsCount = 0, contactLogs = [] } = overviewData;

  container.innerHTML = `
    ${renderPatientSwitcherBar()}

    <div class="grid-stats">
      <div class="stat-card">
        <div>
          <div class="stat-label">Linked Patient</div>
          <div class="stat-value" style="font-size:20px;">${escapeHtml(patient.name)}</div>
          <div class="stat-meta">${escapeHtml(patient.age)} yrs • Blood ${escapeHtml(patient.bloodGroup)}</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-user"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Assigned Doctor & Nurse</div>
          <div class="stat-value" style="font-size:16px;">${escapeHtml(patient.primaryDoctorId?.name || "Unassigned")}</div>
          <div class="stat-meta">Nurse: ${escapeHtml(patient.assignedNurseId?.name || "Unassigned")}</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-user-nurse"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Medication Adherence (14d)</div>
          <div class="stat-value">${permissions.medications ? (adherence?.adherencePercent !== null ? `${adherence.adherencePercent}%` : "N/A") : "Restricted"}</div>
          <div class="stat-meta">${permissions.medications ? `${adherence?.takenCount || 0} taken • ${adherence?.missedCount || 0} missed` : "Not shared by patient"}</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-pills"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Pending Nurse Outreach</div>
          <div class="stat-value" style="color:${pendingRequestsCount > 0 ? "var(--brand-coral-dark)" : "var(--brand-teal)"};">${pendingRequestsCount}</div>
          <div class="stat-meta">Requests awaiting your response</div>
        </div>
        <div class="stat-icon ${pendingRequestsCount > 0 ? "coral" : ""}"><i class="fa-solid fa-bell"></i></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Today's Medicine Schedule</h2>
            <p class="card-subtitle">You can report when you personally assisted a dose (logged as "Family reported")</p>
          </div>
          <button class="btn btn-sm btn-secondary" id="famViewMedsBtn">Track All</button>
        </div>
        ${
          !permissions.medications
            ? renderEmptyState("Medication tracking not shared", "Patient consent for Medications is currently disabled.")
            : todayMedications.length
            ? todayMedications
                .map(
                  (m) => `
                <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                  <div>
                    <strong>${escapeHtml(m.name)}</strong> (${escapeHtml(m.dosage)})
                    <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(m.scheduledTime)} • ${escapeHtml(m.timing)} ${m.lastLog ? `• <em>${escapeHtml(m.lastLog.attributionLabel)}</em>` : ""}</div>
                  </div>
                  <div style="display:flex; gap:8px; align-items:center;">
                    ${renderStatusBadge(m.status)}
                    ${m.status !== "Taken" ? `<button class="btn btn-sm btn-primary fam-assist-btn" data-mid="${m.medicationId}" data-date="${m.scheduledDate}" data-time="${m.scheduledTime}">Report Assisted</button>` : ""}
                  </div>
                </div>`
                )
                .join("")
            : renderEmptyState("No medications scheduled today")
        }
      </div>

      <div style="display:flex; flex-direction:column; gap:24px;">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Nurse Outreach & Assistance Requests</h2>
            <button class="btn btn-sm btn-primary" id="famAskNurseBtn">Contact Nurse</button>
          </div>
          ${
            contactLogs.length
              ? contactLogs
                  .slice(0, 3)
                  .map(
                    (cl) => `
                  <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px;">
                    <div style="display:flex; justify-content:space-between;">
                      <strong>${escapeHtml(cl.subject)}</strong>
                      ${renderStatusBadge(cl.responseStatus)}
                    </div>
                    <p style="font-size:13px; color:var(--text-muted); margin-top:4px;">${escapeHtml(cl.message)}</p>
                    ${cl.responseStatus === "AWAITING_RESPONSE" ? `<button class="btn btn-sm btn-secondary fam-resp-btn" data-id="${cl._id}" style="margin-top:8px;">Respond to Nurse</button>` : ""}
                  </div>`
                  )
                  .join("")
              : renderEmptyState("No pending nurse requests")
          }
        </div>

        <div class="card">
          <h2 class="card-title" style="margin-bottom:12px;">Recent Authorized Health Updates</h2>
          ${
            !permissions.careUpdates
              ? renderEmptyState("Care updates not shared")
              : checkIns.length
              ? checkIns
                  .slice(0, 3)
                  .map(
                    (c) => `
                  <div style="padding:10px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:8px;">
                    <div style="display:flex; justify-content:space-between;">
                      <strong style="font-size:13px;">Check-in by ${escapeHtml(c.nurseId?.name || "Nurse")}</strong>
                      ${renderStatusBadge(c.patientStatus)}
                    </div>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">${escapeHtml(c.nurseObservations)}</div>
                  </div>`
                  )
                  .join("")
              : renderEmptyState("No recent nurse check-in updates")
          }
        </div>
      </div>
    </div>
  `;

  bindSwitcher(() => loadSection("overview"));
  document.getElementById("famViewMedsBtn").onclick = () => switchNav("medications");
  document.getElementById("famAskNurseBtn").onclick = () => switchNav("contactnurse");

  bindFamilyMedAssist(container, () => renderOverview(container));
  bindNurseLogResponses(container, () => loadSection("overview"));
}

function bindFamilyMedAssist(container, onDone) {
  container.querySelectorAll(".fam-assist-btn").forEach((b) => {
    b.onclick = () => {
      openModal(
        "Report Assisted Dose",
        `
          <p style="font-size:13px; color:var(--text-muted); margin-bottom:12px;">
            This will record that you personally assisted the patient in taking this dose, clearly attributed as <strong>Family reported</strong>.
          </p>
          <form id="famAssistForm">
            <div class="form-group">
              <label class="form-label">Assistance Note</label>
              <input class="form-control" id="famAssistNote" value="Assisted patient in taking medication" required>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Confirm Assisted Dose</button>
          </form>
        `
      );
      document.getElementById("famAssistForm").onsubmit = async (e) => {
        e.preventDefault();
        await apiRequest(`/medications/${b.dataset.mid}/log`, {
          method: "POST",
          body: JSON.stringify({
            status: "Taken",
            scheduledDate: b.dataset.date,
            scheduledTime: b.dataset.time,
            notes: document.getElementById("famAssistNote").value.trim()
          })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Assisted dose recorded (Family reported)");
        await onDone();
      };
    };
  });
}

function bindNurseLogResponses(container, onDone) {
  container.querySelectorAll(".fam-resp-btn").forEach((b) => {
    b.onclick = () => {
      openModal(
        "Respond to Care Coordinator Nurse",
        `<form id="famRespForm"><div class="form-group"><label class="form-label">Your Response</label><textarea class="form-control" id="famRespTxt" rows="3" required></textarea></div><button class="btn btn-primary" style="width:100%;">Send Response</button></form>`
      );
      document.getElementById("famRespForm").onsubmit = async (e) => {
        e.preventDefault();
        await apiRequest(`/family/contact-logs/${b.dataset.id}/respond`, {
          method: "POST",
          body: JSON.stringify({ responseNote: document.getElementById("famRespTxt").value.trim() })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Response sent to nurse");
        await onDone();
      };
    };
  });
}

async function renderLinkedPatients(container) {
  const links = overviewData?.linkedPatients || [];
  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">My Linked Patients (${links.length})</h2>
      ${
        links.length
          ? `<div class="grid-2">
              ${links
                .map(
                  (l) => `
                <div style="border:1px solid var(--border-color); border-radius:12px; padding:18px;">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong style="font-size:18px;">${escapeHtml(l.patientId.name)}</strong>
                    <span class="badge badge-teal">${escapeHtml(l.relationship)}</span>
                  </div>
                  <div style="font-size:13px; color:var(--text-muted); margin-top:6px;">
                    Age: ${escapeHtml(l.patientId.age)} • Blood: ${escapeHtml(l.patientId.bloodGroup)}<br>
                    Doctor: ${escapeHtml(l.patientId.primaryDoctorId?.name || "—")}<br>
                    Nurse: ${escapeHtml(l.patientId.assignedNurseId?.name || "—")}
                  </div>
                  <div style="margin-top:12px; font-size:12px;">
                    <strong>Permitted Scopes:</strong> ${Object.entries(l.permissions || {}).filter(([, v]) => v).map(([k]) => k).join(", ")}
                  </div>
                </div>`
                )
                .join("")}
            </div>`
          : renderEmptyState("No linked patients")
      }
    </div>
  `;
}

async function renderMedicationTracking(container) {
  if (!selectedLink) {
    container.innerHTML = renderEmptyState("No linked patient");
    return;
  }
  const { permissions, todayMedications = [], prescriptions = [] } = selectedPatientDetail;
  container.innerHTML = `
    ${renderPatientSwitcherBar()}
    <div class="card" style="margin-bottom:24px;">
      <h2 class="card-title" style="margin-bottom:14px;">Today's Medication Tracking</h2>
      ${
        !permissions.medications
          ? renderEmptyState("Medication access not granted by patient")
          : todayMedications.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Time</th><th>Medicine</th><th>Dosage</th><th>Status</th><th>Attribution</th><th>Action</th></tr></thead>
                <tbody>
                  ${todayMedications
                    .map(
                      (m) => `
                    <tr>
                      <td><strong>${escapeHtml(m.scheduledTime)}</strong></td>
                      <td><strong>${escapeHtml(m.name)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(m.timing)}</small></td>
                      <td>${escapeHtml(m.dosage)}</td>
                      <td>${renderStatusBadge(m.status)}</td>
                      <td>${m.lastLog ? `<span class="badge badge-neutral">${escapeHtml(m.lastLog.attributionLabel)}</span>` : "Pending"}</td>
                      <td>${m.status !== "Taken" ? `<button class="btn btn-sm btn-primary fam-assist-btn" data-mid="${m.medicationId}" data-date="${m.scheduledDate}" data-time="${m.scheduledTime}">Report Assisted</button>` : "—"}</td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : renderEmptyState("No medications scheduled today")
      }
    </div>

    ${
      permissions.prescriptions
        ? `<div class="card">
            <h3 class="card-title" style="margin-bottom:12px;">Shared Prescriptions</h3>
            ${
              prescriptions.length
                ? prescriptions
                    .map(
                      (rx) => `
                  <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
                    <div><strong>${escapeHtml(rx.diagnosis)}</strong><div style="font-size:12px; color:var(--text-muted);">${escapeHtml(rx.doctorName)} • ${formatDate(rx.prescriptionDate)}</div></div>
                    <button class="btn btn-sm btn-outline fam-print-rx" data-rxid="${rx._id}">View</button>
                  </div>`
                    )
                    .join("")
                : renderEmptyState("No prescriptions")
            }
          </div>`
        : ""
    }
  `;
  bindSwitcher(() => loadSection("medications"));
  bindFamilyMedAssist(container, () => loadSection("medications"));
  container.querySelectorAll(".fam-print-rx").forEach((b) => {
    b.onclick = () => {
      const rx = prescriptions.find((r) => r._id === b.dataset.rxid);
      if (rx) openPrintablePrescription(rx);
    };
  });
}

async function renderAppointments(container) {
  if (!selectedLink) return (container.innerHTML = renderEmptyState("No linked patient"));
  const { permissions, appointments = [] } = selectedPatientDetail;
  container.innerHTML = `
    ${renderPatientSwitcherBar()}
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Patient Appointments</h2>
        <button class="btn btn-sm btn-secondary" id="btnAskApptAssist">Ask Nurse for Appointment Assistance</button>
      </div>
      ${
        !permissions.appointments
          ? renderEmptyState("Appointment visibility not shared by patient")
          : appointments.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Doctor</th><th>Date & Time</th><th>Type</th><th>Reason</th><th>Status</th></tr></thead>
                <tbody>
                  ${appointments
                    .map(
                      (a) => `
                    <tr>
                      <td><strong>${escapeHtml(a.doctorId?.name || "Doctor")}</strong></td>
                      <td>${escapeHtml(a.date)} ${escapeHtml(a.time)}</td>
                      <td>${escapeHtml(a.type)}</td>
                      <td>${escapeHtml(a.reason)}</td>
                      <td>${renderStatusBadge(a.status)}</td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : renderEmptyState("No appointments recorded")
      }
    </div>
  `;
  bindSwitcher(() => loadSection("appointments"));
  document.getElementById("btnAskApptAssist").onclick = () => switchNav("contactnurse");
}

async function renderCareTeam(container) {
  if (!selectedLink) return (container.innerHTML = renderEmptyState("No linked patient"));
  const { patient } = selectedPatientDetail;
  container.innerHTML = `
    ${renderPatientSwitcherBar()}
    <div class="grid-2">
      <div class="card">
        <h3 class="card-title">Attending Doctor</h3>
        ${
          patient.primaryDoctorId
            ? `<div style="margin-top:12px;"><strong>${escapeHtml(patient.primaryDoctorId.name)}</strong><div style="color:var(--text-muted); font-size:13px;">${escapeHtml(patient.primaryDoctorId.specialty)} • ${escapeHtml(patient.primaryDoctorId.phone || "")}</div></div>`
            : renderEmptyState("No primary doctor assigned")
        }
      </div>
      <div class="card">
        <h3 class="card-title">Assigned Nurse / Care Coordinator</h3>
        ${
          patient.assignedNurseId
            ? `<div style="margin-top:12px;"><strong>${escapeHtml(patient.assignedNurseId.name)}</strong><div style="color:var(--text-muted); font-size:13px;">${escapeHtml(patient.assignedNurseId.department)} • ${escapeHtml(patient.assignedNurseId.phone || "")}</div><button class="btn btn-primary btn-sm" id="ctContactNurse" style="margin-top:12px;">Contact Nurse</button></div>`
            : renderEmptyState("No nurse assigned")
        }
      </div>
    </div>
  `;
  bindSwitcher(() => loadSection("careteam"));
  const btn = document.getElementById("ctContactNurse");
  if (btn) btn.onclick = () => switchNav("contactnurse");
}

async function renderContactNurse(container) {
  if (!selectedLink) return (container.innerHTML = renderEmptyState("No linked patient"));
  const pid = selectedLink.patientId._id;

  container.innerHTML = `
    ${renderPatientSwitcherBar()}
    <div class="card" style="margin-bottom:24px;">
      <h2 class="card-title" style="margin-bottom:6px;">Request Nurse Check-in, Appointment Help, or Report Concern</h2>
      <p class="card-subtitle" style="margin-bottom:14px;">Creates a direct care coordination task for the assigned nurse</p>
      <form id="famAssistReqForm">
        <div class="form-group">
          <label class="form-label">Request Type</label>
          <select class="form-control" id="farType">
            <option value="CHECK_IN">Request a Patient Check-in</option>
            <option value="APPOINTMENT_ASSISTANCE">Ask for Appointment Assistance</option>
            <option value="CONCERN">Report a Care Concern</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Message for Nurse</label>
          <textarea class="form-control" id="farMsg" rows="3" required placeholder="Describe what support or check-in is needed"></textarea>
        </div>
        <button type="submit" class="btn btn-primary">Send Request to Assigned Nurse</button>
      </form>
    </div>

    <div id="famMsgBox"></div>
  `;

  bindSwitcher(() => loadSection("contactnurse"));
  document.getElementById("famAssistReqForm").onsubmit = async (e) => {
    e.preventDefault();
    await apiRequest("/family/assistance-requests", {
      method: "POST",
      body: JSON.stringify({
        patientId: pid,
        requestType: document.getElementById("farType").value,
        message: document.getElementById("farMsg").value.trim()
      })
    });
    document.getElementById("famAssistReqForm").reset();
    showToast("Request sent to assigned nurse");
  };

  await renderMessagingWorkspace(document.getElementById("famMsgBox"), authCtx.user, [
    { label: "Message Assigned Nurse", payload: { patientId: pid, channelType: "NURSE_FAMILY" } },
    { label: "Open Care Circle", payload: { patientId: pid, channelType: "CARE_TEAM" } }
  ]);
}

async function renderHealthUpdates(container) {
  if (!selectedLink) return (container.innerHTML = renderEmptyState("No linked patient"));
  const pid = selectedLink.patientId._id;
  const { permissions } = selectedPatientDetail;
  if (!permissions.careUpdates) {
    container.innerHTML = `${renderPatientSwitcherBar()}<div class="card">${renderEmptyState("Health updates are restricted by patient consent")}</div>`;
    bindSwitcher(() => loadSection("updates"));
    return;
  }

  const tlRes = await apiRequest(`/care/timeline/${pid}?limit=30`);
  container.innerHTML = `
    ${renderPatientSwitcherBar()}
    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">Authorized Health Updates & Care Timeline</h2>
      ${renderTimeline(tlRes.data || [])}
    </div>
  `;
  bindSwitcher(() => loadSection("updates"));
}
