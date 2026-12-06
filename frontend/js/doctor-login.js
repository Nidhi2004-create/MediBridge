const API_BASE = window.location.origin.includes(":5001") 
    ? window.location.origin 
    : "http://localhost:5001";

// Password visibility toggle
const passwordToggle = document.getElementById("togglePass");
if (passwordToggle) {
    passwordToggle.addEventListener("click", () => {
        const passwordField = document.getElementById("password");
        if (passwordField.type === "password") {
            passwordField.type = "text";
            passwordToggle.textContent = "Hide";
        } else {
            passwordField.type = "password";
            passwordToggle.textContent = "Show";
        }
    });
}

// Quick Demo autofill
const quickDemoBtn = document.getElementById("quickDemoBtn");
if (quickDemoBtn) {
    quickDemoBtn.addEventListener("click", () => {
        document.getElementById("username").value = "dr.sharma@example.com";
        document.getElementById("password").value = "pass123";
    });
}

// Form Submission
document.getElementById("doctorForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;
    const statusMsg = document.getElementById("statusMsg");
    const loginSubmitBtn = document.getElementById("loginSubmitBtn");

    if (!username || !password) {
        showStatus("Please enter both username and password.", "red");
        return;
    }

    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = "Signing In...";
    showStatus("Connecting to clinical server...", "#2563eb");

    try {
        const res = await fetch(`${API_BASE}/api/auth/doctor-login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username, password })
        });

        const data = await res.json();
        
        if (data.success) {
            localStorage.setItem("doctorId", data.doctorId);
            localStorage.setItem("doctorName", data.doctorName);
            localStorage.setItem("doctorSpecialty", data.doctorSpecialty || "General Physician");
            localStorage.setItem("doctorPhone", data.doctorPhone || "");
            localStorage.setItem("doctorEmail", data.doctorEmail || username);
            localStorage.setItem("consultationFee", data.consultationFee || 500);

            showStatus("✅ Login successful! Redirecting...", "#059669");
            setTimeout(() => {
                window.location.href = "doctor-dashboard.html";
            }, 600);
        } else {
            showStatus(data.message || "Invalid credentials", "#dc2626");
            loginSubmitBtn.disabled = false;
            loginSubmitBtn.textContent = "Login to Dashboard";
        }
    } catch (err) {
        console.error(err);
        showStatus("Backend not reachable. Ensure server is running on port 5001.", "#dc2626");
        loginSubmitBtn.disabled = false;
        loginSubmitBtn.textContent = "Login to Dashboard";
    }
});

function showStatus(text, color) {
    const statusMsg = document.getElementById("statusMsg");
    if (statusMsg) {
        statusMsg.style.display = "block";
        statusMsg.style.color = color;
        statusMsg.textContent = text;
    }
}
