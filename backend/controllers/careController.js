const CareTimelineEvent = require("../models/CareTimelineEvent");
const { sendSuccess } = require("../utils/response");
const { verifyPatientAccess } = require("../middleware/accessControl");

exports.getPatientTimeline = async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const { relationship } = await verifyPatientAccess(req.auth, patientId, "careUpdates");

    const filter = { patientId };
    if (req.query.category) {
      filter.visibilityCategory = req.query.category;
    }

    const events = await CareTimelineEvent.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(100, parseInt(req.query.limit, 10) || 40))
      .lean();

    // Filter sensitive categories for family members if specific scope not granted
    const scopedEvents =
      req.auth.role === "FAMILY_MEMBER" && relationship
        ? events.filter((ev) => {
            if (ev.visibilityCategory === "MEDICATION") return relationship.permissions?.medications;
            if (ev.visibilityCategory === "APPOINTMENT") return relationship.permissions?.appointments;
            if (ev.visibilityCategory === "CLINICAL") return relationship.permissions?.prescriptions || relationship.permissions?.medicalHistory;
            if (ev.visibilityCategory === "EMERGENCY") return relationship.permissions?.emergencyContacts;
            return true;
          })
        : events;

    return sendSuccess(res, scopedEvents);
  } catch (err) {
    next(err);
  }
};
