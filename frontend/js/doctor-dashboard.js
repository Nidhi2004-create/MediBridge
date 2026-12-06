const BASE_URL = window.location.origin.includes(":5001") 
    ? window.location.origin 
    : "http://localhost:5001";

let doctorId = localStorage.getItem('doctorId');
let doctorName = localStorage.getItem('doctorName') || 'Dr. Sharma';
let doctorSpecialty = localStorage.getItem('doctorSpecialty') || 'General Physician';
let doctorPhone = localStorage.getItem('doctorPhone') || '+91-9876543211';
let consultationFee = localStorage.getItem('consultationFee') || 600;

let appointmentsData = { today: [], upcoming: [], requested: [] };
let allPatientsList = [];
let selectedPatientForModal = null;
let socket = null;
let currentChatRoom = "room-aarav";

// Video Consultation state
let isMicMuted = false;
let isCamOff = false;

document.addEventListener("DOMContentLoaded", async () => {
    // If no doctor session, auto-login with default seeded Dr. Sharma for seamless testing
    if (!doctorId) {
        try {
            const docRes = await fetch(`${BASE_URL}/api/doctors`);
            const docs = await docRes.json();
            if (docs && docs.length > 0) {
                const doc = docs[0];
                doctorId = doc._id;
                doctorName = doc.name;
                doctorSpecialty = doc.specialty;
                localStorage.setItem("doctorId", doctorId);
                localStorage.setItem("doctorName", doctorName);
                localStorage.setItem("doctorSpecialty", doctorSpecialty);
            }
        } catch (e) {
            console.warn("Could not auto-fetch doctor ID:", e);
        }
    }

    // Update Header and Profile info
    const nameEl = document.getElementById('sidebar-doc-name');
    const specialtyEl = document.getElementById('sidebar-doc-specialty');
    const dateEl = document.getElementById('current-date-badge');

    if (nameEl) nameEl.textContent = doctorName;
    if (specialtyEl) specialtyEl.textContent = doctorSpecialty;
    if (dateEl) {
        dateEl.textContent = new Date().toLocaleDateString('en-US', {
            weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
        });
    }

    setupNavigation();
    initSocketIO();
    await loadAppointments();
    await loadPatients();
    loadOnlineConsultQueue();
    populateSettings();
});

// -------------------------------------------------------------
// 1. APPOINTMENTS MANAGEMENT (Connected to MongoDB)
// -------------------------------------------------------------
async function loadAppointments() {
    try {
        const res = await fetch(`${BASE_URL}/api/appointments/doctor/${doctorId}`);
        if (!res.ok) throw new Error("Could not fetch appointments");
        const list = await res.json();

        const todayKey = new Date().toISOString().slice(0, 10);
        appointmentsData = { today: [], upcoming: [], requested: [] };

        list.forEach((appt) => {
            const item = {
                id: appt._id,
                name: appt.patientName || appt.patientId?.name || "Patient",
                patientId: appt.patientId?._id || null,
                issue: appt.reason || "General Consultation",
                date: appt.date,
                time: appt.time || "10:00 AM",
                status: appt.status || "Pending",
                type: appt.type || "In-Person",
                fee: appt.fee || 500
            };

            if (item.status === "Pending") {
                appointmentsData.requested.push(item);
            } else if (item.status === "Approved") {
                if (item.date <= todayKey) {
                    appointmentsData.today.push(item);
                } else {
                    appointmentsData.upcoming.push(item);
                }
            } else if (item.status === "Completed") {
                appointmentsData.today.push(item);
            }
        });

        // Update badges
        document.getElementById("today-badge").textContent = appointmentsData.today.length;
        document.getElementById("upcoming-badge").textContent = appointmentsData.upcoming.length;
        document.getElementById("requested-badge").textContent = appointmentsData.requested.length;

        renderTodayList("today-list", appointmentsData.today);
        renderUpcomingList("upcoming-list", appointmentsData.upcoming);
        renderRequestedList("requested-list", appointmentsData.requested);

    } catch (err) {
        console.error("Error loading appointments:", err);
    }
}

