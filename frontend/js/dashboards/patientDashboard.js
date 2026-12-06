import { apiRequest, openAuthenticatedFile } from "../core/api.js";
import { requireAuth, performLogout } from "../core/auth.js";
import { connectSocket, onSocketEvent } from "../core/socketClient.js";
import {
  confirmDialog,
  escapeHtml,
  formatDate,
  formatDateTime,
  openModal,
  openPrintablePrescription,
  renderAppShell,
  renderEmptyState,
  renderMessagingWorkspace,
  renderNotificationsSection,
  renderProgressRing,
  renderSettingsSection,
  renderSkeletonCards,
  renderStatusBadge,
  renderTimeline,
  showToast
} from "../core/components.js";

let authCtx = null;
let overviewData = null;
let currentSection = "overview";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: "fa-house-medical" },
  { id: "appointments", label: "My Appointments", icon: "fa-calendar-check" },
  { id: "prescriptions", label: "My Prescriptions", icon: "fa-file-prescription" },
  { id: "medications", label: "Medicine Schedule", icon: "fa-pills" },
  { id: "history", label: "Medical History", icon: "fa-notes-medical" },
  { id: "reports", label: "Health Reports", icon: "fa-chart-line" },
  { id: "careteam", label: "My Care Team", icon: "fa-user-group" },
  { id: "messages", label: "Messages", icon: "fa-comments" },
  { id: "notifications", label: "Notifications", icon: "fa-bell" },
  { id: "emergency", label: "Emergency Help", icon: "fa-triangle-exclamation" },
  { id: "settings", label: "Settings", icon: "fa-gear" }
];

document.addEventListener("DOMContentLoaded", async () => {
  authCtx = await requireAuth(["PATIENT"]);
  if (!authCtx) return;

  connectSocket();
  renderAppShell({
    user: authCtx.user,
    roleLabel: "Patient Portal",
    navItems: NAV_ITEMS,
    activeSection: currentSection,
    onNavigate: (sec) => {
      currentSection = sec;
      loadSection(sec);
    }
  });

  onSocketEvent("care_timeline_updated", () => {
    if (currentSection === "overview") loadSection("overview");
  });

  await loadSection("overview");
});

async function loadSection(section) {
  const main = document.getElementById("mainContentArea");
  main.innerHTML = renderSkeletonCards(3);

  try {
    if (section === "overview") await renderOverview(main);
    else if (section === "appointments") await renderAppointments(main);
    else if (section === "prescriptions") await renderPrescriptions(main);
    else if (section === "medications") await renderMedicationSchedule(main);
    else if (section === "history") await renderMedicalHistory(main);
    else if (section === "reports") await renderHealthReports(main);
    else if (section === "careteam") await renderCareTeam(main);
    else if (section === "messages") await renderMessages(main);
    else if (section === "notifications") await renderNotificationsSection(main);
    else if (section === "emergency") await renderEmergencyHelp(main);
    else if (section === "settings") {
      renderSettingsSection(main, {
        user: authCtx.user,
        profile: authCtx.profile,
        onUpdated: (data) => {
          authCtx.user = data.user;
          authCtx.profile = data.profile;
        }
      });
    }
  } catch (err) {
    main.innerHTML = renderEmptyState("Unable to load section", err.message, "fa-circle-exclamation");
    showToast(err.message, "error");
  }
}

async function fetchOverview() {
  const res = await apiRequest("/patients/me/overview");
  overviewData = res.data;
  return overviewData;
}

