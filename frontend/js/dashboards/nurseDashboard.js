import { apiRequest } from "../core/api.js";
import { requireAuth } from "../core/auth.js";
import { connectSocket, onSocketEvent } from "../core/socketClient.js";
import {
  escapeHtml,
  formatDate,
  formatDateTime,
  openModal,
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
  { id: "overview", label: "Overview", icon: "fa-house-medical" },
  { id: "patients", label: "Assigned Patients", icon: "fa-users" },
  { id: "tasks", label: "Daily Care Tasks", icon: "fa-list-check" },
  { id: "medications", label: "Medication Monitoring", icon: "fa-pills" },
  { id: "checkins", label: "Patient Check-ins", icon: "fa-clipboard-check" },
  { id: "family", label: "Family Communication", icon: "fa-people-roof" },
  { id: "doctor", label: "Doctor Coordination", icon: "fa-user-doctor" },
  { id: "alerts", label: "Patient Alerts", icon: "fa-bell-concierge" },
  { id: "notes", label: "Care Notes", icon: "fa-book-medical" },
  { id: "messages", label: "Messages", icon: "fa-comments" },
  { id: "notifications", label: "Notifications", icon: "fa-bell" },
  { id: "settings", label: "Settings", icon: "fa-gear" }
];

document.addEventListener("DOMContentLoaded", async () => {
  authCtx = await requireAuth(["NURSE"]);
  if (!authCtx) return;

  connectSocket();
  renderAppShell({
    user: authCtx.user,
    roleLabel: "Care Coordinator",
    navItems: NAV_ITEMS,
    activeSection: currentSection,
    onNavigate: (sec) => {
      currentSection = sec;
      loadSection(sec);
    }
  });

  onSocketEvent("care_timeline_updated", () => {
    if (currentSection === "overview" || currentSection === "alerts") loadSection(currentSection);
  });

  await loadSection("overview");
});

function switchNav(sec) {
  const btn = document.querySelector(`#sidebarNav .nav-item[data-section="${sec}"]`);
  if (btn) btn.click();
}

async function fetchOverview() {
  const res = await apiRequest("/nurse/overview");
  overviewData = res.data;
  if (!selectedPatientId && overviewData.patients?.length) {
    selectedPatientId = overviewData.patients[0]._id;
  }
  const badge = document.getElementById("navBadge-alerts");
  const alertCount = (overviewData.stats?.missedMedicationAlerts || 0) + (overviewData.stats?.activeEmergencies || 0);
  if (badge) {
    badge.className = alertCount > 0 ? "nav-item-badge" : "";
    badge.textContent = alertCount > 0 ? String(alertCount) : "";
  }
  return overviewData;
}

async function loadSection(sec) {
  const main = document.getElementById("mainContentArea");
  main.innerHTML = renderSkeletonCards(3);
  try {
    if (sec === "overview") await renderOverview(main);
    else if (sec === "patients") await renderAssignedPatients(main);
    else if (sec === "tasks") await renderCareTasks(main);
    else if (sec === "medications") await renderMedicationMonitoring(main);
    else if (sec === "checkins") await renderCheckIns(main);
    else if (sec === "family") await renderFamilyCommunication(main);
    else if (sec === "doctor") await renderDoctorCoordination(main);
    else if (sec === "alerts") await renderAlerts(main);
    else if (sec === "notes") await renderCareNotes(main);
    else if (sec === "messages") await renderMessages(main);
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
    main.innerHTML = renderEmptyState("Error loading nurse workspace", err.message, "fa-circle-exclamation");
    showToast(err.message, "error");
  }
}

