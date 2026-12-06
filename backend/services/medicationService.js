const Medication = require("../models/Medication");
const MedicationLog = require("../models/MedicationLog");
const CareTask = require("../models/CareTask");
const CarePlan = require("../models/CarePlan");
const Patient = require("../models/Patient");
const { emitCareTimelineEvent } = require("./careCoordinationService");

function parseFrequencyToTimes(frequency = "") {
  const lower = String(frequency).toLowerCase();
  if (lower.includes("1-1-1") || lower.includes("thrice") || lower.includes("three times")) {
    return ["08:00", "14:00", "20:00"];
  }
  if (lower.includes("1-0-1") || lower.includes("twice") || lower.includes("two times") || lower.includes("bd")) {
    return ["08:00", "20:00"];
  }
  if (lower.includes("0-0-1") || lower.includes("night") || lower.includes("bedtime") || lower.includes("hs")) {
    return ["21:00"];
  }
  if (lower.includes("0-1-0") || lower.includes("afternoon") || lower.includes("lunch")) {
    return ["13:00"];
  }
  return ["08:00"];
}

function parseDurationDays(durationStr = "", explicitDays = null) {
  if (explicitDays && Number(explicitDays) > 0) return Number(explicitDays);
  const match = String(durationStr).match(/(\d+)/);
  return match ? Math.max(1, Math.min(365, parseInt(match[1], 10))) : 30;
}

/**
 * Creates Medication schedule items from a Doctor-issued Prescription.
 */
async function syncMedicationsFromPrescription(prescription, nurseId = null) {
  const startDate = prescription.prescriptionDate ? new Date(prescription.prescriptionDate) : new Date();
  const created = [];

  for (const med of prescription.medications) {
    const durationDays = parseDurationDays(med.duration, med.durationDays);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + durationDays);

    const scheduleTimes =
      Array.isArray(med.scheduleTimes) && med.scheduleTimes.length > 0
        ? med.scheduleTimes
        : parseFrequencyToTimes(med.frequency || med.timing);

    const medication = await Medication.create({
      patientId: prescription.patientId,
      prescriptionId: prescription._id,
      doctorId: prescription.doctorId,
      doctorName: prescription.doctorName,
      name: med.name,
      dosage: med.dosage,
      frequency: med.frequency,
      scheduleTimes,
      timing: med.timing || "After meals",
      durationDays,
      startDate,
      endDate,
      specialInstructions: med.instructions || "",
      status: "Active"
    });
    created.push(medication);
  }

  return created;
}