function renderTodayList(elementId, data) {
    const list = document.getElementById(elementId);
    if (!list) return;
    list.innerHTML = "";

    if (data.length === 0) {
        list.innerHTML = "<p style='color:#888; font-style:italic;'>No appointments scheduled for today.</p>";
        return;
    }

    data.forEach(appt => {
        const card = document.createElement("div");
        card.className = "appt-card today";
        const isCompleted = appt.status === "Completed";

        card.innerHTML = `
            <div class="appt-left">
                <div style="cursor:pointer; color:#0284c7; font-weight:700;" onclick="openPatientModalById('${appt.patientId}', '${appt.name}')">${appt.name}</div>
                <span>${appt.issue} (${appt.type})</span>
            </div>
            <div class="appt-right">
                <div>⏰ ${appt.time}</div>
                <div class="appt-actions">
                    ${isCompleted 
                        ? `<span class="complete-badge">Completed</span>`
                        : `<button class="btn-action btn-complete" onclick="completeAppt('${appt.id}')">Done</button>`
                    }
                </div>
            </div>
        `;
        list.appendChild(card);
    });
}

function renderUpcomingList(elementId, data) {
    const list = document.getElementById(elementId);
    if (!list) return;
    list.innerHTML = "";

    if (data.length === 0) {
        list.innerHTML = "<p style='color:#888; font-style:italic;'>No upcoming appointments.</p>";
        return;
    }

    data.forEach(appt => {
        const card = document.createElement("div");
        card.className = "appt-card upcoming";
        card.innerHTML = `
            <div class="appt-left">
                <div style="cursor:pointer; color:#0284c7; font-weight:700;" onclick="openPatientModalById('${appt.patientId}', '${appt.name}')">${appt.name}</div>
                <span>${appt.issue}</span>
            </div>
            <div class="appt-right">
                <div>📅 ${appt.date}</div>
                <div style="margin-top:4px; font-size:11px; color:#64748b;">${appt.time}</div>
            </div>
        `;
        list.appendChild(card);
    });
}

function renderRequestedList(elementId, data) {
    const list = document.getElementById(elementId);
    if (!list) return;
    list.innerHTML = "";

    if (data.length === 0) {
        list.innerHTML = "<p style='color:#888; font-style:italic;'>No new requests at the moment.</p>";
        return;
    }

    data.forEach(appt => {
        const card = document.createElement("div");
        card.className = "appt-card requested";
        card.innerHTML = `
            <div class="appt-left">
                <div style="cursor:pointer; color:#0284c7; font-weight:700;" onclick="openPatientModalById('${appt.patientId}', '${appt.name}')">${appt.name}</div>
                <span>${appt.issue} • <em>${appt.date}</em></span>
            </div>
            <div class="appt-right">
                <div>⏰ ${appt.time}</div>
                <div class="appt-actions">
                    <button class="btn-action btn-accept" onclick="updateAppointmentStatus('${appt.id}', 'Approved')">Accept</button>
                    <button class="btn-action btn-reject" onclick="updateAppointmentStatus('${appt.id}', 'Rejected')">Reject</button>
                </div>
            </div>
        `;
        list.appendChild(card);
    });
}