async function renderOverview(container) {
  const data = await fetchOverview();
  const { stats, patients = [], missedDoseAlerts = [], pendingTasks = [], openEmergencies = [], recentUpdates = [] } = data;

  container.innerHTML = `
    <div class="grid-stats">
      <div class="stat-card">
        <div>
          <div class="stat-label">Assigned Patients</div>
          <div class="stat-value">${stats.totalAssignedPatients}</div>
          <div class="stat-meta">${stats.patientsRequiringFollowUp} requiring follow-up</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-users"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Missed Medication Alerts</div>
          <div class="stat-value" style="color:${stats.missedMedicationAlerts > 0 ? "var(--brand-coral-dark)" : "var(--brand-teal)"};">${stats.missedMedicationAlerts}</div>
          <div class="stat-meta">${stats.activeEmergencies} active emergency alert(s)</div>
        </div>
        <div class="stat-icon coral"><i class="fa-solid fa-pills"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Pending Care Tasks</div>
          <div class="stat-value">${stats.pendingCareTasks}</div>
          <div class="stat-meta">${stats.todayScheduledCheckIns} scheduled check-ins today</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-list-check"></i></div>
      </div>
      <div class="stat-card">
        <div>
          <div class="stat-label">Unresolved Concerns</div>
          <div class="stat-value">${stats.unresolvedConcerns}</div>
          <div class="stat-meta">Needs-attention / critical check-ins</div>
        </div>
        <div class="stat-icon ${stats.unresolvedConcerns > 0 ? "coral" : ""}"><i class="fa-solid fa-heart-circle-exclamation"></i></div>
      </div>
    </div>

    ${
      openEmergencies.length
        ? `<div class="card" style="border:1px solid #F5C2C2; background:#FFF9F7; margin-bottom:24px;">
            <h2 class="card-title" style="color:#B91C1C; margin-bottom:12px;"><i class="fa-solid fa-triangle-exclamation"></i> Active Emergency Assistance Requests</h2>
            ${openEmergencies
              .map(
                (em) => `
              <div style="padding:12px; background:#fff; border:1px solid #F5C2C2; border-radius:8px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                  <strong>${escapeHtml(em.patientId?.name || "Patient")}</strong> — ${escapeHtml(em.reason)}
                  <div style="font-size:12px; color:var(--text-muted);">Phone: ${escapeHtml(em.patientId?.phone || "—")} • ${formatDateTime(em.createdAt)}</div>
                </div>
                <div style="display:flex; gap:8px; align-items:center;">
                  ${renderStatusBadge(em.status)}
                  <button class="btn btn-sm btn-coral ack-em-btn" data-id="${em._id}">Manage</button>
                </div>
              </div>`
              )
              .join("")}
          </div>`
        : ""
    }

    <div class="grid-2" style="margin-bottom:24px;">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Missed Dose Follow-ups & Priority Tasks</h2>
          <button class="btn btn-sm btn-secondary" id="ovViewTasks">All Tasks</button>
        </div>
        ${
          missedDoseAlerts.concat(pendingTasks).slice(0, 5).length
            ? pendingTasks
                .slice(0, 5)
                .map(
                  (t) => `
                <div style="padding:12px; border:1px solid var(--border-color); border-left:4px solid ${t.priority === "HIGH" || t.priority === "URGENT" ? "var(--brand-coral)" : "var(--brand-teal)"}; border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
                  <div>
                    <strong style="font-size:14px;">${escapeHtml(t.title)}</strong>
                    <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(t.patientId?.name || "Patient")} • ${escapeHtml(t.description)}</div>
                  </div>
                  <button class="btn btn-sm btn-primary complete-task-btn" data-tid="${t._id}">Complete</button>
                </div>`
                )
                .join("")
            : renderEmptyState("No pending follow-up tasks")
        }
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Recent Patient & Care Updates</h2>
          <button class="btn btn-sm btn-outline" id="ovOpenPatBtn">Open Workspace</button>
        </div>
        ${renderTimeline(recentUpdates.slice(0, 5))}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Assigned Patients Snapshot</h2>
        <button class="btn btn-sm btn-primary" id="ovAllPatientsBtn">View All Cards</button>
      </div>
      <div class="grid-3">
        ${patients.map((p) => renderPatientCardHtml(p)).join("")}
      </div>
    </div>
  `;

  document.getElementById("ovViewTasks").onclick = () => switchNav("tasks");
  document.getElementById("ovOpenPatBtn").onclick = () => switchNav("patients");
  document.getElementById("ovAllPatientsBtn").onclick = () => switchNav("patients");

  container.querySelectorAll(".complete-task-btn").forEach((b) => {
    b.onclick = () => openCompleteTaskModal(b.dataset.tid, () => renderOverview(container));
  });

  container.querySelectorAll(".ack-em-btn").forEach((b) => {
    b.onclick = () => switchNav("alerts");
  });

  bindPatientCardClicks(container);
}

function renderPatientCardHtml(p) {
  const initials = (p.name || "P")
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return `
    <div style="border:1px solid var(--border-color); border-radius:12px; padding:16px; cursor:pointer; background:var(--bg-white);" class="nurse-pat-card" data-pid="${p._id}">
      <div style="display:flex; gap:12px; align-items:center; margin-bottom:10px;">
        <div class="avatar-circle" style="width:44px; height:44px; font-size:15px;">${escapeHtml(initials)}</div>
        <div style="flex:1;">
          <strong style="font-size:15px;">${escapeHtml(p.name)}</strong>
          <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(p.age)} yrs • ${escapeHtml(p.primaryDoctorId?.name || "Doctor unassigned")}</div>
        </div>
        ${renderStatusBadge(p.carePriority)}
      </div>
      <div style="font-size:12px; color:var(--text-dark); margin-bottom:8px;">
        <strong>Conditions:</strong> ${escapeHtml((p.medicalHistory || []).join(", ") || "General Care")}
      </div>
      <div style="font-size:12px; color:var(--text-muted); background:var(--bg-offwhite); padding:8px; border-radius:6px;">
        Last Check-in: ${p.lastCheckInAt ? formatDate(p.lastCheckInAt) : "Pending"}<br>
        Next Follow-up: ${p.nextFollowUpAt ? formatDate(p.nextFollowUpAt) : "Not scheduled"}
      </div>
    </div>
  `;
}

function bindPatientCardClicks(container) {
  container.querySelectorAll(".nurse-pat-card").forEach((card) => {
    card.onclick = () => {
      selectedPatientId = card.dataset.pid;
      openPatientWorkspace(selectedPatientId);
    };
  });
}

