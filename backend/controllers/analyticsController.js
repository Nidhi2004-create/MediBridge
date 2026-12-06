const Appointment = require("../models/Appointment");
const Prescription = require("../models/Prescription");
const CareTask = require("../models/CareTask");
const PatientCheckIn = require("../models/PatientCheckIn");
const FamilyContactLog = require("../models/FamilyContactLog");
const CareTimelineEvent = require("../models/CareTimelineEvent");
const Patient = require("../models/Patient");
const MedicalRecord = require("../models/MedicalRecord");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");
const { calculatePatientAdherence } = require("../services/medicationService");

/**
 * GET /api/v1/analytics/role
 * Real MongoDB analytics scoped to the authenticated user's role.
 */
exports.getRoleAnalytics = async (req, res, next) => {
  try {
    const { role, profileId } = req.auth;

    if (role === "PATIENT") {
      const [adherence, appointmentCounts, recordCount, timelineCount] = await Promise.all([
        calculatePatientAdherence(profileId, 14),
        Appointment.aggregate([
          { $match: { patientId: profileId } },
          { $group: { _id: "$status", count: { $sum: 1 } } }
        ]),
        MedicalRecord.countDocuments({ patientId: profileId }),
        CareTimelineEvent.countDocuments({ patientId: profileId })
      ]);

      return sendSuccess(res, {
        role,
        adherence,
        appointmentBreakdown: appointmentCounts,
        recordCount,
        timelineCount
      });
    }

    if (role === "DOCTOR") {
      const [apptBreakdown, rxCount, patients] = await Promise.all([
        Appointment.aggregate([
          { $match: { doctorId: profileId } },
          { $group: { _id: "$status", count: { $sum: 1 } } }
        ]),
        Prescription.countDocuments({ doctorId: profileId }),
        Patient.find({
          $or: [{ primaryDoctorId: profileId }, { authorizedDoctorIds: profileId }]
        })
          .select("name carePriority")
          .lean()
      ]);

      const patientAdherenceReports = await Promise.all(
        patients.map(async (p) => ({
          patientId: p._id,
          patientName: p.name,
          carePriority: p.carePriority,
          adherence: await calculatePatientAdherence(p._id, 14)
        }))
      );

      return sendSuccess(res, {
        role,
        appointmentBreakdown: apptBreakdown,
        prescriptionCount: rxCount,
        patientAdherenceReports
      });
    }

    if (role === "NURSE") {
      const [completedCheckIns, pendingTasks, missedFollowUps, contactLogsCount] =
        await Promise.all([
          PatientCheckIn.countDocuments({ nurseId: profileId }),
          CareTask.countDocuments({
            assignedNurseId: profileId,
            status: { $in: ["PENDING", "IN_PROGRESS"] }
          }),
          CareTask.countDocuments({
            assignedNurseId: profileId,
            taskType: "MISSED_DOSE_FOLLOWUP"
          }),
          FamilyContactLog.countDocuments({ nurseId: profileId })
        ]);

      return sendSuccess(res, {
        role,
        completedCheckIns,
        pendingTasks,
        missedFollowUps,
        contactLogsCount
      });
    }

    if (role === "FAMILY_MEMBER") {
      const patientId = req.query.patientId;
      if (!patientId) {
        return sendSuccess(res, { role, message: "Select a linked patient for detailed analytics" });
      }
      await verifyPatientAccess(req.auth, patientId, "medications");
      const [adherence, upcomingAppointmentsCount, recentCareUpdatesCount] = await Promise.all([
        calculatePatientAdherence(patientId, 14),
        Appointment.countDocuments({
          patientId,
          status: { $in: ["Pending", "Approved", "Rescheduled"] }
        }),
        PatientCheckIn.countDocuments({ patientId })
      ]);

      return sendSuccess(res, {
        role,
        adherence,
        upcomingAppointmentsCount,
        recentCareUpdatesCount
      });
    }

    return sendSuccess(res, { role });
  } catch (err) {
    next(err);
  }
};