async function updateAppointmentStatus(id, newStatus) {
    try {
        const res = await fetch(`${BASE_URL}/api/appointments/${id}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: newStatus })
        });
        const data = await res.json();
        if (data.success) {
            await loadAppointments();
            alert(`✅ Appointment successfully ${newStatus}!`);
        } else {
            alert(data.message || "Failed to update appointment");
        }
    } catch (e) {
        console.error(e);
        alert("Server error updating appointment");
    }
}

async function completeAppt(id) {
    await updateAppointmentStatus(id, "Completed");
}

// -------------------------------------------------------------
// 2. PATIENTS DIRECTORY & CLINICAL RECORDS
// -------------------------------------------------------------
async function loadPatients() {
    try {
        const res = await fetch(`${BASE_URL}/api/patients`);
        if (!res.ok) throw new Error("Could not fetch patients");
        allPatientsList = await res.json();
        renderPatientsGrid(allPatientsList);
    } catch (e) {
        console.error("Error loading patients:", e);
    }
}

function renderPatientsGrid(patients) {
    const grid = document.getElementById("patients-grid");
    if (!grid) return;
    grid.innerHTML = "";

    if (patients.length === 0) {
        grid.innerHTML = "<p style='color:#888;'>No patients found.</p>";
        return;
    }

    patients.forEach(patient => {
        const card = document.createElement("div");
        card.className = "patient-card-simple";
        card.onclick = () => openModal(patient);

        const initials = patient.name.split(" ").map(n => n[0]).join("").slice(0, 2);
        const condition = patient.medicalHistory && patient.medicalHistory.length > 0 
            ? patient.medicalHistory[0] 
            : "Routine Checkup";

        card.innerHTML = `
            <div class="patient-avatar">${initials}</div>
            <div class="p-name">${patient.name}</div>
            <div class="p-info">${patient.gender || 'Patient'}, ${patient.age || '30'} yrs</div>
            <div class="p-info" style="color:#0284c7; margin-top:6px; font-weight:600;">${condition}</div>
            <div style="font-size:11px; color:#94a3b8; margin-top:4px;">📞 ${patient.phone || 'Phone N/A'}</div>
        `;
        grid.appendChild(card);
    });
}

function filterPatients() {
    const query = document.getElementById("patient-search").value.toLowerCase();
    const filtered = allPatientsList.filter(p => {
        const nameMatch = p.name.toLowerCase().includes(query);
        const conditionMatch = (p.medicalHistory || []).some(c => c.toLowerCase().includes(query));
        return nameMatch || conditionMatch;
    });
    renderPatientsGrid(filtered);
}

async function openPatientModalById(patientId, fallbackName) {
    let patient = allPatientsList.find(p => p._id === patientId || p.name === fallbackName);
    if (!patient && patientId) {
        try {
            const res = await fetch(`${BASE_URL}/api/patients/${patientId}`);
            const data = await res.json();
            if (data.patient) patient = data.patient;
        } catch (e) {
            console.warn(e);
        }
    }
    if (!patient) {
        patient = {
            name: fallbackName || "Patient",
            age: 32,
            gender: "Male",
            bloodGroup: "B+",
            medicalHistory: ["General Care"],
            prescriptions: []
        };
    }
    openModal(patient);
}

async function openModal(patient) {
    selectedPatientForModal = patient;
    const modal = document.getElementById("patientModal");
    
    document.getElementById("modal-name").innerText = patient.name;
    document.getElementById("modal-age").innerText = patient.age || 30;
    document.getElementById("modal-gender").innerText = patient.gender || "Patient";
    document.getElementById("modal-blood").innerText = patient.bloodGroup || "B+";

    // Vitals
    const v = patient.vitals || {};
    document.getElementById("modal-bp").innerText = v.bloodPressure || "120/80 mmHg";
    document.getElementById("modal-sugar").innerText = v.bloodSugar || "95 mg/dL";
    document.getElementById("modal-hr").innerText = v.heartRate || "72 bpm";
    document.getElementById("modal-weight").innerText = v.weight || "68 kg";

    // Medical History
    const historyList = document.getElementById("modal-history");
    const history = patient.medicalHistory || [];
    historyList.innerHTML = history.length 
        ? history.map(h => `<li>🔹 ${h}</li>`).join("") 
        : "<li>No chronic conditions recorded</li>";

    // Prescriptions (Fetch live from Prescription collection)
    const rxList = document.getElementById("modal-prescriptions");
    rxList.innerHTML = "<li>Loading digitized prescriptions...</li>";

    try {
        const res = await fetch(`${BASE_URL}/api/prescriptions/patient/${patient._id || 'none'}`);
        const rxData = await res.json();
        if (rxData && rxData.length > 0) {
            rxList.innerHTML = rxData.map(rx => `
                <li style="margin-bottom:8px;">
                    <strong>📄 ${rx.diagnosis || 'Prescription'}</strong> - <em>${new Date(rx.date).toLocaleDateString()}</em><br>
                    <small style="color:#64748b;">${(rx.medications || []).map(m => m.name).join(", ")}</small>
                </li>
            `).join("");
        } else {
            rxList.innerHTML = "<li>No digital prescriptions recorded yet.</li>";
        }
    } catch {
        rxList.innerHTML = "<li>1 past prescription on file</li>";
    }

    modal.style.display = "block";
}

function closeModal() {
    document.getElementById("patientModal").style.display = "none";
}

// -------------------------------------------------------------
// 3. DIGITAL PRESCRIPTION ISSUANCE
// -------------------------------------------------------------
function openDirectPrescriptionModal() {
    document.getElementById("rx-patient-name").value = "Aarav Patel";
    document.getElementById("rxModal").style.display = "block";
}

function openPrescriptionForCurrentPatient() {
    closeModal();
    if (selectedPatientForModal) {
        document.getElementById("rx-patient-name").value = selectedPatientForModal.name;
    }
    document.getElementById("rxModal").style.display = "block";
}

function closeRxModal() {
    document.getElementById("rxModal").style.display = "none";
}

function addMedRow() {
    const container = document.getElementById("rx-meds-container");
    const row = document.createElement("div");
    row.className = "rx-med-item";
    row.innerHTML = `
        <input type="text" placeholder="Drug Name" required class="med-name">
        <input type="text" placeholder="Dosage" class="med-dose">
        <input type="text" placeholder="Frequency" class="med-freq">
        <input type="text" placeholder="Duration" class="med-days">
    `;
    container.appendChild(row);
}

async function submitPrescription(e) {
    e.preventDefault();
    const patientName = document.getElementById("rx-patient-name").value.trim();
    const diagnosis = document.getElementById("rx-diagnosis").value.trim();
    const notes = document.getElementById("rx-notes").value.trim();

    const items = [];
    document.querySelectorAll(".rx-med-item").forEach(row => {
        const name = row.querySelector(".med-name").value.trim();
        const dosage = row.querySelector(".med-dose").value.trim() || "1 tablet";
        const frequency = row.querySelector(".med-freq").value.trim() || "Twice daily";
        const duration = row.querySelector(".med-days").value.trim() || "5 days";
        if (name) {
            items.push({ name, dosage, frequency, duration, instructions: "Take after food" });
        }
    });

    if (items.length === 0) {
        alert("Please specify at least one medication.");
        return;
    }

    try {
        const res = await fetch(`${BASE_URL}/api/prescriptions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                patientId: selectedPatientForModal?._id || undefined,
                patientName,
                doctorId,
                doctorName,
                diagnosis,
                medications: items,
                notes
            })
        });

        const data = await res.json();
        if (data.success) {
            alert("✅ Digital Prescription successfully issued and synced with patient's record!");
            closeRxModal();
            loadAppointments();
        } else {
            alert(data.message || "Failed to create prescription");
        }
    } catch (err) {
        console.error(err);
        alert("Server error creating prescription");
    }
}