async function renderAssignedPatients(container) {
  const data = await fetchOverview();
  const patients = data.patients || [];
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Assigned Patients (${patients.length})</h2>
          <p class="card-subtitle">Click any patient card to open their complete care coordination workspace</p>
        </div>
      </div>
      ${
        patients.length
          ? `<div class="grid-3">${patients.map((p) => renderPatientCardHtml(p)).join("")}</div>`
          : renderEmptyState("No patients assigned to you yet")
      }
    </div>
  `;
  bindPatientCardClicks(container);
}

async function openPatientWorkspace(patientId) {
  const main = document.getElementById("mainContentArea");
  main.innerHTML = renderSkeletonCards(3);
  const res = await apiRequest(`/nurse/patients/${patientId}/workspace`);
  const { patient, medications = [], adherence, carePlans = [], tasks = [], checkIns = [], familyContacts = [], contactLogs = [], timeline = [] } = res.data;

  main.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <button class="btn btn-sm btn-outline" id="wsBackBtn" style="margin-bottom:8px;"><i class="fa-solid fa-arrow-left"></i> Back to Assigned Patients</button>
          <h2 style="font-size:22px; font-weight:800;">${escapeHtml(patient.name)} ${renderStatusBadge(patient.carePriority)}</h2>
          <p style="font-size:13px; color:var(--text-muted);">
            Age ${escapeHtml(patient.age)} • Doctor: <strong>${escapeHtml(patient.primaryDoctorId?.name || "—")}</strong> • Phone: ${escapeHtml(patient.phone || "—")}
          </p>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button class="btn btn-primary" id="wsNewCheckIn"><i class="fa-solid fa-clipboard-check"></i> Record Check-in</button>
          <button class="btn btn-secondary" id="wsNewPlan"><i class="fa-solid fa-calendar-plus"></i> Create Care Schedule</button>
          <button class="btn btn-outline" id="wsContactFam"><i class="fa-solid fa-people-roof"></i> Contact Family</button>
        </div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:24px;">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Today's Medication Monitoring (Adherence: ${adherence?.adherencePercent !== null ? `${adherence.adherencePercent}%` : "N/A"})</h3>
        ${
          medications.length
            ? medications
                .map(
                  (m) => `
              <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <div>
                  <strong>${escapeHtml(m.name)}</strong> (${escapeHtml(m.dosage)})
                  <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(m.scheduledTime)} • ${escapeHtml(m.timing)}</div>
                </div>
                <div style="display:flex; gap:6px; align-items:center;">
                  ${renderStatusBadge(m.status)}
                  ${m.status !== "Taken" ? `<button class="btn btn-sm btn-primary ws-nurse-med" data-mid="${m.medicationId}" data-date="${m.scheduledDate}" data-time="${m.scheduledTime}" data-st="Taken">Record Taken</button>` : ""}
                </div>
              </div>`
                )
                .join("")
            : renderEmptyState("No active medications")
        }
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Care Plans & Active Tasks</h3>
        ${carePlans
          .map(
            (cp) => `<div style="padding:10px; background:var(--brand-mint-soft); border-radius:8px; margin-bottom:10px; font-size:13px;"><strong>${escapeHtml(cp.title)}</strong><br>${escapeHtml(cp.monitoringFrequency)}</div>`
          )
          .join("")}
        ${
          tasks.length
            ? tasks
                .slice(0, 5)
                .map(
                  (t) => `
              <div style="padding:10px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <strong style="font-size:13px;">${escapeHtml(t.title)}</strong>
                  <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(t.status)} • ${formatDateTime(t.dueAt)}</div>
                </div>
                ${t.status !== "COMPLETED" ? `<button class="btn btn-sm btn-secondary ws-comp-task" data-tid="${t._id}">Done</button>` : renderStatusBadge("Completed")}
              </div>`
                )
                .join("")
            : renderEmptyState("No tasks")
        }
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Family Contacts & Communication Logs</h3>
        <div style="font-size:13px; margin-bottom:10px;">
          <strong>Authorized Family:</strong> ${familyContacts.length ? familyContacts.map((f) => `${escapeHtml(f.familyUserId?.name)} (${escapeHtml(f.relationship)})`).join(", ") : "None"}
        </div>
        ${
          contactLogs.length
            ? contactLogs
                .slice(0, 5)
                .map(
                  (cl) => `
              <div style="padding:10px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:8px; font-size:13px;">
                <div style="display:flex; justify-content:space-between;">
                  <strong>${escapeHtml(cl.subject)}</strong>
                  ${renderStatusBadge(cl.responseStatus)}
                </div>
                <div style="color:var(--text-muted); font-size:12px; margin-top:4px;">${escapeHtml(cl.message)}</div>
                ${cl.familyResponseNote ? `<div style="margin-top:4px; color:var(--brand-teal);"><strong>Response:</strong> ${escapeHtml(cl.familyResponseNote)}</div>` : ""}
              </div>`
                )
                .join("")
            : renderEmptyState("No family outreach logged yet")
        }
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">Unified Care Timeline</h3>
        ${renderTimeline(timeline.slice(0, 8))}
      </div>
    </div>
  `;

  document.getElementById("wsBackBtn").onclick = () => switchNav("patients");
  document.getElementById("wsNewCheckIn").onclick = () => openStructuredCheckInModal(patientId, () => openPatientWorkspace(patientId));
  document.getElementById("wsNewPlan").onclick = () => openCreateCarePlanModal(patientId, () => openPatientWorkspace(patientId));
  document.getElementById("wsContactFam").onclick = () => switchNav("family");

  main.querySelectorAll(".ws-nurse-med").forEach((b) => {
    b.onclick = async () => {
      await apiRequest(`/medications/${b.dataset.mid}/log`, {
        method: "POST",
        body: JSON.stringify({
          status: b.dataset.st,
          scheduledDate: b.dataset.date,
          scheduledTime: b.dataset.time,
          notes: "Verified by care nurse"
        })
      });
      showToast("Dose recorded (Nurse recorded)");
      openPatientWorkspace(patientId);
    };
  });

  main.querySelectorAll(".ws-comp-task").forEach((b) => {
    b.onclick = () => openCompleteTaskModal(b.dataset.tid, () => openPatientWorkspace(patientId));
  });
}

