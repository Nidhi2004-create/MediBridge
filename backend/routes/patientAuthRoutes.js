const express = require("express");
const router = express.Router();
const { signupPatient, loginPatient, getMe } = require("../controllers/patientAuthController");

// POST /api/patient-auth/signup
router.post("/signup", signupPatient);

// POST /api/patient-auth/login
router.post("/login", loginPatient);

// GET /api/patient-auth/me/:id
router.get("/me/:id", getMe);

module.exports = router;