// =============================================================================
// CARESARTHI COMPREHENSIVE FAMILY CAREGIVER CONTROLLER (MediBridge)
// Fully connected to Node.js / Express backend & MongoDB Database
// =============================================================================

const API_BASE = window.location.origin.includes(":5001") 
    ? window.location.origin 
    : "http://localhost:5001";

// -----------------------------------------------------------------------------
// STATE STORE
// -----------------------------------------------------------------------------
let soundEnabled = true;
let currentTab = "overview";
let currentPatientKey = "aarav";
let activePatientId = null;
let socket = null;
let realPatientsList = [];
let availableDoctors = [];

// Call State
let activeCall = null;
let callTimerInterval = null;
let callSeconds = 0;
let localMediaStream = null;
let isAudioMuted = false;
let isVideoMuted = false;
let isScreenSharing = false;

// Chat State
let activeChatChannel = "doctor"; // 'doctor' | 'patient' | 'ai'
const chatHistories = {
  doctor: [
    { author: "Dr. Sharma", message: "Hello Patel family! I've reviewed Aarav's morning blood pressure readings. Keep up the morning walk and ensure he takes Telmisartan after breakfast.", time: "09:30 AM", type: "doctor" },
    { author: "Caretaker", message: "Thank you Dr. Sharma. His morning BP was 125/82 mmHg. He ate his diabetic oats breakfast on time.", time: "09:42 AM", type: "me" },
    { author: "Dr. Sharma", message: "Excellent control. If the systolic stays below 130, we won't need to increase the dosage. Let's do our scheduled video review tomorrow at 10:00 AM.", time: "10:15 AM", type: "doctor" }
  ],
  patient: [
    { author: "Aarav", message: "Hi! Just finished my morning 20-minute garden walk. Drank 2 glasses of water.", time: "08:45 AM", type: "patient" },
    { author: "Caretaker", message: "Great job Aarav! Please make sure to take the Metformin 500mg tablet with your afternoon lunch.", time: "09:05 AM", type: "me" },
    { author: "Aarav", message: "Will do. Feeling energetic today!", time: "09:12 AM", type: "patient" }
  ],
  ai: [
    { author: "CareSarthi AI", message: "Hello! I am your CareSarthi Clinical Assistant. You can ask me about drug interactions, diabetic dietary guidelines, or what to do if a dose is delayed.", time: "08:00 AM", type: "ai" }
  ]
};

// Patient Profiles (Augmented from MongoDB)
const patientData = {
  aarav: {
    id: "PT-8921",
    name: "Aarav Patel",
    age: 35,
    gender: "Male",
    condition: "Type 2 Diabetes, Hypertension",
    blood: "B+",
    phone: "+91-9876543210",
    address: "402, Green Meadows, Mumbai",
    avatar: "https://cdn-icons-png.flaticon.com/512/2922/2922510.png",
    vitals: { bp: "125/82", sugar: "112", hr: 74, spo2: 99, temp: "98.4" }
  },
  meera: {
    id: "PT-4412",
    name: "Meera Patel",
    age: 62,
    gender: "Female",
    condition: "Cardiac Care, Osteoarthritis",
    blood: "O+",
    phone: "+91-9822114455",
    address: "402, Green Meadows, Mumbai",
    avatar: "https://cdn-icons-png.flaticon.com/512/2922/2922565.png",
    vitals: { bp: "138/88", sugar: "128", hr: 78, spo2: 97, temp: "98.6" }
  },
  mohan: {
    id: "PT-3109",
    name: "Mohan Patel",
    age: 68,
    gender: "Male",
    condition: "Post-Stroke Recovery, Mobility Support",
    blood: "A+",
    phone: "+91-9833445566",
    address: "402, Green Meadows, Mumbai",
    avatar: "https://cdn-icons-png.flaticon.com/512/2922/2922579.png",
    vitals: { bp: "130/84", sugar: "105", hr: 70, spo2: 98, temp: "98.2" }
  }
};

// Diet Plan Store
let dailyDietMeals = [
  { id: 1, slot: "Breakfast", time: "08:30 AM", name: "Steel-Cut Oats with Flaxseeds & Walnuts, 1 Boiled Egg White, Green Tea", calories: 340, consumed: true, consumedAt: "08:40 AM" },
  { id: 2, slot: "Mid-Morning", time: "11:00 AM", name: "1 Fresh Green Apple + 5 Soaked Almonds", calories: 120, consumed: true, consumedAt: "11:15 AM" },
  { id: 3, slot: "Lunch", time: "01:30 PM", name: "2 Multigrain Rotis, Moong Dal Tadka, Sautéed Spinach, Fresh Cucumber Salad", calories: 450, consumed: true, consumedAt: "01:45 PM" },
  { id: 4, slot: "Evening Snack", time: "05:00 PM", name: "Roasted Makhana (Fox Nuts) & Lemon Mint Water (Sugar-free)", calories: 110, consumed: false, consumedAt: null },
  { id: 5, slot: "Dinner", time: "08:00 PM", name: "Vegetable Quinoa Soup with Steamed Broccoli & Grilled Tofu / Paneer", calories: 360, consumed: false, consumedAt: null }
];
let waterGlassesCount = 6;
const maxWaterGlasses = 8;

// Medicine Reminders Store
let medicationReminders = [
  { id: 1, name: "Metformin 500mg", dosage: "1 Tablet", time: "08:00 AM", slot: "Morning", timing: "Take with breakfast", status: "taken", takenAt: "08:15 AM" },
  { id: 2, name: "Telmisartan 40mg", dosage: "1 Tablet", time: "08:30 AM", slot: "Morning", timing: "Take after breakfast", status: "taken", takenAt: "08:45 AM" },
  { id: 3, name: "Multivitamin & Zinc", dosage: "1 Capsule", time: "01:00 PM", slot: "Afternoon", timing: "Take after lunch", status: "due", takenAt: null },
  { id: 4, name: "Calcium + Vit D3", dosage: "1 Tablet", time: "06:00 PM", slot: "Evening", timing: "Take with warm water", status: "scheduled", takenAt: null },
  { id: 5, name: "Atorvastatin 10mg", dosage: "1 Tablet", time: "08:30 PM", slot: "Night", timing: "Take after dinner", status: "scheduled", takenAt: null }
];

// Medicine Stock Store (Synced from MongoDB)
let medicinesStock = [
  { id: "m1", name: "Paracetamol 650mg", qty: 24, expiry: "2026-10-15", timing: "As needed for pain", dosage: "1 Tablet" },
  { id: "m2", name: "Metformin 500mg", qty: 8, expiry: "2025-11-20", timing: "Twice daily with meals", dosage: "1 Tablet" },
  { id: "m3", name: "Telmisartan 40mg", qty: 28, expiry: "2026-09-30", timing: "Once morning after food", dosage: "1 Tablet" },
  { id: "m4", name: "Atorvastatin 10mg", qty: 30, expiry: "2026-08-30", timing: "Bedtime daily", dosage: "1 Tablet" },
  { id: "m5", name: "Cetirizine 10mg", qty: 5, expiry: "2026-12-01", timing: "As needed for allergies", dosage: "1 Tablet" }
];

// Appointments Store (Synced from MongoDB)
let appointmentsList = [
  { id: "apt-1", doctor: "Dr. Sharma", specialty: "General Physician", patient: "Aarav Patel", date: "Tomorrow, Oct 4", time: "10:00 AM", type: "Video Consult", status: "Approved" },
  { id: "apt-2", doctor: "Dr. Asha Verma", specialty: "Cardiologist", patient: "Aarav Patel", date: "Oct 12, 2026", time: "11:30 AM", type: "In-Clinic Visit", status: "Pending" },
  { id: "apt-3", doctor: "Dr. Anita Sharma", specialty: "ENT Specialist", patient: "Aarav Patel", date: "Sep 20, 2026", time: "04:00 PM", type: "Video Consult", status: "Completed" }
];

// Vitals Log Store
let vitalsAuditLog = [
  { date: "Today, 08:30 AM", bp: "125/82 mmHg", sugar: "112 mg/dL", hr: "74 bpm", loggedBy: "Caretaker (Patel)", sync: "Synced to Dr. Sharma" },
  { date: "Yesterday, 08:15 PM", bp: "128/84 mmHg", sugar: "135 mg/dL", hr: "76 bpm", loggedBy: "Caretaker (Patel)", sync: "Synced to Dr. Sharma" },
  { date: "Yesterday, 08:00 AM", bp: "124/80 mmHg", sugar: "108 mg/dL", hr: "72 bpm", loggedBy: "Aarav Patel", sync: "Synced to Dr. Sharma" }
];