function openCreateCarePlanModal(patientId, onDone) {
  openModal(
    "Create Care Schedule (Based on Doctor Prescription)",
    `
      <form id="carePlanForm">
        <div class="form-group">
          <label class="form-label">Care Schedule Title</label>
          <input class="form-control" id="cpTitle" required placeholder="e.g. Daily Diabetes Medication & Meal Timing">
        </div>
        <div class="form-group">
          <label class="form-label">Monitoring Frequency</label>
          <input class="form-control" id="cpFreq" value="Daily morning & evening adherence check" required>
        </div>
        <div class="form-group">
          <label class="form-label">Care Instructions (No diagnosis/prescription changes)</label>
          <textarea class="form-control" id="cpInst" rows="3" placeholder="Reminder times, hydration, family coordination steps"></textarea>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Save Care Schedule</button>
      </form>
    `
  );
  document.getElementById("carePlanForm").onsubmit = async (e) => {
    e.preventDefault();
    await apiRequest("/nurse/care-plans", {
      method: "POST",
      body: JSON.stringify({
        patientId,
        title: document.getElementById("cpTitle").value.trim(),
        monitoringFrequency: document.getElementById("cpFreq").value.trim(),
        instructions: document.getElementById("cpInst").value.trim()
      })
    });
    document.getElementById("mbGlobalModal").classList.remove("open");
    showToast("Care schedule created");
    onDone();
  };
}

function openStructuredCheckInModal(patientId, onDone) {
  openModal(
    "Structured Patient Check-in",
    `
      <form id="nurseCheckInForm">
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Patient Status</label>
            <select class="form-control" id="ciStatus">
              <option value="STABLE">Stable</option>
              <option value="NEEDS_ATTENTION">Needs Attention</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">General Well-being</label>
            <select class="form-control" id="ciWell">
              <option value="GOOD">Good</option>
              <option value="FAIR">Fair</option>
              <option value="POOR">Poor</option>
              <option value="DISTRESSED">Distressed</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Medication Adherence Status</label>
          <select class="form-control" id="ciMedStatus">
            <option value="ALL_TAKEN">All Prescribed Doses Taken</option>
            <option value="PARTIAL">Partial Adherence</option>
            <option value="MISSED_DOSE">Missed Dose Reported</option>
            <option value="ASSISTED">Assisted by Family / Nurse</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Symptoms Reported</label>
          <input class="form-control" id="ciSymptoms" placeholder="e.g. Mild dizziness, fatigue, none">
        </div>
        <div class="form-group">
          <label class="form-label">Additional Concerns</label>
          <input class="form-control" id="ciConcerns" placeholder="Any barriers to taking medicine or diet concerns">
        </div>
        <div class="form-group">
          <label class="form-label">Nurse Observations (Required)</label>
          <textarea class="form-control" id="ciObs" rows="3" required placeholder="Document conversation, vitals check, and action taken"></textarea>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px; font-size:13px;">
          <label><input type="checkbox" id="ciFollowUp"> Follow-up check-in required</label>
          <label><input type="checkbox" id="ciContactFam"> Contact authorized family member required</label>
          <label><input type="checkbox" id="ciNotifyDoc"> Notify / Escalate to Doctor immediately</label>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Save Dated Check-in Record</button>
      </form>
    `,
    { wide: true }
  );

  document.getElementById("nurseCheckInForm").onsubmit = async (e) => {
    e.preventDefault();
    await apiRequest("/nurse/check-ins", {
      method: "POST",
      body: JSON.stringify({
        patientId,
        patientStatus: document.getElementById("ciStatus").value,
        generalWellBeing: document.getElementById("ciWell").value,
        medicationAdherenceStatus: document.getElementById("ciMedStatus").value,
        symptomsReported: document.getElementById("ciSymptoms").value.trim(),
        additionalConcerns: document.getElementById("ciConcerns").value.trim(),
        nurseObservations: document.getElementById("ciObs").value.trim(),
        followUpRequired: document.getElementById("ciFollowUp").checked,
        contactFamilyRequired: document.getElementById("ciContactFam").checked,
        notifyDoctorRequired: document.getElementById("ciNotifyDoc").checked
      })
    });
    document.getElementById("mbGlobalModal").classList.remove("open");
    showToast("Structured check-in saved");
    onDone();
  };
}