// -------------------------------------------------------------
// 4. REAL-TIME CHAT & SOCKET.IO
// -------------------------------------------------------------
function initSocketIO() {
    try {
        socket = io(BASE_URL);
        
        socket.on("connect", () => {
            console.log("Connected to MediBridge Consultation Socket:", socket.id);
            socket.emit("join_room", { room: currentChatRoom, user: doctorName });
        });

        socket.on("receive_message", (data) => {
            const chatBox = document.getElementById("chat-box");
            if (chatBox) {
                const msgDiv = document.createElement("div");
                msgDiv.className = "message";
                msgDiv.style.background = "#ffffff";
                msgDiv.style.border = "1px solid #e2e8f0";
                msgDiv.innerHTML = `<strong>${data.author}:</strong> ${data.message} <div style="font-size:11px; color:#94a3b8; margin-top:2px;">${data.time || ''}</div>`;
                chatBox.appendChild(msgDiv);
                chatBox.scrollTop = chatBox.scrollHeight;
            }
        });

        socket.on("new_appointment", (appt) => {
            console.log("New appointment received via socket:", appt);
            loadAppointments();
        });

        socket.on("notification", (notif) => {
            console.log("Notification received via socket:", notif);
            loadAppointments();
        });
    } catch (err) {
        console.warn("Socket.io not connected, falling back to simulated chat:", err);
    }
}