async function renderOverview(container) {
  const data = await fetchOverview();
  const {
    patient,
    upcomingAppointment,
    todayMedications = [],
    adherence,
    recentPrescriptions = [],
    assignedDoctor,
    assignedNurse,
    familyCaregivers = [],
    recentNotifications = []
  } = data;

  const adherencePct =
    adherence?.adherencePercent !== null && adherence?.adherencePercent !== undefined
      ? `${adherence.adherencePercent}%`
      : "No doses due";

  container.innerHTML = `
    <div class="card" style="background:linear-gradient(135deg, #FFFFFF 0%, #EEF8F6 100%); margin-bottom:24px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
        <div>
          <span class="badge badge-teal">Connected Care • Patient ID #${escapeHtml(String(patient._id).slice(-6).toUpperCase())}</span>
          <h2 style="font-size:26px; font-weight:800; margin-top:8px;">Hello, ${escapeHtml(patient.name)}</h2>
          <p style="color:var(--text-muted); font-size:15px; margin-top:4px;">
            Age ${escapeHtml(patient.age)} • Blood Group <strong>${escapeHtml(patient.bloodGroup)}</strong> •
            Conditions: <strong>${escapeHtml((patient.medicalHistory || []).join(", ") || "Routine wellness")}</strong>
          </p>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button class="btn btn-primary btn-lg" id="ovBookBtn"><i class="fa-solid fa-calendar-plus"></i> Book Appointment</button>
          <button class="btn btn-coral btn-lg" id="ovEmergencyBtn"><i class="fa-solid fa-triangle-exclamation"></i> Emergency Help</button>
        </div>
      </div>
    </div>

    <div class="grid-stats">
      <div class="stat-card">
        <div>
          <div class="stat-label">Medication Adherence (14d)</div>
          <div class="stat-value">${escapeHtml(adherencePct)}</div>
          <div class="stat-meta">${adherence?.takenCount || 0} taken • ${adherence?.missedCount || 0} missed</div>
        </div>
        ${
          adherence?.adherencePercent !== null && adherence?.adherencePercent !== undefined
            ? renderProgressRing(adherence.adherencePercent, { size: 52, stroke: 5, coral: adherence.adherencePercent < 75 })
            : `<div class="stat-icon"><i class="fa-solid fa-pills"></i></div>`
        }
      </div>

      <div class="stat-card">
        <div>
          <div class="stat-label">Upcoming Appointment</div>
          <div class="stat-value" style="font-size:18px;">${upcomingAppointment ? escapeHtml(upcomingAppointment.date) : "None scheduled"}</div>
          <div class="stat-meta">${upcomingAppointment ? `${escapeHtml(upcomingAppointment.time)} • ${escapeHtml(upcomingAppointment.doctorId?.name || "Doctor")}` : "Schedule a consultation anytime"}</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-calendar-check"></i></div>
      </div>

      <div class="stat-card">
        <div>
          <div class="stat-label">Latest Blood Pressure & Sugar</div>
          <div class="stat-value" style="font-size:20px;">${escapeHtml(patient.vitals?.bloodPressure || "120/80")}</div>
          <div class="stat-meta">Sugar: ${escapeHtml(patient.vitals?.bloodSugar || "—")} • HR: ${escapeHtml(patient.vitals?.heartRate || "—")}</div>
        </div>
        <div class="stat-icon"><i class="fa-solid fa-heart-pulse"></i></div>
      </div>

      <div class="stat-card">
        <div>
          <div class="stat-label">Care Team</div>
          <div class="stat-value" style="font-size:16px;">${assignedDoctor ? escapeHtml(assignedDoctor.name) : "Unassigned"}</div>
          <div class="stat-meta">Nurse: ${assignedNurse ? escapeHtml(assignedNurse.name) : "Not assigned"}</div>
        </div>
        <div class="stat-icon ${!assignedNurse ? "coral" : ""}"><i class="fa-solid fa-user-nurse"></i></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Today's Medication Schedule</h3>
            <p class="card-subtitle">Confirm each dose or report a missed dose so your nurse can help</p>
          </div>
          <button class="btn btn-sm btn-secondary" id="ovViewAllMeds">Full Schedule</button>
        </div>
        ${renderMedCards(todayMedications, patient._id)}
      </div>

      <div style="display:flex; flex-direction:column; gap:24px;">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Recent Prescriptions</h3>
            <button class="btn btn-sm btn-outline" id="ovViewRx">View All</button>
          </div>
          ${
            recentPrescriptions.length
              ? recentPrescriptions
                  .slice(0, 3)
                  .map(
                    (rx) => `
                <div style="padding:12px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
                  <div>
                    <strong style="font-size:14px;">${escapeHtml(rx.diagnosis)}</strong>
                    <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(rx.doctorName)} • ${formatDate(rx.prescriptionDate)} • ${(rx.medications || []).length} medicine(s)</div>
                  </div>
                  <button class="btn btn-sm btn-outline ov-print-rx" data-rxid="${rx._id}">View</button>
                </div>`
                  )
                  .join("")
              : renderEmptyState("No prescriptions yet")
          }
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Authorized Care Circle & Alerts</h3>
          </div>
          <div style="font-size:13px; margin-bottom:12px;">
            <strong>Family Caregivers:</strong>
            ${
              familyCaregivers.length
                ? familyCaregivers.map((f) => `${escapeHtml(f.familyUserId?.name)} (${escapeHtml(f.relationship)})`).join(", ")
                : "None linked yet"
            }
          </div>
          ${
            recentNotifications.length
              ? recentNotifications
                  .slice(0, 4)
                  .map(
                    (n) => `
                  <div style="padding:10px 12px; border-radius:8px; background:${n.isRead ? "var(--bg-offwhite)" : "var(--brand-mint-soft)"}; margin-bottom:8px;">
                    <strong style="font-size:13px;">${escapeHtml(n.title)}</strong>
                    <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(n.message)}</div>
                  </div>`
                  )
                  .join("")
              : renderEmptyState("No recent notifications")
          }
        </div>
      </div>
    </div>
  `;

  document.getElementById("ovBookBtn").onclick = () => switchNav("appointments");
  document.getElementById("ovEmergencyBtn").onclick = () => switchNav("emergency");
  document.getElementById("ovViewAllMeds").onclick = () => switchNav("medications");
  document.getElementById("ovViewRx").onclick = () => switchNav("prescriptions");

  bindMedicationCardActions(container, () => renderOverview(container));
  container.querySelectorAll(".ov-print-rx").forEach((b) => {
    b.onclick = () => {
      const rx = recentPrescriptions.find((r) => r._id === b.dataset.rxid);
      if (rx) openPrintablePrescription(rx);
    };
  });
}

function switchNav(sectionId) {
  const btn = document.querySelector(`#sidebarNav .nav-item[data-section="${sectionId}"]`);
  if (btn) btn.click();
}

function renderMedCards(items = [], patientId) {
  if (!items.length) {
    return renderEmptyState("No medications scheduled for today", "Prescribed medicines from your doctor will appear here.");
  }
  return items
    .map(
      (m) => `
      <div style="padding:16px; border:1px solid var(--border-color); border-left:4px solid ${m.status === "Missed" ? "var(--brand-coral)" : "var(--brand-teal)"}; border-radius:10px; margin-bottom:12px; background:var(--bg-white);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
          <div>
            <strong style="font-size:16px;">${escapeHtml(m.name)}</strong>
            <div style="font-size:13px; color:var(--text-muted); margin-top:2px;">
              ${escapeHtml(m.dosage)} • ${escapeHtml(m.frequency)} • Scheduled: <strong>${escapeHtml(m.scheduledTime)}</strong>
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">
              ${escapeHtml(m.timing)} • ${formatDate(m.startDate)} to ${formatDate(m.endDate)}
              ${m.lastLog ? ` • <em>${escapeHtml(m.lastLog.attributionLabel)}</em>` : ""}
            </div>
          </div>
          ${renderStatusBadge(m.status)}
        </div>
        <div class="med-action-row">
          ${
            m.status !== "Taken" && m.status !== "Discontinued"
              ? `<button class="btn btn-primary med-take-btn" data-mid="${m.medicationId}" data-date="${m.scheduledDate}" data-time="${m.scheduledTime}"><i class="fa-solid fa-check"></i> Mark as Taken</button>`
              : ""
          }
          ${
            m.status !== "Missed" && m.status !== "Taken" && m.status !== "Discontinued"
              ? `<button class="btn btn-coral med-miss-btn" data-mid="${m.medicationId}" data-date="${m.scheduledDate}" data-time="${m.scheduledTime}"><i class="fa-solid fa-circle-exclamation"></i> Report Missed Dose</button>`
              : ""
          }
          <button class="btn btn-outline med-info-btn" data-name="${escapeHtml(m.name)}" data-doc="${escapeHtml(m.doctorName)}" data-inst="${escapeHtml(m.specialInstructions || m.timing)}"><i class="fa-solid fa-circle-info"></i> View Instructions</button>
        </div>
      </div>`
    )
    .join("");
}