function openCompleteTaskModal(taskId, onDone) {
  openModal(
    "Complete Care Task",
    `
      <form id="compTaskForm">
        <div class="form-group">
          <label class="form-label">Outcome & Completion Notes</label>
          <textarea class="form-control" id="taskNotes" rows="3" required placeholder="Document what was checked and the outcome"></textarea>
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Mark Completed</button>
      </form>
    `
  );
  document.getElementById("compTaskForm").onsubmit = async (e) => {
    e.preventDefault();
    await apiRequest(`/nurse/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "COMPLETED", completionNotes: document.getElementById("taskNotes").value.trim() })
    });
    document.getElementById("mbGlobalModal").classList.remove("open");
    showToast("Task marked completed");
    onDone();
  };
}

async function renderCareTasks(container) {
  const data = await fetchOverview();
  const patients = data.patients || [];
  const tasks = data.pendingTasks || [];

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <h2 class="card-title" style="margin-bottom:12px;">Create Check-in / Care Task</h2>
      <form id="createTaskForm" style="display:grid; grid-template-columns:1fr 1.5fr 1fr 1fr auto; gap:10px; align-items:end;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Patient</label>
          <select class="form-control" id="tkPatId" required>
            ${patients.map((p) => `<option value="${p._id}">${escapeHtml(p.name)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Task Title</label>
          <input class="form-control" id="tkTitle" placeholder="Evening medication check-in" required>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Type</label>
          <select class="form-control" id="tkType">
            <option value="CHECK_IN">Patient Check-in</option>
            <option value="MISSED_DOSE_FOLLOWUP">Missed Dose Follow-up</option>
            <option value="FAMILY_CONTACT">Family Contact</option>
            <option value="VITALS_REVIEW">Vitals Review</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Priority</label>
          <select class="form-control" id="tkPrio">
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </select>
        </div>
        <button type="submit" class="btn btn-primary">Add Task</button>
      </form>
    </div>

    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">Active Daily Care Tasks (${tasks.length})</h2>
      ${
        tasks.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Patient</th><th>Task</th><th>Type</th><th>Priority</th><th>Due</th><th>Action</th></tr></thead>
                <tbody>
                  ${tasks
                    .map(
                      (t) => `
                    <tr>
                      <td><strong>${escapeHtml(t.patientId?.name || "Patient")}</strong></td>
                      <td><strong>${escapeHtml(t.title)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(t.description)}</small></td>
                      <td>${escapeHtml(t.taskType.replace(/_/g, " "))}</td>
                      <td>${renderStatusBadge(t.priority)}</td>
                      <td>${formatDateTime(t.dueAt)}</td>
                      <td><button class="btn btn-sm btn-primary tk-done-btn" data-tid="${t._id}">Complete</button></td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : renderEmptyState("All daily care tasks completed!")
      }
    </div>
  `;

  document.getElementById("createTaskForm").onsubmit = async (e) => {
    e.preventDefault();
    await apiRequest("/nurse/tasks", {
      method: "POST",
      body: JSON.stringify({
        patientId: document.getElementById("tkPatId").value,
        title: document.getElementById("tkTitle").value.trim(),
        taskType: document.getElementById("tkType").value,
        priority: document.getElementById("tkPrio").value
      })
    });
    showToast("Care task created");
    renderCareTasks(container);
  };

  container.querySelectorAll(".tk-done-btn").forEach((b) => {
    b.onclick = () => openCompleteTaskModal(b.dataset.tid, () => renderCareTasks(container));
  });
}

async function renderMedicationMonitoring(container) {
  const data = await fetchOverview();
  const patients = data.patients || [];
  if (!patients.length) {
    container.innerHTML = renderEmptyState("No assigned patients");
    return;
  }
  if (!selectedPatientId) selectedPatientId = patients[0]._id;

  const schedRes = await apiRequest(`/medications/patient/${selectedPatientId}/schedule`);
  const { items = [], adherence } = schedRes.data;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Medication Adherence Monitoring</h2>
          <p class="card-subtitle">Select an assigned patient to track doses and record nurse-verified administration</p>
        </div>
        <select class="form-control" id="mmPatSelect" style="width:260px;">
          ${patients.map((p) => `<option value="${p._id}" ${p._id === selectedPatientId ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
        </select>
      </div>
      <div style="margin-bottom:16px; padding:12px 16px; background:var(--bg-offwhite); border-radius:8px; font-size:14px;">
        14-Day Adherence: <strong>${adherence?.adherencePercent !== null ? `${adherence.adherencePercent}%` : "Pending"}</strong> •
        Taken: <strong>${adherence?.takenCount || 0}</strong> • Missed: <strong style="color:var(--brand-coral-dark);">${adherence?.missedCount || 0}</strong>
      </div>
      ${
        items.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Time</th><th>Medicine</th><th>Dosage</th><th>Status</th><th>Attribution</th><th>Action</th></tr></thead>
                <tbody>
                  ${items
                    .map(
                      (m) => `
                    <tr>
                      <td><strong>${escapeHtml(m.scheduledTime)}</strong></td>
                      <td><strong>${escapeHtml(m.name)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(m.timing)}</small></td>
                      <td>${escapeHtml(m.dosage)}</td>
                      <td>${renderStatusBadge(m.status)}</td>
                      <td>${m.lastLog ? escapeHtml(m.lastLog.attributionLabel) : "Not logged"}</td>
                      <td>
                        ${m.status !== "Taken" ? `<button class="btn btn-sm btn-primary mm-rec-taken" data-mid="${m.medicationId}" data-date="${m.scheduledDate}" data-time="${m.scheduledTime}">Nurse Record Taken</button>` : "—"}
                      </td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : renderEmptyState("No medications scheduled today")
      }
    </div>
  `;

  document.getElementById("mmPatSelect").onchange = (e) => {
    selectedPatientId = e.target.value;
    renderMedicationMonitoring(container);
  };

  container.querySelectorAll(".mm-rec-taken").forEach((b) => {
    b.onclick = async () => {
      await apiRequest(`/medications/${b.dataset.mid}/log`, {
        method: "POST",
        body: JSON.stringify({
          status: "Taken",
          scheduledDate: b.dataset.date,
          scheduledTime: b.dataset.time,
          notes: "Confirmed by nurse follow-up"
        })
      });
      showToast("Dose recorded (Nurse recorded)");
      renderMedicationMonitoring(container);
    };
  });
}

async function renderCheckIns(container) {
  const data = await fetchOverview();
  const patients = data.patients || [];
  if (!patients.length) {
    container.innerHTML = renderEmptyState("No assigned patients");
    return;
  }
  if (!selectedPatientId) selectedPatientId = patients[0]._id;

  const wsRes = await apiRequest(`/nurse/patients/${selectedPatientId}/workspace`);
  const { checkIns = [], patient } = wsRes.data;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Patient Check-ins: ${escapeHtml(patient.name)}</h2>
          <p class="card-subtitle">Dated clinical coordination check-ins & observations</p>
        </div>
        <div style="display:flex; gap:10px; align-items:center;">
          <select class="form-control" id="ciPatSelect" style="width:220px;">
            ${patients.map((p) => `<option value="${p._id}" ${p._id === selectedPatientId ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
          </select>
          <button class="btn btn-primary" id="btnOpenCheckInModal">+ New Check-in</button>
        </div>
      </div>

      ${
        checkIns.length
          ? checkIns
              .map(
                (c) => `
            <div style="padding:16px; border:1px solid var(--border-color); border-radius:10px; margin-bottom:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <strong>${formatDateTime(c.checkInDate)}</strong>
                <div style="display:flex; gap:8px;">
                  ${renderStatusBadge(c.patientStatus)}
                  <span class="badge badge-neutral">Well-being: ${escapeHtml(c.generalWellBeing)}</span>
                </div>
              </div>
              <p style="font-size:14px; margin-top:8px;"><strong>Observations:</strong> ${escapeHtml(c.nurseObservations)}</p>
              ${c.symptomsReported ? `<p style="font-size:13px; color:var(--brand-coral-dark); margin-top:4px;"><strong>Symptoms:</strong> ${escapeHtml(c.symptomsReported)}</p>` : ""}
              <div style="font-size:12px; color:var(--text-muted); margin-top:6px;">
                Medication: ${escapeHtml(c.medicationAdherenceStatus)} • Follow-up: ${c.followUpRequired ? "Yes" : "No"} • Doctor Notified: ${c.doctorNotified ? "Yes" : "No"}
              </div>
            </div>`
              )
              .join("")
          : renderEmptyState("No check-ins recorded for this patient yet")
      }
    </div>
  `;

  document.getElementById("ciPatSelect").onchange = (e) => {
    selectedPatientId = e.target.value;
    renderCheckIns(container);
  };
  document.getElementById("btnOpenCheckInModal").onclick = () =>
    openStructuredCheckInModal(selectedPatientId, () => renderCheckIns(container));
}

async function renderFamilyCommunication(container) {
  const data = await fetchOverview();
  const patients = data.patients || [];
  if (!patients.length) {
    container.innerHTML = renderEmptyState("No assigned patients");
    return;
  }
  if (!selectedPatientId) selectedPatientId = patients[0]._id;

  const wsRes = await apiRequest(`/nurse/patients/${selectedPatientId}/workspace`);
  const { familyContacts = [], contactLogs = [], patient } = wsRes.data;

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Family Communication Panel — ${escapeHtml(patient.name)}</h2>
          <p class="card-subtitle">Contact authorized family members, log responses, and escalate unresolved situations to the doctor</p>
        </div>
        <select class="form-control" id="fcPatSelect" style="width:220px;">
          ${patients.map((p) => `<option value="${p._id}" ${p._id === selectedPatientId ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
        </select>
      </div>

      ${
        familyContacts.length
          ? `<form id="familyContactForm">
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label">Authorized Family Contact</label>
                  <select class="form-control" id="fcRelId" required>
                    ${familyContacts.map((f) => `<option value="${f._id}">${escapeHtml(f.familyUserId?.name)} (${escapeHtml(f.relationship)} • ${escapeHtml(f.familyUserId?.phone || "")})</option>`).join("")}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Contact Method</label>
                  <select class="form-control" id="fcMethod">
                    <option value="ASSISTANCE_REQUEST">Care Assistance Request (In-App)</option>
                    <option value="IN_APP_MESSAGE">Permitted Health Update</option>
                    <option value="PHONE_CALL_LOGGED">Logged Phone Call Attempt</option>
                  </select>
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">Subject</label>
                <input class="form-control" id="fcSubject" placeholder="e.g. Missed evening medication check-in" required>
              </div>
              <div class="form-group">
                <label class="form-label">Message / Request</label>
                <textarea class="form-control" id="fcMessage" rows="3" required placeholder="Share permitted update or request family check-in"></textarea>
              </div>
              <button type="submit" class="btn btn-primary">Send & Log Family Outreach</button>
            </form>`
          : renderEmptyState("No authorized family contacts for this patient", "Patient must grant consent before family outreach.")
      }
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:14px;">Logged Family Communication History</h3>
      ${
        contactLogs.length
          ? contactLogs
              .map(
                (cl) => `
            <div style="border:1px solid var(--border-color); border-radius:10px; padding:14px; margin-bottom:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div>
                  <strong>${escapeHtml(cl.subject)}</strong> • <span style="font-size:12px; color:var(--text-muted);">To: ${escapeHtml(cl.familyUserId?.name || "Family")} (${formatDateTime(cl.createdAt)})</span>
                </div>
                ${renderStatusBadge(cl.responseStatus)}
              </div>
              <p style="font-size:13px; margin-top:6px;">${escapeHtml(cl.message)}</p>
              ${cl.familyResponseNote ? `<div style="margin-top:8px; padding:8px 10px; background:var(--brand-mint-soft); border-radius:6px; font-size:13px;"><strong>Family Response:</strong> ${escapeHtml(cl.familyResponseNote)}</div>` : ""}
              ${cl.escalationNotes ? `<div style="margin-top:8px; padding:8px 10px; background:var(--brand-coral-soft); border-radius:6px; font-size:13px;"><strong>Escalated to Doctor:</strong> ${escapeHtml(cl.escalationNotes)}</div>` : ""}
              <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
                ${cl.responseStatus === "AWAITING_RESPONSE" ? `<button class="btn btn-sm btn-secondary fc-mark-resp" data-id="${cl._id}">Record Response</button><button class="btn btn-sm btn-outline fc-no-resp" data-id="${cl._id}">Mark No Response</button>` : ""}
                ${cl.responseStatus !== "ESCALATED_TO_DOCTOR" ? `<button class="btn btn-sm btn-coral fc-escalate" data-id="${cl._id}">Escalate to Doctor</button>` : ""}
              </div>
            </div>`
              )
              .join("")
          : renderEmptyState("No communication attempts logged yet")
      }
    </div>
  `;

  document.getElementById("fcPatSelect").onchange = (e) => {
    selectedPatientId = e.target.value;
    renderFamilyCommunication(container);
  };

  const form = document.getElementById("familyContactForm");
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      await apiRequest("/nurse/family-contact", {
        method: "POST",
        body: JSON.stringify({
          patientId: selectedPatientId,
          familyRelationshipId: document.getElementById("fcRelId").value,
          contactMethod: document.getElementById("fcMethod").value,
          subject: document.getElementById("fcSubject").value.trim(),
          message: document.getElementById("fcMessage").value.trim()
        })
      });
      showToast("Family outreach logged & notification sent");
      renderFamilyCommunication(container);
    };
  }

  container.querySelectorAll(".fc-mark-resp").forEach((b) => {
    b.onclick = () => {
      openModal(
        "Record Family Response",
        `<form id="fcRespForm"><div class="form-group"><label class="form-label">Response Summary</label><textarea class="form-control" id="fcRespTxt" rows="3" required></textarea></div><button class="btn btn-primary" style="width:100%;">Save Response</button></form>`
      );
      document.getElementById("fcRespForm").onsubmit = async (e) => {
        e.preventDefault();
        await apiRequest(`/nurse/family-contact/${b.dataset.id}`, {
          method: "PATCH",
          body: JSON.stringify({ responseStatus: "RESPONDED", familyResponseNote: document.getElementById("fcRespTxt").value.trim() })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Family response recorded");
        renderFamilyCommunication(container);
      };
    };
  });

  container.querySelectorAll(".fc-no-resp").forEach((b) => {
    b.onclick = async () => {
      await apiRequest(`/nurse/family-contact/${b.dataset.id}`, {
        method: "PATCH",
        body: JSON.stringify({ responseStatus: "NO_RESPONSE", familyResponseNote: "No response on contact attempt" })
      });
      showToast("Marked as No Response", "warning");
      renderFamilyCommunication(container);
    };
  });

  container.querySelectorAll(".fc-escalate").forEach((b) => {
    b.onclick = () => {
      openModal(
        "Escalate Unresolved Situation to Doctor",
        `<form id="fcEscForm"><div class="form-group"><label class="form-label">Escalation Summary for Doctor</label><textarea class="form-control" id="fcEscTxt" rows="3" required placeholder="Explain why doctor review is needed"></textarea></div><button class="btn btn-coral" style="width:100%;">Escalate to Attending Doctor</button></form>`
      );
      document.getElementById("fcEscForm").onsubmit = async (e) => {
        e.preventDefault();
        await apiRequest(`/nurse/family-contact/${b.dataset.id}`, {
          method: "PATCH",
          body: JSON.stringify({ escalateToDoctor: true, escalationNotes: document.getElementById("fcEscTxt").value.trim() })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Escalated to attending doctor", "warning");
        renderFamilyCommunication(container);
      };
    };
  });
}

async function renderDoctorCoordination(container) {
  const data = await fetchOverview();
  const patients = data.patients || [];
  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:6px;">Doctor Coordination Directory</h2>
      <p class="card-subtitle" style="margin-bottom:16px;">Send updates or escalate clinical observations to attending doctors</p>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Patient</th><th>Attending Doctor</th><th>Specialty</th><th>Actions</th></tr></thead>
          <tbody>
            ${patients
              .map(
                (p) => `
              <tr>
                <td><strong>${escapeHtml(p.name)}</strong></td>
                <td>${escapeHtml(p.primaryDoctorId?.name || "Unassigned")}</td>
                <td>${escapeHtml(p.primaryDoctorId?.specialty || "—")}</td>
                <td>
                  <div style="display:flex; gap:8px;">
                    <button class="btn btn-sm btn-secondary dc-checkin-btn" data-pid="${p._id}">Send Check-in Update</button>
                    ${p.primaryDoctorId ? `<button class="btn btn-sm btn-primary dc-msg-btn" data-pid="${p._id}">Message Doctor</button>` : ""}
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

  container.querySelectorAll(".dc-checkin-btn").forEach((b) => {
    b.onclick = () => openStructuredCheckInModal(b.dataset.pid, () => showToast("Doctor notified via check-in"));
  });

  container.querySelectorAll(".dc-msg-btn").forEach((b) => {
    b.onclick = async () => {
      await apiRequest("/messages/conversations", {
        method: "POST",
        body: JSON.stringify({ patientId: b.dataset.pid, channelType: "NURSE_DOCTOR" })
      });
      switchNav("messages");
    };
  });
}

async function renderAlerts(container) {
  const [ov, emRes] = await Promise.all([fetchOverview(), apiRequest("/emergencies")]);
  const missed = ov.missedDoseAlerts || [];
  const emergencies = emRes.data || [];

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <h2 class="card-title" style="margin-bottom:12px;">Emergency Assistance Alerts (${emergencies.length})</h2>
      ${
        emergencies.length
          ? emergencies
              .map(
                (em) => `
            <div style="border:1px solid var(--border-color); border-left:4px solid var(--brand-coral); border-radius:10px; padding:16px; margin-bottom:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div>
                  <strong>${escapeHtml(em.patientId?.name || "Patient")}</strong> — ${escapeHtml(em.reason)}
                  <div style="font-size:12px; color:var(--text-muted);">Phone: ${escapeHtml(em.patientId?.phone || "—")} • ${formatDateTime(em.createdAt)}</div>
                </div>
                ${renderStatusBadge(em.status)}
              </div>
              <div style="display:flex; gap:8px; margin-top:12px; flex-wrap:wrap;">
                ${em.status === "Requested" ? `<button class="btn btn-sm btn-primary em-upd" data-id="${em._id}" data-st="Acknowledged">Acknowledge</button>` : ""}
                ${em.status !== "Resolved" ? `<button class="btn btn-sm btn-secondary em-upd" data-id="${em._id}" data-st="Contact Attempted">Log Contact Attempt</button><button class="btn btn-sm btn-coral em-upd" data-id="${em._id}" data-st="Escalated">Escalate</button><button class="btn btn-sm btn-outline em-upd" data-id="${em._id}" data-st="Resolved">Resolve</button>` : ""}
              </div>
            </div>`
              )
              .join("")
          : renderEmptyState("No emergency alerts")
      }
    </div>

    <div class="card">
      <h2 class="card-title" style="margin-bottom:12px;">Missed Medication Alerts (${missed.length})</h2>
      ${
        missed.length
          ? missed
              .map(
                (t) => `
            <div style="padding:14px; border:1px solid var(--border-color); border-left:4px solid var(--brand-coral); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
              <div>
                <strong>${escapeHtml(t.title)}</strong>
                <div style="font-size:13px; color:var(--text-muted);">${escapeHtml(t.description)}</div>
              </div>
              <div style="display:flex; gap:8px;">
                <button class="btn btn-sm btn-secondary al-open-ws" data-pid="${t.patientId?._id}">Open Patient</button>
                <button class="btn btn-sm btn-primary al-done" data-tid="${t._id}">Resolve</button>
              </div>
            </div>`
              )
              .join("")
          : renderEmptyState("No active missed medication alerts")
      }
    </div>
  `;

  container.querySelectorAll(".em-upd").forEach((b) => {
    b.onclick = () => {
      openModal(
        `Update Emergency Status: ${b.dataset.st}`,
        `<form id="emUpdForm"><div class="form-group"><label class="form-label">Action Note</label><textarea class="form-control" id="emNote" rows="3" required></textarea></div><button class="btn btn-primary" style="width:100%;">Save Status</button></form>`
      );
      document.getElementById("emUpdForm").onsubmit = async (e) => {
        e.preventDefault();
        await apiRequest(`/emergencies/${b.dataset.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: b.dataset.st, note: document.getElementById("emNote").value.trim() })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast(`Emergency marked ${b.dataset.st}`);
        renderAlerts(container);
      };
    };
  });

  container.querySelectorAll(".al-open-ws").forEach((b) => {
    b.onclick = () => openPatientWorkspace(b.dataset.pid);
  });

  container.querySelectorAll(".al-done").forEach((b) => {
    b.onclick = () => openCompleteTaskModal(b.dataset.tid, () => renderAlerts(container));
  });
}

async function renderCareNotes(container) {
  const data = await fetchOverview();
  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">Recent Care Coordination Activity & Notes</h2>
      ${renderTimeline(data.recentUpdates || [])}
    </div>
  `;
}

async function renderMessages(container) {
  const data = await fetchOverview();
  const pid = selectedPatientId || data.patients?.[0]?._id;
  const opts = pid
    ? [
        { label: "Message Patient", payload: { patientId: pid, channelType: "PATIENT_NURSE" } },
        { label: "Message Family", payload: { patientId: pid, channelType: "NURSE_FAMILY" } },
        { label: "Message Doctor", payload: { patientId: pid, channelType: "NURSE_DOCTOR" } }
      ]
    : [];
  await renderMessagingWorkspace(container, authCtx.user, opts);
}