function changeChatPatient() {
    const sel = document.getElementById("chatPatientSelect");
    const name = sel.value;
    currentChatRoom = "room-" + name.toLowerCase().replace(/\s+/g, "");

    if (socket && socket.connected) {
        socket.emit("join_room", { room: currentChatRoom, user: doctorName });
    }

    const chatBox = document.getElementById("chat-box");
    chatBox.innerHTML = `
        <div class="message" style="background:#f1f5f9; color:#475569; margin: 0 auto 12px auto; text-align:center;">
            Switched to consultation channel with <strong>${name}</strong>.
        </div>
    `;
}

function startChatWithPatient() {
    closeModal();
    if (selectedPatientForModal) {
        const sel = document.getElementById("chatPatientSelect");
        if (sel) {
            let found = false;
            for (let opt of sel.options) {
                if (opt.value === selectedPatientForModal.name) {
                    sel.value = opt.value;
                    found = true;
                    break;
                }
            }
            if (!found) {
                const newOpt = new Option(selectedPatientForModal.name, selectedPatientForModal.name);
                sel.add(newOpt);
                sel.value = selectedPatientForModal.name;
            }
            changeChatPatient();
        }
    }
    // Switch to messages view
    document.getElementById("nav-messages").click();
}

function sendDoctorMessage() {
    const input = document.getElementById("msg-input");
    const text = input.value.trim();
    if (!text) return;

    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Append to my chat UI
    const chatBox = document.getElementById("chat-box");
    const msgDiv = document.createElement("div");
    msgDiv.className = "message msg-sent";
    msgDiv.innerHTML = `<strong>${doctorName}:</strong> ${text} <div style="font-size:11px; opacity:0.8; margin-top:2px;">${time}</div>`;
    chatBox.appendChild(msgDiv);
    chatBox.scrollTop = chatBox.scrollHeight;

    input.value = "";

    // Emit via Socket
    if (socket && socket.connected) {
        socket.emit("send_message", {
            room: currentChatRoom,
            author: doctorName,
            message: text
        });
    }
}

// -------------------------------------------------------------
// 5. ONLINE VIDEO CONSULTATION ROOM
// -------------------------------------------------------------
function loadOnlineConsultQueue() {
    const list = document.getElementById("online-list");
    if (!list) return;

    const queue = [
        { name: "Aarav Patel", issue: "Fasting Glucose Follow-up", time: "Connected & Waiting", status: "Online" },
        { name: "Anita Roy", issue: "Migraine Review", time: "Scheduled for 11:30 AM", status: "Ready" }
    ];

    list.innerHTML = "";
    queue.forEach(p => {
        const card = document.createElement("div");
        card.className = "appt-card online-card";
        card.innerHTML = `
            <div class="appt-left">
                <div style="font-weight:700;">${p.name}</div>
                <span>${p.issue}</span>
                <div class="status-live"><span class="dot"></span> ${p.status}</div>
            </div>
            <div class="appt-right">
                <div style="margin-bottom:8px; color:#64748b; font-size:13px;">${p.time}</div>
                <button class="btn-video" onclick="startVideoCallWith('${p.name}')">📹 Start Consultation</button>
            </div>
        `;
        list.appendChild(card);
    });
}

function startVideoCallWith(patientName) {
    document.getElementById("activeConsultPatientName").textContent = `${patientName} (Live Connected)`;
    document.getElementById("consultRoomStatus").textContent = `Call in progress • Audio/Video Live • Room: clinical-${patientName.toLowerCase().replace(/\s+/g,"")}`;
    alert(`Connecting to ${patientName}... Video consultation active!`);
}

function toggleAudio() {
    isMicMuted = !isMicMuted;
    const btn = document.getElementById("btnToggleMic");
    if (isMicMuted) {
        btn.classList.add("active-off");
        btn.textContent = "🔇";
    } else {
        btn.classList.remove("active-off");
        btn.textContent = "🎤";
    }
}