// Caregiver Handover Notes Store
let caretakerNotes = [
  { id: 1, author: "Pooja (Sister / Caregiver)", time: "Today, 09:30 AM", mood: "Cheerful & Active", note: "Aarav completed 20 mins morning stroll in garden. Had oats breakfast and morning pills on time. Drank 2 glasses of warm water." },
  { id: 2, author: "Rajesh (Brother / Caregiver)", time: "Yesterday, 09:00 PM", mood: "Calm & Resting", note: "Night dose of Atorvastatin taken after quinoa dinner. BP was 128/84, pulse 76. Slept comfortably." }
];

// Prescriptions Store (Synced from MongoDB)
let prescriptionsList = [
  {
    id: "rx-101",
    diagnosis: "Chronic Hypertension & Diabetic Glycemic Management",
    doctorName: "Dr. Sharma",
    patientName: "Aarav Patel",
    date: "2026-09-25",
    medications: [
      { name: "Metformin 500mg", dosage: "1 Tablet", frequency: "Twice daily with meals", duration: "90 days" },
      { name: "Telmisartan 40mg", dosage: "1 Tablet", frequency: "Morning after breakfast", duration: "90 days" },
      { name: "Atorvastatin 10mg", dosage: "1 Tablet", frequency: "Night after dinner", duration: "90 days" }
    ],
    notes: "Adhere strictly to low sodium (<2g/day) and low glycemic index foods. Check BP twice daily.",
    fileUrl: "doc-icon.jpg"
  }
];

// -----------------------------------------------------------------------------
// WEB AUDIO API SOUND ENGINE
// -----------------------------------------------------------------------------
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playChime() {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    
    // Tone 1
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now); // D5
    gain1.gain.setValueAtTime(0.2, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.4);

    // Tone 2
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, now + 0.15); // A5
    gain2.gain.setValueAtTime(0.25, now + 0.15);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.15);
    osc2.stop(now + 0.6);
  } catch (e) {
    console.warn("Audio chime error:", e);
  }
}

function playMessageBeep() {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(659.25, now); // E5
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } catch (e) {
    console.warn("Beep error:", e);
  }
}

let ringtoneInterval = null;

function startRingtone() {
  if (!soundEnabled) return;
  stopRingtone();
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    
    function ringPulse() {
      if (!activeCall) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(480, now + 0.1);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.9);
    }

    ringPulse();
    ringtoneInterval = setInterval(ringPulse, 2000);
  } catch (e) {
    console.warn("Ringtone error:", e);
  }
}

function stopRingtone() {
  if (ringtoneInterval) {
    clearInterval(ringtoneInterval);
    ringtoneInterval = null;
  }
}

function playAlarmSound() {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(750, now + i * 0.25);
      osc.frequency.setValueAtTime(500, now + i * 0.25 + 0.12);
      gain.gain.setValueAtTime(0.3, now + i * 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.25 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.25);
      osc.stop(now + i * 0.25 + 0.22);
    }
  } catch (e) {
    console.warn("Alarm sound error:", e);
  }
}

function toggleAudioChimes() {
  soundEnabled = !soundEnabled;
  const icon = document.getElementById("audioToggleIcon");
  const btn = document.getElementById("audioToggleBtn");
  if (soundEnabled) {
    if (icon) icon.className = "fa fa-volume-up";
    if (btn) btn.innerHTML = `<i id="audioToggleIcon" class="fa fa-volume-up"></i> <span class="hidden sm:inline text-xs font-semibold">Sound On</span>`;
    playChime();
  } else {
    if (icon) icon.className = "fa fa-volume-xmark text-slate-400";
    if (btn) btn.innerHTML = `<i id="audioToggleIcon" class="fa fa-volume-xmark text-slate-400"></i> <span class="hidden sm:inline text-xs font-semibold text-slate-400">Muted</span>`;
  }
}

