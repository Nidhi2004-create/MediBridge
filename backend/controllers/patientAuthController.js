const Patient = require("../models/Patient");
const bcrypt = require("bcryptjs");

// --- SIGN UP ---
exports.signupPatient = async (req, res) => {
  try {
    const { username, password, name, age, gender, phone, bloodGroup, address } = req.body;

    if (!username || !password || !name) {
      return res.status(400).json({ success: false, message: "Email, password, and name are required" });
    }

    const cleanUsername = username.trim().toLowerCase();

    // Check if username exists
    const existingUser = await Patient.findOne({ username: cleanUsername });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "An account with this email already exists" });
    }

    // Create new patient with hashed password
    const hashedPassword = await bcrypt.hash(password, 10);

    const newPatient = new Patient({
      username: cleanUsername,
      password: hashedPassword,
      name: name.trim(),
      age: Number(age) || 30,
      gender: gender || "Not Specified",
      phone: phone || "",
      bloodGroup: bloodGroup || "B+",
      address: address || "India",
      medicalHistory: [],
      prescriptions: [],
      vitals: {
        bloodPressure: "120/80 mmHg",
        bloodSugar: "95 mg/dL",
        heartRate: "72 bpm",
        weight: "68 kg",
        lastUpdated: new Date()
      }
    });

    await newPatient.save();
    
    res.status(201).json({ 
      success: true, 
      message: "Account created successfully!",
      patientId: newPatient._id,
      patient: {
        id: newPatient._id,
        name: newPatient.name,
        username: newPatient.username,
        age: newPatient.age,
        gender: newPatient.gender,
        bloodGroup: newPatient.bloodGroup
      }
    });

  } catch (error) {
    console.error("Signup error:", error);
    res.status(500).json({ success: false, message: "Server error during registration: " + error.message });
  }
};

// --- LOGIN ---
exports.loginPatient = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, message: "Please provide both email/username and password" });
    }

    const cleanUsername = username.trim().toLowerCase();

    // Find patient by case-insensitive username or email
    const patient = await Patient.findOne({ 
      $or: [
        { username: cleanUsername },
        { username: username.trim() }
      ]
    });

    if (!patient) {
      return res.status(400).json({ success: false, message: "No account found with this email" });
    }

    // Check password: first try bcrypt, fallback to plain text if seeded plaintext
    let isMatch = false;
    try {
      isMatch = await bcrypt.compare(password, patient.password);
    } catch {
      isMatch = false;
    }

    // Fallback if password was stored in plain text
    if (!isMatch && patient.password === password) {
      isMatch = true;
      // Upgrade to hashed password in background
      try {
        patient.password = await bcrypt.hash(password, 10);
        await patient.save();
      } catch (e) {
        console.warn("Could not upgrade plaintext password:", e.message);
      }
    }

    if (!isMatch) {
      return res.status(400).json({ success: false, message: "Incorrect password. Please try again." });
    }

    res.json({ 
      success: true, 
      message: "Login successful!", 
      patientId: patient._id,
      patient: {
        id: patient._id,
        name: patient.name,
        username: patient.username,
        age: patient.age,
        gender: patient.gender,
        phone: patient.phone,
        bloodGroup: patient.bloodGroup || "B+",
        medicalHistory: patient.medicalHistory || [],
        vitals: patient.vitals || {}
      }
    });

  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ success: false, message: "Server error during login" });
  }
};

// --- GET ME / VERIFY ---
exports.getMe = async (req, res) => {
  try {
    const patient = await Patient.findById(req.params.id).select("-password");
    if (!patient) {
      return res.status(404).json({ success: false, message: "Patient not found" });
    }
    res.json({ success: true, patient });
  } catch (error) {
    console.error("Fetch patient session error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};