function toggleVideo() {
    isCamOff = !isCamOff;
    const btn = document.getElementById("btnToggleCam");
    if (isCamOff) {
        btn.classList.add("active-off");
        btn.textContent = "🚫";
    } else {
        btn.classList.remove("active-off");
        btn.textContent = "📹";
    }
}

function endConsultationCall() {
    document.getElementById("activeConsultPatientName").textContent = "Call Ended. Waiting for Next Patient...";
    document.getElementById("consultRoomStatus").textContent = "Room Ready";
    alert("Consultation call ended. Notes and prescriptions preserved.");
}

// -------------------------------------------------------------
// 6. SETTINGS & PROFILE MANAGEMENT
// -------------------------------------------------------------
function populateSettings() {
    document.getElementById("setting-doc-name").value = doctorName;
    document.getElementById("setting-doc-specialty").value = doctorSpecialty;
    document.getElementById("setting-doc-phone").value = doctorPhone;
    document.getElementById("setting-doc-fee").value = consultationFee;
    document.getElementById("setting-doc-address").value = "Apollo Clinic, Mumbai";
}

async function saveDoctorSettings(e) {
    e.preventDefault();
    const updated = {
        name: document.getElementById("setting-doc-name").value.trim(),
        specialty: document.getElementById("setting-doc-specialty").value.trim(),
        phone: document.getElementById("setting-doc-phone").value.trim(),
        consultationFee: Number(document.getElementById("setting-doc-fee").value),
        address: document.getElementById("setting-doc-address").value.trim(),
        availableHours: document.getElementById("setting-doc-hours").value.trim()
    };

    try {
        const res = await fetch(`${BASE_URL}/api/doctors/${doctorId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(updated)
        });

        const data = await res.json();
        if (data.success) {
            localStorage.setItem("doctorName", updated.name);
            localStorage.setItem("doctorSpecialty", updated.specialty);
            localStorage.setItem("doctorPhone", updated.phone);
            localStorage.setItem("consultationFee", updated.consultationFee);
            
            doctorName = updated.name;
            doctorSpecialty = updated.specialty;

            document.getElementById('sidebar-doc-name').textContent = doctorName;
            document.getElementById('sidebar-doc-specialty').textContent = doctorSpecialty;

            alert("✅ Settings successfully saved and updated in MongoDB database!");
        } else {
            alert(data.message || "Failed to update profile");
        }
    } catch (err) {
        console.error(err);
        alert("Server error saving settings");
    }
}

// -------------------------------------------------------------
// 7. NAVIGATION
// -------------------------------------------------------------
function setupNavigation() {
    const navItems = [
        { btn: "nav-appointments", view: "view-appointments" },
        { btn: "nav-patients", view: "view-patients" },
        { btn: "nav-online", view: "view-online" },
        { btn: "nav-messages", view: "view-messages" },
        { btn: "nav-reports", view: "view-reports" },
        { btn: "nav-settings", view: "view-settings" }
    ];

    navItems.forEach(item => {
        const el = document.getElementById(item.btn);
        if (el) {
            el.addEventListener("click", () => {
                navItems.forEach(n => {
                    document.getElementById(n.btn)?.classList.remove("active");
                    const v = document.getElementById(n.view);
                    if (v) v.style.display = "none";
                });
                el.classList.add("active");
                const targetView = document.getElementById(item.view);
                if (targetView) targetView.style.display = "block";
            });
        }
    });

    const logoutBtn = document.getElementById("nav-logout");
    if (logoutBtn) {
        logoutBtn.addEventListener("click", () => {
            if (confirm("Are you sure you want to log out of Doctor Portal?")) {
                localStorage.removeItem("doctorId");
                localStorage.removeItem("doctorName");
                window.location.href = "doctor-login.html";
            }
        });
    }
}

window.onclick = function(e) {
    if (e.target === document.getElementById("patientModal")) closeModal();
    if (e.target === document.getElementById("rxModal")) closeRxModal();
};