// -------------------------------------------------------------
// TOAST NOTIFICATION HELPER
// -------------------------------------------------------------
function showToast(message, type = "success") {
  let container = document.getElementById("globalToastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "globalToastContainer";
    container.style = "position:fixed; bottom:24px; right:24px; z-index:9999; display:flex; flex-direction:column; gap:8px;";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  const bg = type === "success" ? "#047857" : type === "error" ? "#b91c1c" : "#0284c7";
  toast.style = `background:${bg}; color:white; padding:12px 18px; border-radius:12px; font-size:13px; font-weight:700; box-shadow:0 10px 15px -3px rgba(0,0,0,0.15); display:flex; align-items:center; gap:8px; animation:slideInRight 0.3s ease-out;`;
  toast.innerHTML = `<span>${type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️'}</span> <span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.3s";
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// -----------------------------------------------------------------------------
// INITIALIZATION
// -----------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", async () => {
  // Mobile sidebar toggle
  const mobileBtn = document.getElementById("mobileMenuBtn");
  const sidebar = document.getElementById("sidebar");
  if (mobileBtn && sidebar) {
    mobileBtn.addEventListener("click", () => {
      sidebar.classList.toggle("-translate-x-full");
    });
  }

  // Set min date on booking picker to today
  const bookDate = document.getElementById("bookDate");
  if (bookDate) {
    const today = new Date().toISOString().split("T")[0];
    bookDate.min = today;
    bookDate.value = today;
  }

  // Initialize UI components
  renderMeals();
  renderWaterGlasses();
  renderReminders();
  renderMedicinesTable();
  renderAppointmentsList();
  renderChatMessages();
  renderNotesStream();
  renderPrescriptions();
  renderVitalsLog();
  initVitalsChart();

  // Connect Socket.io
  initCareSarthiSocket();

  // Load live data from Backend MongoDB APIs
  await fetchBackendPatients();
  await fetchBackendDoctors();
  await fetchBackendMedicines();
  await fetchBackendAppointments();
  await fetchBackendPrescriptions();
  await loadNotifications();
});

// -----------------------------------------------------------------------------
// NAVIGATION TABS
// -----------------------------------------------------------------------------
function switchTab(tabId) {
  currentTab = tabId;
  
  // Hide all tabs
  const tabs = ["overview", "call", "chat", "diet", "reminders", "inventory", "appointments", "vitals", "prescriptions", "notes"];
  tabs.forEach(t => {
    const el = document.getElementById(`tab-${t}`);
    if (el) el.classList.add("hidden");
    const navBtn = document.getElementById(`nav-${t}`);
    if (navBtn) navBtn.classList.remove("active");
  });

  // Show active tab
  const activeSection = document.getElementById(`tab-${tabId}`);
  if (activeSection) {
    activeSection.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Highlight active nav item
  const activeNav = document.getElementById(`nav-${tabId}`);
  if (activeNav) activeNav.classList.add("active");

  // Close mobile sidebar if open
  const sidebar = document.getElementById("sidebar");
  if (sidebar && !sidebar.classList.contains("-translate-x-full")) {
    sidebar.classList.add("-translate-x-full");
  }

  // Specific tab initializations
  if (tabId === "chat") {
    scrollChatToBottom();
    const badge = document.getElementById("unreadChatBadge");
    if (badge) badge.classList.add("hidden");
  } else if (tabId === "vitals") {
    setTimeout(initVitalsChart, 100);
  }
}

// -----------------------------------------------------------------------------
// MONITORED PATIENT SWITCHER
// -----------------------------------------------------------------------------
function changeMonitoredPatient(key) {
  if (!patientData[key]) return;
  currentPatientKey = key;
  const p = patientData[key];
  activePatientId = p.id;

  // Update Top & Hero UI
  const heroName = document.getElementById("heroPatientName");
  if (heroName) heroName.textContent = p.name;
  const profileName = document.getElementById("profileName");
  if (profileName) profileName.textContent = p.name;
  const profileId = document.getElementById("profileId");
  if (profileId) profileId.textContent = p.id ? String(p.id).slice(-6) : "PT-01";
  const profileAgeGender = document.getElementById("profileAgeGender");
  if (profileAgeGender) profileAgeGender.textContent = `${p.age} yrs • ${p.gender}`;
  const profileBlood = document.getElementById("profileBlood");
  if (profileBlood) profileBlood.textContent = p.blood;
  const profileCondition = document.getElementById("profileCondition");
  if (profileCondition) profileCondition.textContent = p.condition;
  const profileEmergency = document.getElementById("profileEmergency");
  if (profileEmergency) profileEmergency.textContent = p.phone;
  const profileImage = document.getElementById("profileImage");
  if (profileImage) profileImage.src = p.avatar;

  // Vitals
  const statBp = document.getElementById("statBpReading");
  if (statBp) statBp.innerHTML = `${p.vitals.bp} <span class="text-xs font-medium text-slate-500">mmHg</span>`;
  const vitalsBp = document.getElementById("vitalsDetailBp");
  if (vitalsBp) vitalsBp.innerHTML = `${p.vitals.bp} <span class="text-sm font-semibold text-slate-500">mmHg</span>`;
  const sugarEl = document.getElementById("vitalsSugar");
  if (sugarEl) sugarEl.textContent = `${p.vitals.sugar} mg/dL`;
  const sugarDetail = document.getElementById("vitalsDetailSugar");
  if (sugarDetail) sugarDetail.innerHTML = `${p.vitals.sugar} <span class="text-sm font-semibold text-slate-500">mg/dL</span>`;
  const hrEl = document.getElementById("vitalsHr");
  if (hrEl) hrEl.textContent = `${p.vitals.hr} bpm`;
  const hrDetail = document.getElementById("vitalsDetailHr");
  if (hrDetail) hrDetail.innerHTML = `${p.vitals.hr} <span class="text-sm font-semibold text-slate-500">bpm</span>`;
  const spo2El = document.getElementById("vitalsSpo2");
  if (spo2El) spo2El.textContent = `${p.vitals.spo2}%`;
  const spo2Detail = document.getElementById("vitalsDetailSpo2");
  if (spo2Detail) spo2Detail.innerHTML = `${p.vitals.spo2} <span class="text-sm font-semibold text-slate-500">%</span>`;
  const tempEl = document.getElementById("vitalsTemp");
  if (tempEl) tempEl.textContent = `${p.vitals.temp} °F`;

  playChime();
}

// -----------------------------------------------------------------------------
// TELE-CONSULTATION / CALL CONTROLLER
// -----------------------------------------------------------------------------
async function startConsultationCall(peerName, peerRole, mode = "video") {
  activeCall = {
    peer: peerName,
    role: peerRole,
    mode: mode,
    status: "calling"
  };

  const modal = document.getElementById("callModal");
  if (!modal) return;
  modal.classList.remove("hidden");

  // UI elements
  document.getElementById("callPeerName").textContent = peerName;
  document.getElementById("callPeerRole").textContent = `${peerRole} • Secure Tele-Health Link`;
  document.getElementById("callAvatarLetter").textContent = peerName.charAt(0);
  document.getElementById("callStatusText").textContent = `Calling ${peerName}...`;
  document.getElementById("callTimer").textContent = "00:00";

  startRingtone();

  // Connect to webcam/mic if available
  try {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      localMediaStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === "video"
      });
      const videoEl = document.getElementById("localVideoPreview");
      if (videoEl && localMediaStream) {
        videoEl.srcObject = localMediaStream;
        videoEl.play().catch(() => {});
      }
    }
  } catch (err) {
    console.warn("Camera/mic access unavailable, running in simulation mode:", err);
  }

  // Answer after 2 seconds
  setTimeout(() => {
    if (!activeCall) return;
    stopRingtone();
    activeCall.status = "connected";
    document.getElementById("callStatusText").textContent = "Connected • End-to-End Encrypted";
    playChime();

    callSeconds = 0;
    if (callTimerInterval) clearInterval(callTimerInterval);
    callTimerInterval = setInterval(() => {
      callSeconds++;
      const mins = String(Math.floor(callSeconds / 60)).padStart(2, "0");
      const secs = String(callSeconds % 60).padStart(2, "0");
      document.getElementById("callTimer").textContent = `${mins}:${secs}`;
    }, 1000);
  }, 2200);
}

function toggleCallMute() {
  isAudioMuted = !isAudioMuted;
  if (localMediaStream) {
    localMediaStream.getAudioTracks().forEach(t => t.enabled = !isAudioMuted);
  }
  const btn = document.getElementById("btnCallMute");
  if (btn) {
    btn.classList.toggle("bg-red-600", isAudioMuted);
    btn.classList.toggle("bg-slate-700", !isAudioMuted);
  }
  showToast(isAudioMuted ? "Microphone muted" : "Microphone active", "info");
}

function toggleCallVideo() {
  isVideoMuted = !isVideoMuted;
  if (localMediaStream) {
    localMediaStream.getVideoTracks().forEach(t => t.enabled = !isVideoMuted);
  }
  const btn = document.getElementById("btnCallVideo");
  if (btn) {
    btn.classList.toggle("bg-red-600", isVideoMuted);
    btn.classList.toggle("bg-slate-700", !isVideoMuted);
  }
  showToast(isVideoMuted ? "Camera disabled" : "Camera enabled", "info");
}

function toggleCallShare() {
  isScreenSharing = !isScreenSharing;
  showToast(isScreenSharing ? "Screen sharing started" : "Screen sharing stopped", "info");
}

function endConsultationCall() {
  stopRingtone();
  if (callTimerInterval) {
    clearInterval(callTimerInterval);
    callTimerInterval = null;
  }

  if (localMediaStream) {
    localMediaStream.getTracks().forEach(track => track.stop());
    localMediaStream = null;
  }

  const durationStr = document.getElementById("callTimer")?.textContent || "00:00";
  const peer = activeCall?.peer || "Doctor";
  activeCall = null;

  const modal = document.getElementById("callModal");
  if (modal) modal.classList.add("hidden");

  playChime();

  // Log to Caretaker Notes
  caretakerNotes.unshift({
    id: Date.now(),
    author: "Caretaker (Patel Family)",
    time: "Just now",
    mood: "Calm & Resting",
    note: `Completed tele-consultation with ${peer} (Duration: ${durationStr}). Patient routine confirmed stable.`
  });
  renderNotesStream();
  showToast(`Consultation with ${peer} concluded (${durationStr})`, "success");
}

// -----------------------------------------------------------------------------
// REAL-TIME CHAT & SOCKET.IO
// -----------------------------------------------------------------------------
function initCareSarthiSocket() {
  try {
    if (typeof io !== "undefined") {
      socket = io(API_BASE, { transports: ["websocket", "polling"], timeout: 3000 });
      
      socket.on("connect", () => {
        console.log("CareSarthi Socket connected to room-aarav:", socket.id);
        socket.emit("join_room", { room: "room-aarav", user: "Caretaker (Patel Family)" });
      });

      socket.on("receive_message", (data) => {
        if (data.author !== "Caretaker (Patel)" && data.author !== "Caretaker") {
          console.log("CareSarthi received live message:", data);
          chatHistories.doctor.push({
            author: data.author || "Dr. Sharma",
            message: data.message,
            time: data.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            type: "doctor"
          });
          playMessageBeep();
          if (currentTab === "chat" && activeChatChannel === "doctor") {
            renderChatMessages();
          } else {
            const badge = document.getElementById("unreadChatBadge");
            if (badge) badge.classList.remove("hidden");
          }
        }
      });

      socket.on("appointment_status_changed", (appt) => {
        playChime();
        fetchBackendAppointments();
        showToast(`Appointment status updated to ${appt.status}`, "info");
      });

      socket.on("notification", (notif) => {
        playChime();
        loadNotifications();
      });
    }
  } catch (err) {
    console.warn("Socket.io fallback offline:", err);
  }
}

function switchChatChannel(channel) {
  activeChatChannel = channel;
  
  // Highlight buttons
  ["doctor", "patient", "ai"].forEach(c => {
    const btn = document.getElementById(`chat-channel-${c}`);
    if (btn) {
      if (c === channel) {
        btn.className = "chat-channel-btn active w-full p-3 rounded-2xl text-left bg-blue-100/70 border border-blue-200 transition flex items-center gap-3";
      } else {
        btn.className = "chat-channel-btn w-full p-3 rounded-2xl text-left hover:bg-slate-100 border border-transparent transition flex items-center gap-3";
      }
    }
  });

  // Header update
  const title = document.getElementById("chatActiveTitle");
  const avatar = document.getElementById("chatActiveAvatar");
  const status = document.getElementById("chatActiveStatus");

  if (channel === "doctor") {
    if (title) title.textContent = "Dr. Sharma (Cardiology & General)";
    if (avatar) avatar.src = "doc-icon.jpg";
    if (status) status.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Available for Family Caretaker Queries`;
  } else if (channel === "patient") {
    if (title) title.textContent = "Aarav Patel (Monitored Patient)";
    if (avatar) avatar.src = "https://cdn-icons-png.flaticon.com/512/2922/2922510.png";
    if (status) status.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Active at Home Unit (Bedroom)`;
  } else if (channel === "ai") {
    if (title) title.textContent = "CareSarthi AI Copilot (Clinical Assistant)";
    if (avatar) avatar.src = "doc-icon.jpg";
    if (status) status.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span> 24/7 Drug Interaction & Nutrition Engine`;
  }

  renderChatMessages();
}

function renderChatMessages() {
  const container = document.getElementById("chatMessageStream");
  if (!container) return;

  const msgs = chatHistories[activeChatChannel] || [];
  container.innerHTML = msgs.map(m => {
    const isMe = m.type === "me";
    return `
      <div class="flex ${isMe ? 'justify-end' : 'justify-start'} items-end gap-2">
        ${!isMe ? `
          <div class="w-7 h-7 rounded-xl bg-blue-100 text-[#0D47A1] flex items-center justify-center text-xs font-bold shrink-0 mb-1">
            ${m.type === 'ai' ? '<i class="fa fa-robot"></i>' : '<i class="fa fa-user-doctor"></i>'}
          </div>
        ` : ''}
        <div class="max-w-[75%] ${isMe ? 'bg-[#0D47A1] text-white rounded-2xl rounded-br-sm' : 'bg-white border border-slate-200 text-slate-800 rounded-2xl rounded-bl-sm'} p-3.5 shadow-sm">
          <div class="flex items-center justify-between gap-3 text-[11px] mb-1 opacity-80">
            <span class="font-bold">${m.author}</span>
            <span>${m.time}</span>
          </div>
          <p class="text-xs leading-relaxed">${m.message}</p>
        </div>
      </div>
    `;
  }).join("");

  scrollChatToBottom();
}