function bindMedicationCardActions(scopeEl, onSuccess) {
  scopeEl.querySelectorAll(".med-take-btn").forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        await apiRequest(`/medications/${b.dataset.mid}/log`, {
          method: "POST",
          body: JSON.stringify({
            status: "Taken",
            scheduledDate: b.dataset.date,
            scheduledTime: b.dataset.time
          })
        });
        showToast("Medication marked as Taken (Patient confirmed)");
        await onSuccess();
      } catch (err) {
        showToast(err.message, "error");
        b.disabled = false;
      }
    };
  });

  scopeEl.querySelectorAll(".med-miss-btn").forEach((b) => {
    b.onclick = () => {
      openModal(
        "Report Missed Dose",
        `
          <p style="font-size:14px; color:var(--text-muted); margin-bottom:12px;">
            Your assigned care coordinator nurse will be notified to check in with you.
          </p>
          <div class="form-group">
            <label class="form-label">Reason (optional)</label>
            <textarea class="form-control" id="missedDoseNote" rows="3" placeholder="e.g. Felt nauseous, forgot before meal, ran out of stock"></textarea>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:10px;">
            <button type="button" class="btn btn-coral" id="confirmMissedBtn">Report Missed Dose</button>
          </div>
        `
      );
      document.getElementById("confirmMissedBtn").onclick = async () => {
        const notes = document.getElementById("missedDoseNote").value.trim();
        await apiRequest(`/medications/${b.dataset.mid}/log`, {
          method: "POST",
          body: JSON.stringify({
            status: "Missed",
            scheduledDate: b.dataset.date,
            scheduledTime: b.dataset.time,
            notes
          })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Missed dose reported. Your care nurse has been notified.", "warning");
        await onSuccess();
      };
    };
  });

  scopeEl.querySelectorAll(".med-info-btn").forEach((b) => {
    b.onclick = () => {
      openModal(
        `Medication Instructions: ${b.dataset.name}`,
        `
          <div style="font-size:15px; line-height:1.7;">
            <p><strong>Prescribing Doctor:</strong> ${escapeHtml(b.dataset.doc)}</p>
            <p style="margin-top:8px;"><strong>Instructions:</strong> ${escapeHtml(b.dataset.inst || "Take as prescribed with water.")}</p>
          </div>
        `
      );
    };
  });
}

async function renderMedicationSchedule(container) {
  const pid = authCtx.profile._id;
  const [schedRes, histRes] = await Promise.all([
    apiRequest(`/medications/patient/${pid}/schedule`),
    apiRequest(`/medications/patient/${pid}/history`)
  ]);
  const { items = [], adherence, date } = schedRes.data;
  const { logs = [] } = histRes.data;

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Daily Medication Timeline (${escapeHtml(date)})</h2>
          <p class="card-subtitle">14-Day Adherence: <strong>${adherence?.adherencePercent !== null ? `${adherence.adherencePercent}%` : "Pending"}</strong> (${adherence?.takenCount || 0} taken / ${adherence?.totalScheduledPastDoses || 0} scheduled)</p>
        </div>
      </div>
      ${renderMedCards(items, pid)}
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:14px;">Immutable Medication Audit History</h3>
      ${
        logs.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Date & Time</th><th>Medicine</th><th>Status</th><th>Attribution</th><th>Notes</th></tr></thead>
                <tbody>
                  ${logs
                    .map(
                      (l) => `
                    <tr>
                      <td>${escapeHtml(l.scheduledDate)} ${escapeHtml(l.scheduledTime)}</td>
                      <td><strong>${escapeHtml(l.medicationId?.name || "Medication")}</strong></td>
                      <td>${renderStatusBadge(l.status)}</td>
                      <td><span class="badge badge-neutral">${escapeHtml(l.attributionLabel)}</span></td>
                      <td>${escapeHtml(l.notes || "—")}</td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : renderEmptyState("No medication logs recorded yet")
      }
    </div>
  `;
  bindMedicationCardActions(container, () => renderMedicationSchedule(container));
}

async function renderAppointments(container) {
  const [apptsRes, docsRes] = await Promise.all([
    apiRequest("/appointments"),
    apiRequest("/doctors")
  ]);
  const appointments = apptsRes.data || [];
  const doctors = docsRes.data || [];
  const specialties = ["All", ...new Set(doctors.map((d) => d.specialty).filter(Boolean))];
  let activeSpec = "All";

  function renderView() {
    const filteredDocs =
      activeSpec === "All"
        ? doctors
        : doctors.filter((d) => d.specialty?.toLowerCase().includes(activeSpec.toLowerCase()));

    container.innerHTML = `
      <div class="card" style="margin-bottom:24px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Book a Specialist Appointment</h2>
            <p class="card-subtitle">Filter by specialization, view doctor profile and live available slots</p>
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px;">
          ${specialties
            .map(
              (s) =>
                `<button type="button" class="btn btn-sm ${s === activeSpec ? "btn-primary" : "btn-outline"} spec-filter-btn" data-spec="${escapeHtml(s)}">${escapeHtml(s)}</button>`
            )
            .join("")}
        </div>
        <div class="grid-3">
          ${filteredDocs
            .map(
              (d) => `
            <div style="border:1px solid var(--border-color); border-radius:12px; padding:16px; display:flex; flex-direction:column; justify-content:space-between; gap:12px;">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:start;">
                  <strong style="font-size:16px;">${escapeHtml(d.name)}</strong>
                  <span class="badge badge-teal">₹${escapeHtml(d.consultationFee)}</span>
                </div>
                <div style="color:var(--brand-teal); font-size:13px; font-weight:600; margin-top:2px;">${escapeHtml(d.specialty)}</div>
                <div style="font-size:12px; color:var(--text-muted); margin-top:6px;">
                  ${escapeHtml(d.qualification || "")} • ${escapeHtml(d.experience || "")}<br>
                  <i class="fa-solid fa-location-dot"></i> ${escapeHtml(d.address || "Clinic")}<br>
                  <i class="fa-regular fa-clock"></i> ${escapeHtml(d.availableHours || "09:00 AM - 05:00 PM")}
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm book-doc-btn" data-did="${d._id}">View Slots & Book</button>
            </div>`
            )
            .join("")}
        </div>
      </div>

      <div class="card">
        <h2 class="card-title" style="margin-bottom:14px;">My Appointments & History</h2>
        ${
          appointments.length
            ? `<div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Doctor</th><th>Date & Time</th><th>Type</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    ${appointments
                      .map(
                        (a) => `
                      <tr>
                        <td><strong>${escapeHtml(a.doctorId?.name || "Doctor")}</strong><br><small style="color:var(--text-muted);">${escapeHtml(a.doctorId?.specialty || "")}</small></td>
                        <td>${escapeHtml(a.date)}<br><small>${escapeHtml(a.time)}</small></td>
                        <td>${escapeHtml(a.type)}</td>
                        <td>
                          ${escapeHtml(a.reason)}
                          ${a.rejectionReason ? `<div style="font-size:12px; color:#B91C1C;">Reason: ${escapeHtml(a.rejectionReason)}</div>` : ""}
                          ${a.consultationNotes ? `<div style="font-size:12px; color:var(--brand-teal);">Notes: ${escapeHtml(a.consultationNotes)}</div>` : ""}
                        </td>
                        <td>${renderStatusBadge(a.status)}</td>
                        <td>
                          ${
                            ["Pending", "Approved", "Rescheduled"].includes(a.status)
                              ? `<button type="button" class="btn btn-danger-outline btn-sm cancel-appt-btn" data-aid="${a._id}">Cancel</button>`
                              : "—"
                          }
                        </td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : renderEmptyState("No appointments booked yet")
        }
      </div>
    `;

    container.querySelectorAll(".spec-filter-btn").forEach((b) => {
      b.onclick = () => {
        activeSpec = b.dataset.spec;
        renderView();
      };
    });

    container.querySelectorAll(".book-doc-btn").forEach((b) => {
      b.onclick = () => openBookingModal(b.dataset.did);
    });

    container.querySelectorAll(".cancel-appt-btn").forEach((b) => {
      b.onclick = async () => {
        const ok = await confirmDialog({
          title: "Cancel Appointment",
          message: "Are you sure you want to cancel this appointment?",
          confirmLabel: "Yes, Cancel",
          coral: true
        });
        if (!ok) return;
        await apiRequest(`/appointments/${b.dataset.aid}/cancel`, {
          method: "POST",
          body: JSON.stringify({ reason: "Cancelled by patient via portal" })
        });
        showToast("Appointment cancelled");
        renderAppointments(container);
      };
    });
  }

  async function openBookingModal(doctorId) {
    const today = new Date().toISOString().slice(0, 10);
    const docRes = await apiRequest(`/doctors/${doctorId}?date=${today}`);
    const { doctor, bookedSlots = [] } = docRes.data;
    const allSlots = doctor.availableSlots || ["09:30 AM", "10:00 AM", "11:30 AM", "02:00 PM", "04:30 PM"];

    openModal(
      `Book with ${doctor.name}`,
      `
        <p style="font-size:13px; color:var(--text-muted); margin-bottom:14px;">
          ${escapeHtml(doctor.specialty)} • Fee: <strong>₹${escapeHtml(doctor.consultationFee)}</strong> • ${escapeHtml(doctor.address || "")}
        </p>
        <form id="modalBookForm">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Date</label>
              <input type="date" class="form-control" id="bkDate" min="${today}" value="${today}" required>
            </div>
            <div class="form-group">
              <label class="form-label">Available Slot</label>
              <select class="form-control" id="bkTime" required>
                ${allSlots
                  .map(
                    (s) =>
                      `<option value="${escapeHtml(s)}" ${bookedSlots.includes(s) ? "disabled" : ""}>${escapeHtml(s)} ${bookedSlots.includes(s) ? "(Booked)" : ""}</option>`
                  )
                  .join("")}
              </select>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Consultation Mode</label>
            <select class="form-control" id="bkType">
              <option value="In-Person">In-Person Clinic Visit</option>
              <option value="Online Video">Online Video Consultation</option>
              <option value="Follow-Up">Follow-Up Review</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Reason / Symptoms</label>
            <textarea class="form-control" id="bkReason" rows="3" required placeholder="Describe symptoms or purpose of visit"></textarea>
          </div>
          <button type="submit" class="btn btn-primary btn-lg" style="width:100%;">Confirm Appointment Request</button>
        </form>
      `
    );

    document.getElementById("bkDate").onchange = async (e) => {
      const r = await apiRequest(`/doctors/${doctorId}?date=${e.target.value}`);
      const taken = r.data.bookedSlots || [];
      document.getElementById("bkTime").innerHTML = allSlots
        .map(
          (s) =>
            `<option value="${escapeHtml(s)}" ${taken.includes(s) ? "disabled" : ""}>${escapeHtml(s)} ${taken.includes(s) ? "(Booked)" : ""}</option>`
        )
        .join("");
    };

    document.getElementById("modalBookForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiRequest("/appointments", {
          method: "POST",
          body: JSON.stringify({
            doctorId,
            date: document.getElementById("bkDate").value,
            time: document.getElementById("bkTime").value,
            type: document.getElementById("bkType").value,
            reason: document.getElementById("bkReason").value.trim()
          })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Appointment request sent to doctor");
        renderAppointments(container);
      } catch (err) {
        showToast(err.message, "error");
      }
    };
  }

  renderView();
}

async function renderPrescriptions(container) {
  const pid = authCtx.profile._id;
  const [rxRes, recRes] = await Promise.all([
    apiRequest(`/prescriptions/patient/${pid}`),
    apiRequest(`/medical-records/patient/${pid}?category=PRESCRIPTION_UPLOAD`)
  ]);
  const prescriptions = rxRes.data || [];
  const uploadedRx = recRes.data || [];

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Upload Prescription Image / Scan</h2>
          <p class="card-subtitle">Securely store paper prescriptions (PDF, JPG, PNG up to 10MB) for your care team</p>
        </div>
      </div>
      <form id="uploadRxForm" style="display:flex; flex-wrap:wrap; gap:12px; align-items:end;">
        <div class="form-group" style="flex:1; min-width:200px; margin-bottom:0;">
          <label class="form-label">Title</label>
          <input class="form-control" id="rxUpTitle" placeholder="e.g. Dr. Sharma Clinic Prescription" required>
        </div>
        <div class="form-group" style="flex:1; min-width:220px; margin-bottom:0;">
          <label class="form-label">File (PDF, PNG, JPG)</label>
          <input type="file" class="form-control" id="rxUpFile" accept=".pdf,.png,.jpg,.jpeg" required>
        </div>
        <button type="submit" class="btn btn-primary">Upload Document</button>
      </form>
      ${
        uploadedRx.length
          ? `<div style="margin-top:16px; display:flex; flex-wrap:wrap; gap:10px;">
              ${uploadedRx
                .map(
                  (r) =>
                    `<button type="button" class="btn btn-sm btn-outline dl-rec-btn" data-rid="${r._id}" data-fn="${escapeHtml(r.originalFilename)}"><i class="fa-solid fa-file-medical"></i> ${escapeHtml(r.title)} (${formatDate(r.recordDate)})</button>`
                )
                .join("")}
            </div>`
          : ""
      }
    </div>

    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">Doctor-Issued Digital Prescriptions</h2>
      ${
        prescriptions.length
          ? prescriptions
              .map(
                (rx) => `
            <div style="border:1px solid var(--border-color); border-radius:12px; padding:18px; margin-bottom:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
                <div>
                  <strong style="font-size:16px; color:var(--brand-teal);">${escapeHtml(rx.diagnosis)}</strong>
                  <div style="font-size:13px; color:var(--text-muted);">${escapeHtml(rx.doctorName)} • Prescribed: ${formatDate(rx.prescriptionDate)} ${rx.followUpDate ? `• Follow-up: ${formatDate(rx.followUpDate)}` : ""}</div>
                </div>
                <button type="button" class="btn btn-secondary btn-sm print-rx-btn" data-rxid="${rx._id}"><i class="fa-solid fa-print"></i> Printable View</button>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Instructions</th></tr></thead>
                  <tbody>
                    ${(rx.medications || [])
                      .map(
                        (m) => `
                      <tr>
                        <td><strong>${escapeHtml(m.name)}</strong></td>
                        <td>${escapeHtml(m.dosage)}</td>
                        <td>${escapeHtml(m.frequency)}</td>
                        <td>${escapeHtml(m.duration || `${m.durationDays} days`)}</td>
                        <td>${escapeHtml(m.instructions || m.timing || "—")}</td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>
              ${rx.notes ? `<div style="margin-top:10px; font-size:13px; color:var(--text-dark); background:var(--bg-offwhite); padding:10px; border-radius:6px;"><strong>Doctor's Instructions:</strong> ${escapeHtml(rx.notes)}</div>` : ""}
            </div>`
              )
              .join("")
          : renderEmptyState("No digital prescriptions yet")
      }
    </div>
  `;

  document.getElementById("uploadRxForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append("title", document.getElementById("rxUpTitle").value.trim());
    fd.append("file", document.getElementById("rxUpFile").files[0]);
    try {
      await apiRequest("/prescriptions/upload", { method: "POST", body: fd });
      showToast("Prescription uploaded securely");
      renderPrescriptions(container);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  container.querySelectorAll(".print-rx-btn").forEach((b) => {
    b.onclick = () => {
      const rx = prescriptions.find((r) => r._id === b.dataset.rxid);
      if (rx) openPrintablePrescription(rx);
    };
  });

  container.querySelectorAll(".dl-rec-btn").forEach((b) => {
    b.onclick = () =>
      openAuthenticatedFile(`/medical-records/${b.dataset.rid}/file`, b.dataset.fn).catch((err) =>
        showToast(err.message, "error")
      );
  });
}

async function renderMedicalHistory(container) {
  const pid = authCtx.profile._id;
  const [detailRes, recRes] = await Promise.all([
    apiRequest(`/patients/${pid}`),
    apiRequest(`/medical-records/patient/${pid}`)
  ]);
  const { patient, appointments = [] } = detailRes.data;
  const records = recRes.data || [];

  container.innerHTML = `
    <div class="grid-2" style="margin-bottom:24px;">
      <div class="card">
        <h2 class="card-title" style="margin-bottom:14px;">Health Profile, Allergies & Conditions</h2>
        <form id="medProfileForm">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Blood Group</label>
              <select class="form-control" id="mhBlood">
                ${["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
                  .map((bg) => `<option value="${bg}" ${patient.bloodGroup === bg ? "selected" : ""}>${bg}</option>`)
                  .join("")}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Emergency Contact Phone</label>
              <input class="form-control" id="mhEmergPhone" value="${escapeHtml(patient.emergencyContact?.phone || "")}">
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Allergies (comma separated)</label>
            <input class="form-control" id="mhAllergies" value="${escapeHtml((patient.allergies || []).join(", "))}">
          </div>
          <div class="form-group">
            <label class="form-label">Existing Conditions / Medical History (comma separated)</label>
            <input class="form-control" id="mhConditions" value="${escapeHtml((patient.medicalHistory || []).join(", "))}">
          </div>
          <div class="form-group">
            <label class="form-label">Important Health Information</label>
            <textarea class="form-control" id="mhNotes" rows="3">${escapeHtml(patient.importantHealthInfo || "")}</textarea>
          </div>
          <button type="submit" class="btn btn-primary">Save Health Information</button>
        </form>
      </div>

      <div class="card">
        <h2 class="card-title" style="margin-bottom:14px;">Log Daily Health Vitals</h2>
        <form id="vitalsLogForm">
          <div class="form-grid">
            <div class="form-group"><label class="form-label">Blood Pressure</label><input class="form-control" id="vitBp" value="${escapeHtml(patient.vitals?.bloodPressure || "")}" required></div>
            <div class="form-group"><label class="form-label">Blood Sugar</label><input class="form-control" id="vitSugar" value="${escapeHtml(patient.vitals?.bloodSugar || "")}" required></div>
            <div class="form-group"><label class="form-label">Heart Rate</label><input class="form-control" id="vitHr" value="${escapeHtml(patient.vitals?.heartRate || "")}" required></div>
            <div class="form-group"><label class="form-label">Weight</label><input class="form-control" id="vitWeight" value="${escapeHtml(patient.vitals?.weight || "")}" required></div>
          </div>
          <button type="submit" class="btn btn-secondary">Record Vitals</button>
        </form>
        <div style="margin-top:20px;">
          <h4 style="font-size:13px; margin-bottom:8px;">Previous Consultations</h4>
          ${
            appointments.filter((a) => a.status === "Completed").length
              ? appointments
                  .filter((a) => a.status === "Completed")
                  .slice(0, 4)
                  .map(
                    (a) =>
                      `<div style="font-size:13px; padding:8px 0; border-bottom:1px solid var(--border-color);"><strong>${escapeHtml(a.doctorId?.name || "Doctor")}</strong> (${escapeHtml(a.date)}) — ${escapeHtml(a.consultationNotes || a.reason)}</div>`
                  )
                  .join("")
              : `<div style="font-size:13px; color:var(--text-muted);">No completed consultations yet.</div>`
          }
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Uploaded Laboratory Reports & Documents</h2>
          <p class="card-subtitle">Private encrypted storage — accessible only to you and your authorized care team</p>
        </div>
      </div>
      <form id="uploadLabForm" style="display:grid; grid-template-columns:1fr 1fr 1fr auto; gap:12px; align-items:end; margin-bottom:20px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Document Type</label>
          <select class="form-control" id="recCat">
            <option value="LAB_REPORT">Laboratory Report</option>
            <option value="MEDICAL_CERTIFICATE">Medical Certificate</option>
            <option value="CONSULTATION_RECORD">Consultation Record</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Title</label>
          <input class="form-control" id="recTitle" placeholder="e.g. HbA1c Lab Report" required>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">File (PDF, JPG, PNG)</label>
          <input type="file" class="form-control" id="recFile" accept=".pdf,.jpg,.jpeg,.png" required>
        </div>
        <button type="submit" class="btn btn-primary">Upload</button>
      </form>

      ${
        records.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Date</th><th>Category</th><th>Title</th><th>Uploaded By</th><th>File</th></tr></thead>
                <tbody>
                  ${records
                    .map(
                      (r) => `
                    <tr>
                      <td>${formatDate(r.recordDate)}</td>
                      <td><span class="badge badge-neutral">${escapeHtml(r.category.replace(/_/g, " "))}</span></td>
                      <td><strong>${escapeHtml(r.title)}</strong>${r.description ? `<br><small style="color:var(--text-muted);">${escapeHtml(r.description)}</small>` : ""}</td>
                      <td>${escapeHtml(r.uploadedByRole)}</td>
                      <td>${r.storedFilename ? `<button type="button" class="btn btn-sm btn-outline dl-lab-btn" data-rid="${r._id}" data-fn="${escapeHtml(r.originalFilename)}"><i class="fa-solid fa-download"></i> View</button>` : "Metadata only"}</td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : renderEmptyState("No laboratory reports uploaded yet")
      }
    </div>
  `;

  document.getElementById("medProfileForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/patients/${pid}/medical-profile`, {
        method: "PUT",
        body: JSON.stringify({
          bloodGroup: document.getElementById("mhBlood").value,
          allergies: document.getElementById("mhAllergies").value.split(",").map((s) => s.trim()).filter(Boolean),
          medicalHistory: document.getElementById("mhConditions").value.split(",").map((s) => s.trim()).filter(Boolean),
          importantHealthInfo: document.getElementById("mhNotes").value.trim(),
          emergencyContact: {
            ...patient.emergencyContact,
            phone: document.getElementById("mhEmergPhone").value.trim()
          }
        })
      });
      showToast("Medical history updated");
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  document.getElementById("vitalsLogForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/patients/${pid}/vitals`, {
        method: "POST",
        body: JSON.stringify({
          bloodPressure: document.getElementById("vitBp").value.trim(),
          bloodSugar: document.getElementById("vitSugar").value.trim(),
          heartRate: document.getElementById("vitHr").value.trim(),
          weight: document.getElementById("vitWeight").value.trim()
        })
      });
      showToast("Vitals logged and shared with your care team");
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  document.getElementById("uploadLabForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append("category", document.getElementById("recCat").value);
    fd.append("title", document.getElementById("recTitle").value.trim());
    fd.append("file", document.getElementById("recFile").files[0]);
    try {
      await apiRequest("/medical-records", { method: "POST", body: fd });
      showToast("Document uploaded securely");
      renderMedicalHistory(container);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  container.querySelectorAll(".dl-lab-btn").forEach((b) => {
    b.onclick = () =>
      openAuthenticatedFile(`/medical-records/${b.dataset.rid}/file`, b.dataset.fn).catch((err) =>
        showToast(err.message, "error")
      );
  });
}

async function renderHealthReports(container) {
  const pid = authCtx.profile._id;
  const [anaRes, timelineRes] = await Promise.all([
    apiRequest("/analytics/role"),
    apiRequest(`/care/timeline/${pid}?limit=20`)
  ]);
  const { adherence, appointmentBreakdown = [], recordCount = 0 } = anaRes.data;
  const timeline = timelineRes.data || [];

  container.innerHTML = `
    <div class="grid-2" style="margin-bottom:24px;">
      <div class="card">
        <h2 class="card-title">14-Day Medication Adherence</h2>
        <p class="card-subtitle" style="margin-bottom:16px;">Calculated directly from your scheduled doses</p>
        <div style="height:240px;"><canvas id="patientAdherenceChart"></canvas></div>
      </div>
      <div class="card">
        <h2 class="card-title">Health Activity Summary</h2>
        <div class="grid-stats" style="margin-top:16px; margin-bottom:0;">
          <div class="stat-card"><div><div class="stat-label">Taken Doses</div><div class="stat-value">${adherence?.takenCount || 0}</div></div></div>
          <div class="stat-card"><div><div class="stat-label">Missed Doses</div><div class="stat-value" style="color:var(--brand-coral-dark);">${adherence?.missedCount || 0}</div></div></div>
          <div class="stat-card"><div><div class="stat-label">Uploaded Records</div><div class="stat-value">${recordCount}</div></div></div>
          <div class="stat-card"><div><div class="stat-label">Appointments</div><div class="stat-value">${appointmentBreakdown.reduce((s, x) => s + x.count, 0)}</div></div></div>
        </div>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title" style="margin-bottom:14px;">Unified Care Coordination Timeline</h2>
      ${renderTimeline(timeline)}
    </div>
  `;

  if (window.Chart) {
    new window.Chart(document.getElementById("patientAdherenceChart").getContext("2d"), {
      type: "doughnut",
      data: {
        labels: ["Taken", "Missed", "Skipped"],
        datasets: [
          {
            data: [adherence?.takenCount || 0, adherence?.missedCount || 0, adherence?.skippedCount || 0],
            backgroundColor: ["#147D78", "#F08A5D", "#DCEFEB"]
          }
        ]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }
}

async function renderCareTeam(container) {
  const [ov, famRes] = await Promise.all([
    fetchOverview(),
    apiRequest("/family/my-links")
  ]);
  const { assignedDoctor, assignedNurse } = ov;
  const familyLinks = famRes.data || [];

  container.innerHTML = `
    <div class="grid-2" style="margin-bottom:24px;">
      <div class="card">
        <h3 class="card-title">Attending Doctor</h3>
        ${
          assignedDoctor
            ? `<div style="margin-top:12px;">
                <strong style="font-size:18px; color:var(--brand-teal);">${escapeHtml(assignedDoctor.name)}</strong>
                <div style="font-size:14px; color:var(--text-muted);">${escapeHtml(assignedDoctor.specialty)}</div>
                <div style="font-size:13px; margin-top:8px;">Phone: ${escapeHtml(assignedDoctor.phone || "—")}<br>Clinic: ${escapeHtml(assignedDoctor.address || "—")}</div>
              </div>`
            : renderEmptyState("No primary doctor assigned yet")
        }
      </div>
      <div class="card">
        <h3 class="card-title">Assigned Nurse / Care Coordinator</h3>
        ${
          assignedNurse
            ? `<div style="margin-top:12px;">
                <strong style="font-size:18px; color:var(--brand-teal);">${escapeHtml(assignedNurse.name)}</strong>
                <div style="font-size:14px; color:var(--text-muted);">${escapeHtml(assignedNurse.department)}</div>
                <div style="font-size:13px; margin-top:8px;">Shift: ${escapeHtml(assignedNurse.shift || "—")}<br>Phone: ${escapeHtml(assignedNurse.phone || "—")}</div>
              </div>`
            : renderEmptyState("No nurse assigned yet", "An administrator can assign a care coordinator to you.")
        }
      </div>
    </div>

    <div class="card" style="margin-bottom:24px;">
      <h3 class="card-title" style="margin-bottom:8px;">Authorize a Family Member / Caregiver</h3>
      <p class="card-subtitle" style="margin-bottom:16px;">You control exactly what your family caregivers can view, and can revoke access anytime.</p>
      <form id="grantFamilyForm" style="display:grid; grid-template-columns:1fr 1fr auto; gap:12px; align-items:end;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Caregiver Email</label>
          <input type="email" class="form-control" id="famEmail" placeholder="ananya@example.com" required>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Relationship</label>
          <input type="text" class="form-control" id="famRel" placeholder="Daughter / Son / Spouse" required>
        </div>
        <button type="submit" class="btn btn-primary">Grant Consent</button>
      </form>
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:14px;">Family Caregiver Access & Consent Controls</h3>
      ${
        familyLinks.length
          ? familyLinks
              .map(
                (l) => `
            <div style="border:1px solid var(--border-color); border-radius:10px; padding:16px; margin-bottom:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                  <strong>${escapeHtml(l.familyUserId?.name || "Family Member")}</strong> (${escapeHtml(l.relationship)})
                  <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(l.familyUserId?.email || "")}</div>
                </div>
                <div style="display:flex; gap:8px; align-items:center;">
                  ${renderStatusBadge(l.consentStatus)}
                  ${
                    l.consentStatus !== "REVOKED"
                      ? `<button type="button" class="btn btn-danger-outline btn-sm revoke-fam-btn" data-id="${l._id}">Revoke Access</button>`
                      : `<button type="button" class="btn btn-secondary btn-sm approve-fam-btn" data-id="${l._id}">Re-enable</button>`
                  }
                </div>
              </div>
              <div style="display:flex; flex-wrap:wrap; gap:14px; margin-top:12px; font-size:13px;" data-perms-for="${l._id}">
                ${[
                  ["medicalHistory", "Medical History"],
                  ["prescriptions", "Prescriptions"],
                  ["medications", "Medications"],
                  ["appointments", "Appointments"],
                  ["careUpdates", "Care Updates"],
                  ["emergencyContacts", "Emergency Contacts"]
                ]
                  .map(
                    ([key, label]) => `
                  <label style="display:flex; gap:6px; align-items:center;">
                    <input type="checkbox" class="fam-perm-chk" data-id="${l._id}" data-key="${key}" ${l.permissions?.[key] ? "checked" : ""}>
                    ${label}
                  </label>`
                  )
                  .join("")}
              </div>
            </div>`
              )
              .join("")
          : renderEmptyState("No family caregivers linked")
      }
    </div>
  `;

  document.getElementById("grantFamilyForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiRequest("/family/grant", {
        method: "POST",
        body: JSON.stringify({
          familyEmail: document.getElementById("famEmail").value.trim(),
          relationship: document.getElementById("famRel").value.trim(),
          isEmergencyContact: true
        })
      });
      showToast("Family caregiver access granted");
      renderCareTeam(container);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  container.querySelectorAll(".fam-perm-chk").forEach((chk) => {
    chk.onchange = async () => {
      const id = chk.dataset.id;
      const permissions = {};
      container.querySelectorAll(`.fam-perm-chk[data-id="${id}"]`).forEach((c) => {
        permissions[c.dataset.key] = c.checked;
      });
      await apiRequest(`/family/${id}/permissions`, {
        method: "PATCH",
        body: JSON.stringify({ permissions })
      });
      showToast("Caregiver visibility permissions updated");
    };
  });

  container.querySelectorAll(".revoke-fam-btn").forEach((b) => {
    b.onclick = async () => {
      const ok = await confirmDialog({
        title: "Revoke Caregiver Access",
        message: "This family member will immediately lose access to your medical information.",
        confirmLabel: "Revoke Access",
        coral: true
      });
      if (!ok) return;
      await apiRequest(`/family/${b.dataset.id}/revoke`, { method: "POST", body: JSON.stringify({}) });
      showToast("Family access revoked", "warning");
      renderCareTeam(container);
    };
  });

  container.querySelectorAll(".approve-fam-btn").forEach((b) => {
    b.onclick = async () => {
      await apiRequest(`/family/${b.dataset.id}/permissions`, {
        method: "PATCH",
        body: JSON.stringify({ consentStatus: "ACTIVE" })
      });
      showToast("Caregiver access re-enabled");
      renderCareTeam(container);
    };
  });
}

async function renderMessages(container) {
  await renderMessagingWorkspace(container, authCtx.user, [
    { label: "Message My Doctor", payload: { channelType: "PATIENT_DOCTOR" } },
    { label: "Message My Nurse", payload: { channelType: "PATIENT_NURSE" } },
    { label: "Open Care Team Channel", payload: { channelType: "CARE_TEAM" } }
  ]);
}

async function renderEmergencyHelp(container) {
  const res = await apiRequest("/emergencies");
  const emergencies = res.data || [];

  container.innerHTML = `
    <div class="card" style="border:1px solid #F5C2C2; background:#FFF9F7; margin-bottom:24px;">
      <div style="display:flex; gap:16px; align-items:flex-start; flex-wrap:wrap;">
        <div style="width:48px; height:48px; border-radius:12px; background:var(--brand-coral); color:#fff; display:grid; place-items:center; font-size:22px; flex-shrink:0;">
          <i class="fa-solid fa-kit-medical"></i>
        </div>
        <div style="flex:1;">
          <h2 class="card-title" style="color:#B91C1C;">Emergency Assistance</h2>
          <p style="font-size:14px; color:var(--text-dark); margin-top:4px;">
            <strong>Important:</strong> For immediate life-threatening emergencies (chest pain, difficulty breathing, unconsciousness),
            <strong>call local emergency services immediately: 108 or 112</strong>. MediBridge is a care coordination alert and does not replace emergency dispatch.
          </p>
          <div style="display:flex; gap:12px; flex-wrap:wrap; margin-top:14px;">
            <a href="tel:108" class="btn btn-outline"><i class="fa-solid fa-phone"></i> Call 108 Ambulance</a>
            <a href="tel:112" class="btn btn-outline"><i class="fa-solid fa-phone"></i> Call 112 Emergency</a>
            <button type="button" class="btn btn-coral btn-lg" id="btnTriggerEmergency"><i class="fa-solid fa-bell"></i> Alert My Care Team Now</button>
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:14px;">My Emergency Assistance Requests</h3>
      ${
        emergencies.length
          ? emergencies
              .map(
                (em) => `
            <div style="border:1px solid var(--border-color); border-radius:10px; padding:16px; margin-bottom:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <strong>${escapeHtml(em.reason)}</strong>
                ${renderStatusBadge(em.status)}
              </div>
              <div style="font-size:13px; color:var(--text-muted); margin-top:4px;">
                Severity: ${escapeHtml(em.severity)} • Requested: ${formatDateTime(em.createdAt)}
              </div>
              <div style="margin-top:10px; font-size:12px; background:var(--bg-offwhite); padding:10px; border-radius:6px;">
                ${(em.actionHistory || [])
                  .map((h) => `<div>• <strong>${escapeHtml(h.status)}</strong> by ${escapeHtml(h.actorName)} (${formatDateTime(h.timestamp)}): ${escapeHtml(h.note)}</div>`)
                  .join("")}
              </div>
            </div>`
              )
              .join("")
          : renderEmptyState("No emergency assistance requests recorded")
      }
    </div>
  `;

  document.getElementById("btnTriggerEmergency").onclick = () => {
    openModal(
      "Confirm Care Team Emergency Alert",
      `
        <p style="font-size:14px; color:var(--text-dark); margin-bottom:14px;">
          This will create a high-priority alert for your assigned nurse, doctor, and consented emergency contacts.
          If this is life-threatening, please call <strong>108</strong> or <strong>112</strong> directly.
        </p>
        <form id="emSubmitForm">
          <div class="form-group">
            <label class="form-label">Severity</label>
            <select class="form-control" id="emSeverity">
              <option value="HIGH">High Priority (Urgent Care Assistance)</option>
              <option value="CRITICAL">Critical (Immediate Escalation)</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">What happened?</label>
            <input class="form-control" id="emReason" required placeholder="e.g. Sudden dizziness and high blood pressure">
          </div>
          <div class="form-group">
            <label class="form-label">Current Symptoms</label>
            <textarea class="form-control" id="emSymptoms" rows="2" placeholder="Describe how you feel"></textarea>
          </div>
          <button type="submit" class="btn btn-coral btn-lg" style="width:100%;">Confirm & Send Care Team Alert</button>
        </form>
      `
    );

    document.getElementById("emSubmitForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await apiRequest("/emergencies", {
          method: "POST",
          body: JSON.stringify({
            severity: document.getElementById("emSeverity").value,
            reason: document.getElementById("emReason").value.trim(),
            symptoms: document.getElementById("emSymptoms").value.trim()
          })
        });
        document.getElementById("mbGlobalModal").classList.remove("open");
        showToast("Emergency request sent to your care team", "warning");
        renderEmergencyHelp(container);
      } catch (err) {
        showToast(err.message, "error");
      }
    };
  };
}