function formatDateKey(date = new Date()) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function timeToMinutes(hhmm = "08:00") {
  const [h, m] = String(hhmm).split(":").map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

/**
 * Builds the daily medication schedule with real log statuses and adherence calculation.
 */
async function getDailyMedicationTimeline(patientId, dateStr = null) {
  const targetDate = dateStr || formatDateKey(new Date());
  const dayStart = new Date(`${targetDate}T00:00:00.000Z`);
  const dayEnd = new Date(`${targetDate}T23:59:59.999Z`);

  const medications = await Medication.find({
    patientId,
    startDate: { $lte: dayEnd },
    endDate: { $gte: dayStart }
  })
    .populate("doctorId", "name specialty")
    .sort({ createdAt: -1 })
    .lean();

  const logs = await MedicationLog.find({
    patientId,
    scheduledDate: targetDate
  })
    .sort({ createdAt: -1 })
    .lean();

  const latestLogMap = new Map();
  for (const log of logs) {
    const key = `${log.medicationId.toString()}:${log.scheduledTime}`;
    if (!latestLogMap.has(key)) {
      latestLogMap.set(key, log);
    }
  }

  const now = new Date();
  const todayKey = formatDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const items = [];
  for (const med of medications) {
    for (const scheduledTime of med.scheduleTimes || ["08:00"]) {
      const key = `${med._id.toString()}:${scheduledTime}`;
      const log = latestLogMap.get(key) || null;
      const schedMin = timeToMinutes(scheduledTime);

      let computedStatus = "Upcoming";
      if (med.status === "Discontinued") {
        computedStatus = "Discontinued";
      } else if (log) {
        computedStatus = log.status;
      } else if (targetDate < todayKey) {
        computedStatus = "Missed";
      } else if (targetDate === todayKey) {
        if (nowMinutes > schedMin + 30) {
          computedStatus = "Missed";
        } else if (nowMinutes >= schedMin - 30) {
          computedStatus = "Due";
        } else {
          computedStatus = "Upcoming";
        }
      }

      items.push({
        medicationId: med._id,
        prescriptionId: med.prescriptionId,
        name: med.name,
        dosage: med.dosage,
        frequency: med.frequency,
        timing: med.timing,
        scheduledDate: targetDate,
        scheduledTime,
        startDate: med.startDate,
        endDate: med.endDate,
        specialInstructions: med.specialInstructions,
        doctorName: med.doctorId?.name || med.doctorName || "Attending Doctor",
        medicationStatus: med.status,
        status: computedStatus,
        lastLog: log
      });
    }
  }

  items.sort((a, b) => timeToMinutes(a.scheduledTime) - timeToMinutes(b.scheduledTime));

  const adherence = await calculatePatientAdherence(patientId, 14);

  return {
    date: targetDate,
    items,
    adherence
  };
}

/**
 * Calculates medication adherence strictly from recorded scheduled doses over the last N days.
 */
async function calculatePatientAdherence(patientId, days = 14) {
  const now = new Date();
  const todayKey = formatDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const windowStart = new Date(now);
  windowStart.setDate(windowStart.getDate() - (days - 1));
  windowStart.setHours(0, 0, 0, 0);

  const medications = await Medication.find({
    patientId,
    startDate: { $lte: now },
    endDate: { $gte: windowStart },
    status: { $ne: "Discontinued" }
  }).lean();

  if (medications.length === 0) {
    return {
      adherencePercent: null,
      takenCount: 0,
      missedCount: 0,
      skippedCount: 0,
      dueCount: 0,
      totalScheduledPastDoses: 0,
      windowDays: days
    };
  }

  const allLogs = await MedicationLog.find({
    patientId,
    scheduledDate: { $gte: formatDateKey(windowStart), $lte: todayKey }
  })
    .sort({ createdAt: -1 })
    .lean();

  const latestMap = new Map();
  for (const log of allLogs) {
    const key = `${log.medicationId.toString()}:${log.scheduledDate}:${log.scheduledTime}`;
    if (!latestMap.has(key)) latestMap.set(key, log);
  }

  let takenCount = 0;
  let missedCount = 0;
  let skippedCount = 0;
  let dueCount = 0;
  let totalScheduledPastDoses = 0;

  for (let d = 0; d < days; d++) {
    const dt = new Date(windowStart);
    dt.setDate(windowStart.getDate() + d);
    const dKey = formatDateKey(dt);
    if (dKey > todayKey) break;

    for (const med of medications) {
      const medStartKey = formatDateKey(med.startDate);
      const medEndKey = formatDateKey(med.endDate);
      if (dKey < medStartKey || dKey > medEndKey) continue;

      for (const sTime of med.scheduleTimes || ["08:00"]) {
        const key = `${med._id.toString()}:${dKey}:${sTime}`;
        const log = latestMap.get(key);
        const sMin = timeToMinutes(sTime);

        // Only include doses that have already occurred or been explicitly logged
        const isPastOrCurrent = dKey < todayKey || nowMinutes >= sMin - 30;
        if (!isPastOrCurrent && !log) continue;

        if (log) {
          if (log.status === "Taken") {
            takenCount++;
            totalScheduledPastDoses++;
          } else if (log.status === "Missed") {
            missedCount++;
            totalScheduledPastDoses++;
          } else if (log.status === "Skipped") {
            skippedCount++;
            totalScheduledPastDoses++;
          } else if (log.status === "Due") {
            dueCount++;
          }
        } else if (dKey < todayKey || nowMinutes > sMin + 30) {
          missedCount++;
          totalScheduledPastDoses++;
        } else {
          dueCount++;
        }
      }
    }
  }

  const adherencePercent =
    totalScheduledPastDoses > 0
      ? Math.round((takenCount / totalScheduledPastDoses) * 100)
      : null;

  return {
    adherencePercent,
    takenCount,
    missedCount,
    skippedCount,
    dueCount,
    totalScheduledPastDoses,
    windowDays: days
  };
}

/**
 * Triggers nurse follow-up task and deduplicated alert when a dose is missed.
 */
async function handleMissedDoseEscalation({
  patient,
  medication,
  scheduledDate,
  scheduledTime,
  initiatingUserId,
  initiatingRole,
  initiatingName,
  notes = ""
}) {
  const dedupKey = `missed:${patient._id}:${medication._id}:${scheduledDate}:${scheduledTime}`;

  if (patient.assignedNurseId) {
    const existingTask = await CareTask.findOne({ deduplicationKey: dedupKey });
    if (!existingTask) {
      await CareTask.create({
        patientId: patient._id,
        assignedNurseId: patient.assignedNurseId,
        createdByUserId: initiatingUserId,
        title: `Missed Dose Follow-up: ${medication.name}`,
        description: `${patient.name} missed ${medication.name} (${medication.dosage}) scheduled at ${scheduledTime} on ${scheduledDate}. ${notes}`,
        taskType: "MISSED_DOSE_FOLLOWUP",
        priority: "HIGH",
        status: "PENDING",
        dueAt: new Date(),
        relatedMedicationId: medication._id,
        deduplicationKey: dedupKey
      });
    }
  }

  await emitCareTimelineEvent({
    patientId: patient._id,
    eventType: "MEDICATION_MISSED",
    title: `Missed Medication: ${medication.name}`,
    description: `${medication.name} (${medication.dosage}) scheduled for ${scheduledTime} on ${scheduledDate} was marked as Missed.${notes ? ` Note: ${notes}` : ""}`,
    initiatingUserId,
    initiatingRole,
    initiatingName,
    visibilityCategory: "MEDICATION",
    metadata: {
      medicationId: medication._id,
      scheduledDate,
      scheduledTime
    },
    deduplicationKey: dedupKey,
    notifyRoles: ["NURSE", "DOCTOR", "FAMILY_MEMBER"],
    notificationType: "MISSED_MEDICATION",
    notificationTitle: `Missed Dose Alert: ${patient.name}`,
    notificationMessage: `${patient.name} missed ${medication.name} (${scheduledTime} on ${scheduledDate}). Nurse follow-up required.`,
    notificationPriority: "HIGH",
    familyScope: "medications",
    relatedEntityType: "Medication",
    relatedEntityId: medication._id.toString()
  });
}

module.exports = {
  parseFrequencyToTimes,
  syncMedicationsFromPrescription,
  getDailyMedicationTimeline,
  calculatePatientAdherence,
  handleMissedDoseEscalation,
  formatDateKey
};