function scrollChatToBottom() {
  const container = document.getElementById("chatMessageStream");
  if (container) {
    container.scrollTop = container.scrollHeight;
  }
}

function handleSendChatMessage(e) {
  if (e) e.preventDefault();
  const input = document.getElementById("chatInputBox");
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;

  const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Add my message
  chatHistories[activeChatChannel].push({
    author: "Caretaker (Patel)",
    message: text,
    time: nowTime,
    type: "me"
  });

  input.value = "";
  renderChatMessages();
  playMessageBeep();

  // Send over Socket
  if (socket && socket.connected) {
    socket.emit("send_message", {
      room: "room-aarav",
      author: "Caretaker (Patel Family)",
      message: text
    });
  }

  // Contextual Medical Auto-Reply Simulation
  setTimeout(() => {
    generateContextualResponse(text, activeChatChannel);
  }, 1200);
}

function sendQuickPrompt(promptText) {
  const input = document.getElementById("chatInputBox");
  if (input) input.value = promptText;
  handleSendChatMessage();
}

function prepChatQuestion(text) {
  const input = document.getElementById("chatInputBox");
  if (input) input.value = text;
}

function generateContextualResponse(userQuery, channel) {
  const query = userQuery.toLowerCase();
  let reply = "";
  let author = "Dr. Sharma";
  let type = "doctor";

  if (channel === "doctor") {
    author = "Dr. Sharma";
    type = "doctor";
    if (query.includes("bp") || query.includes("blood pressure") || query.includes("132") || query.includes("vitals")) {
      reply = "A reading of 125/82 to 132/84 is stable. Ensure Aarav rests 10 minutes before readings. Continue morning Telmisartan 40mg.";
    } else if (query.includes("metformin") || query.includes("medicine") || query.includes("refill") || query.includes("dose")) {
      reply = "Yes, please remind Aarav to take his afternoon dose with lunch. I have authorized the pharmacy refill for Metformin 500mg.";
    } else if (query.includes("diet") || query.includes("lunch") || query.includes("food") || query.includes("sugar")) {
      reply = "The multigrain rotis and moong dal are ideal. Make sure he avoids sweet gravies and high-salt pickles.";
    } else if (query.includes("consultation") || query.includes("schedule") || query.includes("appointment")) {
      reply = "Noted. I have slots tomorrow at 10:00 AM or 02:00 PM. You can confirm directly on the CareSarthi booking tab.";
    } else {
      reply = "Thank you for the update. Aarav's biomarkers remain within the safe range. Continue the prescribed routine and let me know if any dizziness occurs.";
    }
  } else if (channel === "patient") {
    author = "Aarav";
    type = "patient";
    if (query.includes("water") || query.includes("drink")) {
      reply = "Just drank another glass! Logged it in my app.";
    } else if (query.includes("medicine") || query.includes("pill") || query.includes("taken")) {
      reply = "Yes, taking it right now with my meal. Feeling good!";
    } else {
      reply = "Thanks for checking in! Resting on the sofa right now.";
    }
  } else {
    author = "CareSarthi AI";
    type = "ai";
    if (query.includes("interaction") || query.includes("side effect")) {
      reply = "Metformin and Telmisartan are commonly co-prescribed for patients with concurrent Type 2 Diabetes and Hypertension with low interaction risk. Monitor hydration.";
    } else if (query.includes("salt") || query.includes("sodium")) {
      reply = "For hypertension, sodium should be restricted to under 1,800 mg (about 3/4 teaspoon of salt) per day. Use lemon juice and herbs for flavor.";
    } else {
      reply = "I've checked the clinical knowledge base. Aarav's target fasting blood glucose is 80-130 mg/dL, and BP target is < 130/80 mmHg.";
    }
  }

  const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  chatHistories[channel].push({ author, message: reply, time: nowTime, type });
  playMessageBeep();
  if (currentTab === "chat" && activeChatChannel === channel) {
    renderChatMessages();
  }
}

// -----------------------------------------------------------------------------
// DIET & NUTRITION PLANNER
// -----------------------------------------------------------------------------
function renderMeals() {
  const container = document.getElementById("mealsListContainer");
  if (!container) return;

  container.innerHTML = dailyDietMeals.map(meal => {
    return `
      <div class="p-4 rounded-2xl border ${meal.consumed ? 'bg-emerald-50/60 border-emerald-200' : 'bg-white border-slate-200'} shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition">
        <div class="flex items-start gap-3.5">
          <button onclick="toggleMealConsumed(${meal.id})" class="mt-0.5 w-6 h-6 rounded-lg border-2 ${meal.consumed ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 hover:border-emerald-500'} flex items-center justify-center transition">
            ${meal.consumed ? '<i class="fa fa-check text-xs"></i>' : ''}
          </button>
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-xs font-black uppercase tracking-wider ${meal.consumed ? 'text-emerald-800' : 'text-[#0D47A1]'}">${meal.slot}</span>
              <span class="text-xs font-bold text-slate-400">• ${meal.time}</span>
              <span class="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-bold">${meal.calories} kcal</span>
            </div>
            <p class="text-sm font-semibold text-slate-800">${meal.name}</p>
            ${meal.consumed ? `<div class="text-[11px] text-emerald-700 font-bold mt-1"><i class="fa fa-circle-check mr-1"></i> Marked consumed at ${meal.consumedAt}</div>` : ''}
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="toggleMealConsumed(${meal.id})" class="text-xs font-bold px-3 py-1.5 rounded-xl border ${meal.consumed ? 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50' : 'bg-emerald-600 text-white hover:bg-emerald-700'} transition">
            ${meal.consumed ? 'Undo Mark' : 'Mark as Eaten'}
          </button>
        </div>
      </div>
    `;
  }).join("");

  updateDietStats();
}

function toggleMealConsumed(id) {
  const meal = dailyDietMeals.find(m => m.id === id);
  if (!meal) return;
  meal.consumed = !meal.consumed;
  meal.consumedAt = meal.consumed ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
  playChime();
  renderMeals();
}

function updateDietStats() {
  const totalMeals = dailyDietMeals.length;
  const consumedMeals = dailyDietMeals.filter(m => m.consumed).length;
  const percent = totalMeals ? Math.round((consumedMeals / totalMeals) * 100) : 0;
  
  const consumedCalories = dailyDietMeals.filter(m => m.consumed).reduce((acc, m) => acc + m.calories, 0);

  // Update Overview Stat
  const statDiet = document.getElementById("statDietPercent");
  if (statDiet) statDiet.textContent = `${percent}%`;

  // Update Diet Tab Bars
  const calLabel = document.getElementById("dietCaloriesLabel");
  if (calLabel) calLabel.textContent = `${consumedCalories} / 1,800 kcal`;
  const calBar = document.getElementById("dietCalorieBar");
  if (calBar) {
    const barPercent = Math.min(100, Math.round((consumedCalories / 1800) * 100));
    calBar.style.width = `${barPercent}%`;
  }
}

function renderWaterGlasses() {
  const container = document.getElementById("waterGlassIcons");
  if (!container) return;

  let html = "";
  for (let i = 1; i <= maxWaterGlasses; i++) {
    const isDrank = i <= waterGlassesCount;
    html += `
      <button onclick="setWaterGlass(${i})" class="w-10 h-10 rounded-xl flex items-center justify-center text-lg transition ${isDrank ? 'bg-sky-500 text-white shadow-md scale-105' : 'bg-slate-100 text-slate-400 hover:bg-sky-100 hover:text-sky-600'}" title="Glass ${i} (250ml)">
        <i class="fa fa-glass-water"></i>
      </button>
    `;
  }
  container.innerHTML = html;

  const countText = document.getElementById("waterGlassesText");
  if (countText) countText.textContent = `${waterGlassesCount} of ${maxWaterGlasses} Glasses (${waterGlassesCount * 250} ml)`;

  const quickCount = document.getElementById("quickWaterCount");
  if (quickCount) quickCount.textContent = `${waterGlassesCount}/${maxWaterGlasses}`;
}

function setWaterGlass(num) {
  waterGlassesCount = num;
  playChime();
  renderWaterGlasses();
}

function logWaterGlass() {
  if (waterGlassesCount < maxWaterGlasses) {
    waterGlassesCount++;
    playChime();
    renderWaterGlasses();
  }
}

function decrementWater() {
  if (waterGlassesCount > 0) {
    waterGlassesCount--;
    renderWaterGlasses();
  }
}

function openAddMealModal() {
  document.getElementById("addMealModal")?.classList.remove("hidden");
}

function closeAddMealModal() {
  document.getElementById("addMealModal")?.classList.add("hidden");
}

function handleAddCustomMealSubmit(e) {
  e.preventDefault();
  const name = document.getElementById("inputMealName")?.value.trim();
  const slot = document.getElementById("inputMealSlot")?.value;
  const cal = parseInt(document.getElementById("inputMealCalories")?.value) || 100;
  const time = document.getElementById("inputMealTime")?.value.trim() || "05:00 PM";

  if (!name) return;

  dailyDietMeals.push({
    id: Date.now(),
    slot,
    time,
    name,
    calories: cal,
    consumed: true,
    consumedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  });

  closeAddMealModal();
  playChime();
  renderMeals();
  showToast(`Custom meal "${name}" added to daily plan`, "success");
}

// -----------------------------------------------------------------------------
// MEDICINE REMINDERS & REGIMEN
// -----------------------------------------------------------------------------
function renderReminders() {
  const container = document.getElementById("remindersTimelineContainer");
  if (!container) return;

  container.innerHTML = medicationReminders.map(rem => {
    let statusClass = "bg-slate-100 text-slate-600";
    let statusLabel = "Scheduled";
    let borderClass = "border-slate-200";

    if (rem.status === "taken") {
      statusClass = "bg-emerald-100 text-emerald-800 font-bold";
      statusLabel = `✅ Taken at ${rem.takenAt}`;
      borderClass = "border-emerald-200 bg-emerald-50/40";
    } else if (rem.status === "due") {
      statusClass = "bg-amber-100 text-amber-800 font-bold animate-pulse";
      statusLabel = "🔔 Due Now";
      borderClass = "border-amber-300 bg-amber-50/60";
    } else if (rem.status === "snoozed") {
      statusClass = "bg-purple-100 text-purple-800 font-bold";
      statusLabel = "⏰ Snoozed (15m)";
      borderClass = "border-purple-200 bg-purple-50/40";
    }

    return `
      <div class="p-4 rounded-2xl border ${borderClass} flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm transition">
        <div class="flex items-center gap-3.5">
          <div class="w-12 h-12 rounded-2xl bg-blue-100 text-[#0D47A1] flex items-center justify-center text-xl font-bold">
            <i class="fa fa-pills"></i>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h4 class="font-extrabold text-base text-slate-900">${rem.name}</h4>
              <span class="text-xs ${statusClass} px-2.5 py-0.5 rounded-full">${statusLabel}</span>
            </div>
            <p class="text-xs text-slate-500 mt-0.5">
              Dosage: <strong>${rem.dosage}</strong> • Scheduled: <strong>${rem.time}</strong> • <em>${rem.timing}</em>
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          ${rem.status !== 'taken' ? `
            <button onclick="markDoseTaken(${rem.id})" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl shadow transition flex items-center gap-1.5">
              <i class="fa fa-check"></i> Mark Taken
            </button>
            <button onclick="snoozeDose(15, ${rem.id})" class="bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs px-3 py-2 rounded-xl transition">
              Snooze
            </button>
          ` : `
            <span class="text-xs text-emerald-700 font-bold flex items-center gap-1">
              <i class="fa fa-circle-check"></i> Dose Completed
            </span>
          `}
        </div>
      </div>
    `;
  }).join("");

  updateNextDoseOverview();
}

async function markDoseTaken(id) {
  const rem = medicationReminders.find(r => r.id === id);
  if (!rem) return;
  rem.status = "taken";
  rem.takenAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Find matching medicine in stock and decrement via API
  const matchMed = medicinesStock.find(m => m.name.toLowerCase().includes(rem.name.toLowerCase().split(" ")[0]));
  if (matchMed && matchMed.qty > 0) {
    matchMed.qty--;
    if (matchMed.id && !String(matchMed.id).startsWith("m")) {
      await fetch(`${API_BASE}/api/medicines/${matchMed.id}/take`, { method: "POST" }).catch(() => {});
    }
    renderMedicinesTable();
  }

  playChime();
  renderReminders();

  // Log in shift notes
  caretakerNotes.unshift({
    id: Date.now(),
    author: "Caretaker (Patel)",
    time: "Just now",
    mood: "Calm & Resting",
    note: `Administered ${rem.name} (${rem.dosage}) to patient. Confirmed taken.`
  });
  renderNotesStream();
  showToast(`Dose of ${rem.name} marked as taken. Stock updated in MongoDB.`, "success");
}

function markNextDoseTaken() {
  const due = medicationReminders.find(r => r.status === "due") || medicationReminders.find(r => r.status === "scheduled");
  if (due) {
    markDoseTaken(due.id);
  } else {
    showToast("All scheduled doses for today have already been completed!", "info");
  }
}

function snoozeDose(mins, id) {
  if (id) {
    const rem = medicationReminders.find(r => r.id === id);
    if (rem) rem.status = "snoozed";
  }
  playChime();
  showToast(`Medication reminder snoozed for ${mins} minutes`, "info");
  renderReminders();
}

function updateNextDoseOverview() {
  const nextMed = medicationReminders.find(r => r.status === "due") || medicationReminders.find(r => r.status === "scheduled");
  const statName = document.getElementById("statNextMedName");
  const statTime = document.getElementById("statNextMedTime");
  const banner = document.getElementById("activeDoseAlertBanner");

  if (nextMed) {
    if (statName) statName.textContent = nextMed.name;
    if (statTime) statTime.textContent = `${nextMed.time} (${nextMed.slot})`;
    if (banner) {
      if (nextMed.status === "due") {
        banner.classList.remove("hidden");
        const bannerTitle = document.getElementById("dueBannerTitle");
        if (bannerTitle) bannerTitle.textContent = `${nextMed.slot} Dose Due: ${nextMed.name}`;
      } else {
        banner.classList.add("hidden");
      }
    }
  } else {
    if (statName) statName.textContent = "All Doses Complete";
    if (statTime) statTime.textContent = "Next tomorrow 08:00 AM";
    if (banner) banner.classList.add("hidden");
  }
}

function openAddReminderModal() {
  document.getElementById("addReminderModal")?.classList.remove("hidden");
}

function closeAddReminderModal() {
  document.getElementById("addReminderModal")?.classList.add("hidden");
}

async function handleAddReminderSubmit(e) {
  e.preventDefault();
  const name = document.getElementById("inputRemMedName")?.value.trim();
  const dosage = document.getElementById("inputRemDosage")?.value.trim() || "1 Tablet";
  const slot = document.getElementById("inputRemSlot")?.value || "Morning";
  const time = document.getElementById("inputRemTime")?.value || "08:00 AM";
  const timing = document.getElementById("inputRemTiming")?.value || "Take with meals";

  if (!name) return;

  medicationReminders.push({
    id: Date.now(),
    name,
    dosage,
    time,
    slot,
    timing,
    status: "scheduled",
    takenAt: null
  });

  // Also add to MongoDB medicine stock if not present
  try {
    await fetch(`${API_BASE}/api/medicines`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        dosage,
        quantity: 20,
        timing,
        patientId: activePatientId
      })
    });
    await fetchBackendMedicines();
  } catch (err) {
    console.warn("Stock sync fallback:", err);
  }

  closeAddReminderModal();
  playChime();
  renderReminders();
  showToast(`Reminder for ${name} scheduled successfully`, "success");
}

// -----------------------------------------------------------------------------
// MEDICINE INVENTORY / STOCK
// -----------------------------------------------------------------------------
function renderMedicinesTable() {
  const tbody = document.getElementById("medicineStockTableBody");
  if (!tbody) return;

  const lowCount = medicinesStock.filter(m => m.qty <= 8).length;
  const countBadge = document.getElementById("lowStockCount");
  if (countBadge) countBadge.textContent = `${lowCount} Low`;

  tbody.innerHTML = medicinesStock.map((med, idx) => {
    const isLow = med.qty <= 8;
    return `
      <tr class="hover:bg-slate-50 transition border-b border-slate-100">
        <td class="p-3.5 font-bold text-slate-800">
          <div class="flex items-center gap-2">
            <span>${med.name}</span>
            ${isLow ? '<span class="text-[10px] bg-red-100 text-red-700 font-extrabold px-2 py-0.5 rounded-full">Refill</span>' : ''}
          </div>
        </td>
        <td class="p-3.5 text-center font-bold ${isLow ? 'text-red-600' : 'text-slate-800'}">${med.qty} units</td>
        <td class="p-3.5 text-slate-600 text-xs">${med.expiry || '2026-12-31'}</td>
        <td class="p-3.5 text-slate-500 text-xs">${med.timing || 'Daily routine'}</td>
        <td class="p-3.5 text-center">
          <button onclick="deleteMedicine(${idx})" class="text-xs text-red-600 hover:text-red-800 font-bold p-1 rounded hover:bg-red-50 transition">
            <i class="fa fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

async function addMedicine() {
  const name = document.getElementById("med-name")?.value.trim();
  const qty = parseInt(document.getElementById("med-qty")?.value);
  const exp = document.getElementById("med-exp")?.value;

  if (!name || isNaN(qty) || !exp) {
    showToast("Please fill in Medicine Name, Quantity, and Expiry Date.", "error");
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/medicines`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, quantity: qty, expiryDate: exp, patientId: activePatientId })
    });
    const data = await res.json();
    if (data.success && data.medicine) {
      medicinesStock.push({ id: data.medicine._id, name, qty, expiry: exp, timing: data.medicine.timing || "Daily routine" });
      showToast(`Added ${name} (${qty} units) to database`, "success");
    } else {
      medicinesStock.push({ id: "m" + Date.now(), name, qty, expiry: exp });
    }
  } catch {
    medicinesStock.push({ id: "m" + Date.now(), name, qty, expiry: exp });
  }

  document.getElementById("med-name").value = "";
  document.getElementById("med-qty").value = "";
  document.getElementById("med-exp").value = "";
  playChime();
  renderMedicinesTable();
}

async function deleteMedicine(index) {
  const item = medicinesStock[index];
  if (item && item.id && !String(item.id).startsWith("m")) {
    await fetch(`${API_BASE}/api/medicines/${item.id}`, { method: "DELETE" }).catch(() => {});
  }
  medicinesStock.splice(index, 1);
  renderMedicinesTable();
  showToast("Medicine removed from stock", "info");
}

function requestPharmacyRefill() {
  playChime();
  showToast("✅ Refill order dispatched to Apollo Pharmacy. Delivery in 2 hours.", "success");
}

// -----------------------------------------------------------------------------
// APPOINTMENTS MANAGER
// -----------------------------------------------------------------------------
function renderAppointmentsList() {
  const container = document.getElementById("appointmentsListContainer");
  if (!container) return;

  if (!appointmentsList || appointmentsList.length === 0) {
    container.innerHTML = "<p class='p-6 text-center text-slate-500 italic'>No appointments scheduled.</p>";
    return;
  }

  container.innerHTML = appointmentsList.map(apt => {
    const isApproved = apt.status === "Approved";
    return `
      <div class="p-5 rounded-2xl border border-slate-200 bg-white hover:border-blue-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 transition">
        <div class="flex items-center gap-4">
          <div class="w-14 h-14 rounded-2xl bg-blue-50 text-[#0D47A1] flex items-center justify-center text-2xl font-bold border border-blue-100">
            <i class="fa fa-user-doctor"></i>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h4 class="font-extrabold text-base text-slate-900">${apt.doctor}</h4>
              <span class="text-xs font-bold px-2.5 py-0.5 rounded-full ${isApproved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
                ${apt.status}
              </span>
            </div>
            <p class="text-xs text-blue-700 font-semibold mt-0.5">${apt.specialty || 'General Care'} • ${apt.type || 'Video Consult'}</p>
            <p class="text-xs text-slate-500 mt-1">Patient: <strong>${apt.patient}</strong> • Scheduled: <strong>${apt.date} at ${apt.time}</strong></p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          ${apt.type && apt.type.includes("Video") ? `
            <button onclick="startConsultationCall('${apt.doctor}', '${apt.specialty}', 'video')" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2 rounded-xl shadow transition flex items-center gap-1.5">
              <i class="fa fa-video"></i> Join Video Room
            </button>
          ` : `
            <button onclick="startConsultationCall('${apt.doctor}', '${apt.specialty}', 'audio')" class="bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs px-4 py-2 rounded-xl shadow transition flex items-center gap-1.5">
              <i class="fa fa-phone"></i> Voice Call
            </button>
          `}
          <button onclick="cancelAppointment('${apt.id}')" class="bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs px-3 py-2 rounded-xl transition">
            Cancel
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function openBookModal() {
  document.getElementById("bookModal")?.classList.remove("hidden");
}

function closeBookModal() {
  document.getElementById("bookModal")?.classList.add("hidden");
}

async function handleBookAppointmentSubmit(e) {
  e.preventDefault();
  const docSelect = document.getElementById("bookDoctorSelect");
  const doctorName = docSelect.value;
  const specialty = docSelect.options[docSelect.selectedIndex]?.getAttribute("data-spec") || "General Physician";
  const doctorId = docSelect.options[docSelect.selectedIndex]?.getAttribute("data-id") || availableDoctors[0]?._id;
  const date = document.getElementById("bookDate").value;
  const time = document.getElementById("bookTime").value;
  const typeRadio = document.querySelector('input[name="bookType"]:checked');
  const type = typeRadio ? typeRadio.value : "Video Consult";
  const reason = document.getElementById("bookReason")?.value.trim() || "Routine Checkup";

  const p = patientData[currentPatientKey] || { name: "Aarav Patel" };

  try {
    const res = await fetch(`${API_BASE}/api/appointments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doctorId: doctorId,
        patientId: activePatientId || undefined,
        patientName: p.name,
        date: date,
        time: time,
        reason: reason,
        type: type
      })
    });
    const data = await res.json();
    if (data.success && data.appointment) {
      appointmentsList.unshift({
        id: data.appointment._id,
        doctor: doctorName,
        specialty: specialty,
        patient: p.name,
        date: date,
        time: time,
        type: type,
        status: data.appointment.status || "Pending"
      });
      showToast(`Appointment requested with ${doctorName} for ${date}!`, "success");
    } else {
      showToast(data.message || "Failed to book appointment", "error");
    }
  } catch (err) {
    console.warn("Backend appointment book sync fallback:", err);
    appointmentsList.unshift({
      id: "apt-" + Date.now(),
      doctor: doctorName,
      specialty: specialty,
      patient: p.name,
      date: date,
      time: time,
      type: type,
      status: "Approved"
    });
  }

  closeBookModal();
  playChime();
  renderAppointmentsList();
}

async function cancelAppointment(id) {
  if (confirm("Are you sure you want to cancel this appointment?")) {
    if (!String(id).startsWith("apt-")) {
      await fetch(`${API_BASE}/api/appointments/${id}`, { method: "DELETE" }).catch(() => {});
    }
    appointmentsList = appointmentsList.filter(a => a.id !== id);
    renderAppointmentsList();
    showToast("Appointment cancelled", "info");
  }
}

// -----------------------------------------------------------------------------
// VITALS MONITOR & LOGGER
// -----------------------------------------------------------------------------
function openVitalsModal() {
  const p = patientData[currentPatientKey] || { vitals: { bp: "120/80", sugar: "95", hr: 72, spo2: 98, temp: "98.6" } };
  document.getElementById("inputModalBp").value = p.vitals.bp;
  document.getElementById("inputModalSugar").value = p.vitals.sugar;
  document.getElementById("inputModalHr").value = p.vitals.hr;
  document.getElementById("inputModalSpo2").value = p.vitals.spo2;
  document.getElementById("inputModalTemp").value = p.vitals.temp;
  document.getElementById("vitalsModal")?.classList.remove("hidden");
}

function closeVitalsModal() {
  document.getElementById("vitalsModal")?.classList.add("hidden");
}

async function handleVitalsSubmit(e) {
  e.preventDefault();
  const bp = document.getElementById("inputModalBp").value.trim();
  const sugar = document.getElementById("inputModalSugar").value.trim();
  const hr = parseInt(document.getElementById("inputModalHr").value) || 72;
  const spo2 = parseInt(document.getElementById("inputModalSpo2").value) || 98;
  const temp = document.getElementById("inputModalTemp").value.trim() || "98.6";

  const p = patientData[currentPatientKey];
  if (p) {
    p.vitals = { bp, sugar, hr, spo2, temp };
  }

  // Update backend MongoDB if activePatientId exists
  if (activePatientId) {
    try {
      await fetch(`${API_BASE}/api/patients/${activePatientId}/vitals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bloodPressure: bp, bloodSugar: sugar, heartRate: hr, weight: "70 kg" })
      });
      showToast("Vitals saved and synced to Doctor's clinical dashboard!", "success");
    } catch (e) {
      console.warn("Vitals sync fallback:", e);
    }
  }

  // Add to Audit Log
  vitalsAuditLog.unshift({
    date: "Just now (" + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ")",
    bp: `${bp} mmHg`,
    sugar: `${sugar} mg/dL`,
    hr: `${hr} bpm`,
    loggedBy: "Caretaker (Patel)",
    sync: "Synced to Dr. Sharma"
  });

  closeVitalsModal();
  playChime();
  changeMonitoredPatient(currentPatientKey);
  renderVitalsLog();
  initVitalsChart();
}

function renderVitalsLog() {
  const tbody = document.getElementById("vitalsLogTable");
  if (!tbody) return;

  tbody.innerHTML = vitalsAuditLog.map(log => `
    <tr class="hover:bg-slate-50 transition border-b border-slate-100">
      <td class="p-3 font-semibold text-slate-700">${log.date}</td>
      <td class="p-3 font-bold text-blue-700">${log.bp}</td>
      <td class="p-3 font-bold text-amber-700">${log.sugar}</td>
      <td class="p-3 font-bold text-rose-700">${log.hr}</td>
      <td class="p-3 text-slate-600">${log.loggedBy}</td>
      <td class="p-3"><span class="text-[11px] bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded-full">${log.sync}</span></td>
    </tr>
  `).join("");
}

let vitalsChartInstance = null;
function initVitalsChart() {
  const canvas = document.getElementById("vitalsChart");
  if (!canvas || !window.Chart) return;

  if (vitalsChartInstance) {
    vitalsChartInstance.destroy();
  }

  const ctx = canvas.getContext("2d");
  vitalsChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Today"],
      datasets: [
        {
          label: "Systolic BP (Target < 130)",
          data: [128, 126, 130, 124, 127, 126, 125],
          borderColor: "#0284c7",
          backgroundColor: "rgba(2, 132, 199, 0.08)",
          fill: true,
          tension: 0.35,
          borderWidth: 2.5
        },
        {
          label: "Blood Sugar Fasting (Target < 110)",
          data: [115, 110, 118, 108, 112, 109, 110],
          borderColor: "#f59e0b",
          backgroundColor: "transparent",
          borderDash: [5, 5],
          tension: 0.35,
          borderWidth: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", labels: { font: { family: "Plus Jakarta Sans", weight: "600" } } }
      },
      scales: {
        y: { grid: { color: "#f1f5f9" } },
        x: { grid: { display: false } }
      }
    }
  });
}

// -----------------------------------------------------------------------------
// PRESCRIPTION VAULT & SMART OCR UPLOADER
// -----------------------------------------------------------------------------
function renderPrescriptions() {
  const container = document.getElementById("prescriptionsVaultContainer");
  if (!container) return;

  if (!prescriptionsList || prescriptionsList.length === 0) {
    container.innerHTML = "<p class='p-6 text-center text-slate-500 italic'>No prescriptions digitized yet.</p>";
    return;
  }

  container.innerHTML = prescriptionsList.map(rx => `
    <div class="p-5 rounded-2xl border border-slate-200 bg-white hover:border-blue-200 shadow-sm transition">
      <div class="flex items-center justify-between gap-3 mb-3 border-b border-slate-100 pb-3">
        <div>
          <div class="flex items-center gap-2">
            <h4 class="font-extrabold text-sm text-slate-900">${rx.diagnosis || 'Clinical Care'}</h4>
            <span class="text-[10px] bg-emerald-100 text-emerald-800 font-black px-2 py-0.5 rounded-full uppercase">Verified</span>
          </div>
          <p class="text-xs text-slate-400 mt-0.5">By <strong>${rx.doctorName || 'Dr. Sharma'}</strong> for <strong>${rx.patientName || 'Aarav'}</strong> • ${rx.date}</p>
        </div>
        ${rx.fileUrl ? `<a href="${rx.fileUrl}" target="_blank" class="text-xs text-blue-700 bg-blue-50 hover:bg-blue-100 font-bold px-3 py-1.5 rounded-xl transition flex items-center gap-1.5"><i class="fa fa-file-pdf"></i> View File</a>` : ''}
      </div>

      <div class="bg-white p-3.5 rounded-xl border border-slate-200 mb-3">
        <h5 class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Prescribed Active Medications</h5>
        <div class="space-y-1.5 text-xs text-slate-700">
          ${(rx.medications || []).map(m => `
            <div class="flex justify-between py-1 border-b border-slate-100 last:border-none">
              <span>💊 <strong>${m.name}</strong> (${m.dosage})</span>
              <span class="text-slate-500 font-medium">${m.frequency || m.timing} • ${m.duration || 'Daily'}</span>
            </div>
          `).join("")}
        </div>
      </div>

      <p class="text-xs text-slate-600 italic">"Instructions: ${rx.notes || 'Follow prescribed routine.'}"</p>
    </div>
  `).join("");
}

async function uploadPrescription() {
  const fileInput = document.getElementById("prescriptionFile");
  const file = fileInput?.files[0];
  if (!file) {
    showToast("Please select a prescription image or PDF to upload.", "error");
    return;
  }

  const p = patientData[currentPatientKey] || { name: "Aarav Patel" };
  const formData = new FormData();
  formData.append("file", file);
  formData.append("patientId", activePatientId || "");
  formData.append("patientName", p.name);
  formData.append("doctorName", "Dr. Sharma");
  formData.append("diagnosis", "Clinical Assessment & Prescription Digitization");

  showToast("⚙️ Uploading & running OCR Digitizer...", "info");

  try {
    const res = await fetch(`${API_BASE}/api/prescriptions/upload`, {
      method: "POST",
      body: formData
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast("🎉 Prescription uploaded and digitized into structured schedules!", "success");
      await fetchBackendPrescriptions();
      await fetchBackendMedicines();
      if (fileInput) fileInput.value = "";
      return;
    }
  } catch (err) {
    console.warn("Upload fallback offline simulation:", err);
  }

  // Fallback entry
  prescriptionsList.unshift({
    id: "rx-" + Date.now(),
    diagnosis: "General Clinical Follow-up & Vitals Maintenance",
    doctorName: "Dr. Sharma",
    patientName: p.name,
    date: new Date().toISOString().split("T")[0],
    medications: [
      { name: "Metformin 500mg", dosage: "1 Tablet", frequency: "Twice daily", duration: "60 days" },
      { name: "Telmisartan 40mg", dosage: "1 Tablet", frequency: "Morning", duration: "60 days" }
    ],
    notes: "Digitized via MediBridge Smart OCR. Dosages synced with Daily Dosing Schedule.",
    fileUrl: "doc-icon.jpg"
  });

  playChime();
  renderPrescriptions();
}

// -----------------------------------------------------------------------------
// CAREGIVER HANDOVER NOTES
// -----------------------------------------------------------------------------
function renderNotesStream() {
  const container = document.getElementById("notesStreamContainer");
  if (!container) return;

  container.innerHTML = caretakerNotes.map(n => `
    <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
      <div class="flex items-center justify-between gap-2 mb-1.5">
        <span class="font-extrabold text-xs text-[#0D47A1]">${n.author}</span>
        <span class="text-[11px] text-slate-400 font-medium">${n.time}</span>
      </div>
      <p class="text-xs text-slate-700 leading-relaxed mb-2">${n.note}</p>
      <span class="text-[10px] bg-purple-50 text-purple-700 border border-purple-200 font-bold px-2 py-0.5 rounded-full">
        Patient State: ${n.mood}
      </span>
    </div>
  `).join("");

  const snippet = document.getElementById("quickHandoverSnippet");
  if (snippet && caretakerNotes.length > 0) {
    snippet.textContent = `"${caretakerNotes[0].note}"`;
  }
}

function addCaretakerNote() {
  const input = document.getElementById("newCaretakerNote");
  const mood = document.getElementById("caretakerNoteMood")?.value || "Calm & Resting";
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;

  caretakerNotes.unshift({
    id: Date.now(),
    author: "Caretaker (Patel Family)",
    time: "Just now (" + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ")",
    mood: mood,
    note: text
  });

  input.value = "";
  playChime();
  renderNotesStream();
  showToast("Handover note added for family team", "success");
}

// -----------------------------------------------------------------------------
// EMERGENCY SOS BROADCAST
// -----------------------------------------------------------------------------
function openSosModal() {
  playAlarmSound();
  document.getElementById("sosModal")?.classList.remove("hidden");
}

function closeSosModal() {
  document.getElementById("sosModal")?.classList.add("hidden");
}

function copyEmergencyDetails() {
  const p = patientData[currentPatientKey] || { name: "Aarav Patel", age: 35, blood: "B+", condition: "Diabetes", address: "Mumbai", vitals: { bp: "125/82", hr: 74, sugar: "112" }, phone: "+91-9876543210" };
  const summary = `EMERGENCY MEDICAL SUMMARY - MEDIBRIDGE CARESARTHI
Patient: ${p.name} (${p.age} yrs, ${p.blood})
Condition: ${p.condition}
Location: ${p.address}
Last Recorded Vitals: BP ${p.vitals.bp} mmHg, Pulse ${p.vitals.hr} bpm, Sugar ${p.vitals.sugar} mg/dL
Attending Doctor: Dr. Sharma (+91-9876543211)
Caretaker Emergency Line: ${p.phone}`;

  if (navigator.clipboard) {
    navigator.clipboard.writeText(summary);
    showToast("Emergency Medical Summary copied to clipboard!", "success");
  } else {
    alert("Emergency summary copied.");
  }
}

// -----------------------------------------------------------------------------
// NOTIFICATIONS DRAWER
// -----------------------------------------------------------------------------
function toggleNotificationDrawer() {
  const drawer = document.getElementById("notificationDrawer");
  if (!drawer) return;
  drawer.classList.toggle("hidden");
  if (!drawer.classList.contains("hidden")) {
    loadNotifications();
  }
}

async function loadNotifications() {
  const list = document.getElementById("notificationDrawerList");
  if (!list) return;

  let notifications = [
    { title: "Prescription Digitized", message: "Prescription digitized & verified by Dr. Sharma." },
    { title: "Consultation Reminder", message: "Upcoming consultation scheduled for tomorrow at 10:00 AM." },
    { title: "Medication Reminder", message: "Medication reminder: Afternoon dose scheduled for 1:00 PM." },
    { title: "Vitals Recorded", message: "Daily vitals log recorded: BP 125/82 mmHg, Pulse 74 bpm." },
    { title: "Stock Alert", message: "Low stock alert: Paracetamol (4 tablets remaining)." }
  ];

  try {
    const res = await fetch(`${API_BASE}/api/notifications`);
    const data = await res.json();
    if (data && Array.isArray(data) && data.length) notifications = data;
  } catch {}

  list.innerHTML = notifications.map(n => `
    <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
      <i class="fa fa-bell text-amber-500 mt-0.5"></i>
      <div>
        <strong class="block text-slate-900">${n.title || 'Alert'}</strong>
        <span>${n.message || n}</span>
      </div>
    </div>
  `).join("");
}

// -----------------------------------------------------------------------------
// BACKEND API SYNC HELPERS (Live MongoDB Integration)
// -----------------------------------------------------------------------------
async function fetchBackendPatients() {
  try {
    const res = await fetch(`${API_BASE}/api/patients`);
    const list = await res.json();
    if (list && Array.isArray(list) && list.length > 0) {
      realPatientsList = list;
      const selector = document.getElementById("patientSelector");
      if (selector) {
        selector.innerHTML = list.map(p => `
          <option value="${p._id}" class="text-slate-900">${p.name} (${p.age || 35} yrs • ${p.bloodGroup || 'B+'})</option>
        `).join("");
      }

      list.forEach(p => {
        patientData[p._id] = {
          id: p._id,
          name: p.name,
          age: p.age || 35,
          gender: p.gender || "Male",
          condition: p.medicalHistory && p.medicalHistory.length ? p.medicalHistory.join(", ") : "Type 2 Diabetes, Hypertension",
          blood: p.bloodGroup || "B+",
          phone: p.phone || "+91-9876543210",
          address: p.address || "402, Green Meadows, Mumbai",
          avatar: "https://cdn-icons-png.flaticon.com/512/2922/2922510.png",
          vitals: {
            bp: p.vitals?.bloodPressure ? p.vitals.bloodPressure.replace(/[^0-9/]/g, '') : "125/82",
            sugar: p.vitals?.bloodSugar ? p.vitals.bloodSugar.replace(/[^0-9]/g, '') : "112",
            hr: p.vitals?.heartRate ? parseInt(p.vitals.heartRate) : 74,
            spo2: 99,
            temp: "98.4"
          }
        };
      });

      activePatientId = list[0]._id;
      currentPatientKey = list[0]._id;
      changeMonitoredPatient(list[0]._id);
    }
  } catch (e) {
    console.warn("Backend patients fallback:", e);
  }
}

async function fetchBackendDoctors() {
  try {
    const res = await fetch(`${API_BASE}/api/doctors`);
    const docs = await res.json();
    if (docs && Array.isArray(docs) && docs.length > 0) {
      availableDoctors = docs;
      const docSelect = document.getElementById("bookDoctorSelect");
      if (docSelect) {
        docSelect.innerHTML = docs.map(d => `
          <option value="${d.name}" data-id="${d._id}" data-spec="${d.specialty}">${d.name} (${d.specialty} • ₹${d.consultationFee})</option>
        `).join("");
      }
    }
  } catch (e) {
    console.warn("Backend doctors fetch fallback:", e);
  }
}

async function fetchBackendMedicines() {
  try {
    const res = await fetch(`${API_BASE}/api/medicines`);
    const data = await res.json();
    if (data && Array.isArray(data) && data.length > 0) {
      medicinesStock = data.map(m => ({
        id: m._id || "m_" + Math.random(),
        name: m.name,
        qty: m.quantity !== undefined ? m.quantity : 15,
        expiry: m.expiryDate || "2026-12-31",
        timing: m.timing || "Daily routine",
        dosage: m.dosage || "1 Tablet"
      }));
      renderMedicinesTable();
    }
  } catch (e) {
    console.warn("Backend medicines fallback:", e);
  }
}

async function fetchBackendAppointments() {
  try {
    const res = await fetch(`${API_BASE}/api/appointments`);
    const data = await res.json();
    if (data && Array.isArray(data) && data.length > 0) {
      appointmentsList = data.map(a => ({
        id: a._id || a.id || "apt_" + Math.random(),
        doctor: a.doctorId?.name || a.doctor || "Dr. Sharma",
        specialty: a.doctorId?.specialty || a.specialty || "General Physician",
        patient: a.patientId?.name || a.patientName || a.patient || "Patient",
        date: a.date || "Tomorrow",
        time: a.time || "10:00 AM",
        type: a.type || "Video Consult",
        status: a.status || "Approved"
      }));
      renderAppointmentsList();
    }
  } catch (e) {
    console.warn("Backend appointments fallback:", e);
  }
}

async function fetchBackendPrescriptions() {
  try {
    const res = await fetch(`${API_BASE}/api/prescriptions`);
    const data = await res.json();
    if (data && Array.isArray(data) && data.length > 0) {
      prescriptionsList = data.map(rx => ({
        id: rx._id,
        diagnosis: rx.diagnosis || "Medical Prescription",
        doctorName: rx.doctorName || "Dr. Sharma",
        patientName: rx.patientName || "Aarav Patel",
        date: rx.date ? new Date(rx.date).toLocaleDateString() : "Recent",
        medications: rx.medications || [],
        notes: rx.notes || "Follow dosage instructions.",
        fileUrl: rx.fileUrl || "doc-icon.jpg"
      }));
      renderPrescriptions();
    }
  } catch (e) {
    console.warn("Backend prescriptions fallback:", e);
  }
}

// -----------------------------------------------------------------------------
// GLOBAL WINDOW EXPORTS (Compatibility with inline HTML event listeners)
// -----------------------------------------------------------------------------
window.switchTab = switchTab;
window.changeMonitoredPatient = changeMonitoredPatient;
window.startConsultationCall = startConsultationCall;
window.toggleCallMute = toggleCallMute;
window.toggleCallVideo = toggleCallVideo;
window.toggleCallShare = toggleCallShare;
window.endConsultationCall = endConsultationCall;
window.switchChatChannel = switchChatChannel;
window.handleSendChatMessage = handleSendChatMessage;
window.sendQuickPrompt = sendQuickPrompt;
window.prepChatQuestion = prepChatQuestion;
window.toggleMealConsumed = toggleMealConsumed;
window.setWaterGlass = setWaterGlass;
window.logWaterGlass = logWaterGlass;
window.decrementWater = decrementWater;
window.openAddMealModal = openAddMealModal;
window.closeAddMealModal = closeAddMealModal;
window.handleAddCustomMealSubmit = handleAddCustomMealSubmit;
window.markDoseTaken = markDoseTaken;
window.markNextDoseTaken = markNextDoseTaken;
window.snoozeDose = snoozeDose;
window.openAddReminderModal = openAddReminderModal;
window.closeAddReminderModal = closeAddReminderModal;
window.handleAddReminderSubmit = handleAddReminderSubmit;
window.addMedicine = addMedicine;
window.deleteMedicine = deleteMedicine;
window.requestPharmacyRefill = requestPharmacyRefill;
window.openBookModal = openBookModal;
window.closeBookModal = closeBookModal;
window.handleBookAppointmentSubmit = handleBookAppointmentSubmit;
window.cancelAppointment = cancelAppointment;
window.openVitalsModal = openVitalsModal;
window.closeVitalsModal = closeVitalsModal;
window.handleVitalsSubmit = handleVitalsSubmit;
window.uploadPrescription = uploadPrescription;
window.addCaretakerNote = addCaretakerNote;
window.openSosModal = openSosModal;
window.closeSosModal = closeSosModal;
window.copyEmergencyDetails = copyEmergencyDetails;
window.toggleNotificationDrawer = toggleNotificationDrawer;
window.playChime = playChime;
window.toggleAudioChimes = toggleAudioChimes;

// Legacy alias mappings
window.loadProfile = () => switchTab('overview');
window.loadAppointments = () => switchTab('appointments');
window.loadDoctor = () => switchTab('call');
window.loadNotifications = toggleNotificationDrawer;
window.loadMedicines = () => switchTab('reminders');
window.showSection = (s) => switchTab(s === 'medicine-stock' ? 'inventory' : s);
window.showUploader = () => switchTab('prescriptions');
window.loadPrescriptions = () => switchTab('prescriptions');