# MediBridge - Smart Connected Healthcare Platform

MediBridge is a full-stack smart healthcare platform that converts unclear handwritten prescriptions into structured digital medical records, helps patients manage their treatment effectively, empowers family caregivers to monitor health remotely via CareSarthi, and provides doctors with a comprehensive clinical management dashboard.

---

## 🌟 Key Features

### 1. 📄 AI Prescription Digitizer & Vault
- **Handwritten / Printed Prescription Digitization**: Upload scanned images or clinical notes (`.jpg`, `.png`, `.pdf`) via Multer.
- **Smart Clinical Extraction**: Extracts medications, dosages (e.g. 500mg), frequencies (e.g. 1-0-1), administration timings (before/after meals), and durations (e.g. 5 days).
- **Automated Inventory Sync**: Automatically syncs newly prescribed medications into the patient's daily medication schedule and CareSarthi medicine inventory.
- **Prescription History Vault**: Patients and doctors can view, download, and review verified past prescriptions anytime.

### 2. 👨‍⚕️ Clinical Doctor Portal
- **Dashboard Overview**: Categorized view of Today's appointments, Upcoming consultations, and New Pending Requests with live count badges.
- **Live Status Management**: Doctors can **Accept**, **Reject**, or mark appointments as **Completed** with instant MongoDB updates.
- **Patient Directory**: Browse patients, search by name or condition, and inspect detailed clinical cards with vital signs (BP, blood sugar, heart rate, weight) and past prescriptions.
- **Digital Prescription Generator**: Write structured digital prescriptions directly from the dashboard and immediately sync them to the patient's record.
- **Online Consultation Room**: Simulated tele-health room with camera/microphone controls, consultation room statuses, and instant prescription writer.
- **Real-Time Patient Chat**: Powered by **Socket.IO** for encrypted doctor-patient communication.
- **Profile & Practice Settings**: Update consultation fees, clinic address, phone, and available hours directly into MongoDB.

### 3. 🧑‍🤝‍🧑 Patient Portal & Dashboard
- **Authentication**: Secure Sign Up & Login with bcrypt password hashing and session management.
- **Personalized Health Summary**: Live banner displaying blood group, active medical conditions, and latest vitals.
- **Daily Medication Checklist**: Morning, Afternoon, and Night doses with interactive "Mark Dose as Taken" state.
- **My Appointments**: Track scheduled clinic visits and online video calls with status badges.
- **Vitals Logger**: Log daily Blood Pressure, Blood Sugar, Heart Rate, and Weight to keep attending doctors informed.
- **Live Doctor Consultation**: Chat directly with Dr. Sharma in real-time.

### 4. 🛡️ CareSarthi Family & Caregiver Dashboard
- **Remote Monitoring**: Family members can track vitals, medical history, and care alerts for loved ones.
- **Medicine Stock & Expiry Tracking**: Real-time table displaying available quantities, low-stock warnings (&le; 10 units), and expiry date alerts.
- **Prescription Scanner & Uploader**: Caregivers can upload prescriptions directly from home.

### 5. 📅 Specialist Directory & Appointment Booking
- **Doctor Directory (`list.html`)**: Live search and specialty filtering (Cardiologist, Dermatologist, General Physician, Pediatrician, Orthopedic, Neurologist).
- **Appointment Booking (`book.html`)**: Select specialist, pick date and time slot, choose In-Person or Online Video consultation, and submit directly to MongoDB.

### 6. 🥗 Diet & Clinical Nutrition Planner (`diet.html`)
- **Condition-Specific Meal Plans**: Low-GI Diabetic diet, Heart Healthy (DASH/Low Sodium), High-Protein Recovery, and General Wellness.
- **Interactive Calorie Chart**: Doughnut chart powered by Chart.js displaying macro distribution.
- **BMI Health Tool**: Calculate body mass index with category indicators (Underweight, Normal, Overweight, Obese).
- **Water Hydration Tracker**: Interactive 8-glass daily hydration tracker.

---

## 🛠️ Tech Stack

- **Frontend**: HTML5, Vanilla CSS3 (Custom Light Theme), JavaScript (ES6+), Chart.js, Socket.IO Client.
- **Backend**: Node.js, Express.js (v5), Socket.IO (v4), Multer (file storage), bcryptjs.
- **Database**: MongoDB (Mongoose v8).
- **Design System**: Modern, clean, responsive, light-themed healthcare UI (Plus Jakarta Sans & Inter typography).

---

## 📂 Project Structure

```
MediBridge/
├── backend/
│   ├── config/
│   │   └── db.js                 # MongoDB connection
│   ├── controllers/
│   │   ├── appointmentController.js  # Booking & status updates
│   │   ├── authController.js         # Doctor login & authentication
│   │   ├── doctorController.js       # Doctor profiles & stats
│   │   ├── medicineController.js     # Medication stock & schedule
│   │   ├── patientAuthController.js  # Patient signup & login
│   │   ├── patientController.js      # Patient clinical records & vitals
│   │   └── prescriptionController.js # Smart prescription digitizer & vault
│   ├── models/
│   │   ├── Appointment.js        # Appointment schema
│   │   ├── Doctor.js             # Doctor schema
│   │   ├── MedicineStock.js      # Medicine inventory schema
│   │   ├── Patient.js            # Patient clinical schema
│   │   └── Prescription.js       # Digitized prescription schema
│   ├── routes/                   # Express API routes
│   ├── uploads/                  # Uploaded prescription documents & images
│   ├── seedDatabase.js           # Comprehensive database seeder
│   └── server.js                 # Express app & Socket.IO server
├── frontend/
│   ├── assets/                   # Images and icons
│   ├── css/                      # Custom light-theme stylesheets
│   ├── js/
│   │   ├── doctor-dashboard.js   # Doctor portal logic
│   │   └── doctor-login.js       # Doctor auth logic
│   ├── book.html                 # Dynamic appointment booking
│   ├── caretaker.html            # CareSarthi caregiver dashboard
│   ├── diet.html                 # Clinical nutrition & diet planner
│   ├── doctor-dashboard.html     # Doctor clinical workspace
│   ├── doctor-login.html         # Doctor sign-in
│   ├── home.html                 # Main website homepage
│   ├── index.html                # Role selector & platform hub
│   ├── list.html                 # Doctors specialist directory
│   ├── patient-dashboard.html    # Patient health portal & prescription vault
│   ├── patient-login.html        # Patient sign-in / registration
│   └── script.js                 # CareSarthi frontend controller
├── package.json                  # Root runner scripts
└── README.md                     # Documentation
```

---

## 🚀 Installation & Quick Start

### 1. Prerequisites
- **Node.js** (v18+ or v22+)
- **MongoDB Server** (Running locally on `mongodb://127.0.0.1:27017`)

### 2. Install Dependencies
```bash
cd backend
npm install
```

### 3. Seed Database with Rich Clinical Data
```bash
node seedDatabase.js
# Or from backend: npm run seed
```

### 4. Start the Full-Stack Application
```bash
npm start
# Or from root: npm start
```

Open your browser and navigate to:
👉 **`http://localhost:5001`**

---

## 🔑 Demo Login Credentials

### 👨‍⚕️ Doctor Login (`doctor-login.html`)
- **Username / Email**: `dr.sharma@example.com`
- **Password**: `pass123`
*(Includes a 1-Click Demo Auto-fill button on the login screen!)*

### 🧑 Patient Login (`patient-login.html`)
- **Username / Email**: `aarav@example.com`
- **Password**: `123`
*(Alternative demo accounts: `vikram101` / `123` or `priya102` / `123`, with 1-click test buttons)*

---

## 📡 REST API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/doctors` | List doctors with optional `specialty` or `search` query |
| `GET` | `/api/doctors/:id` | Get single doctor details |
| `PUT` | `/api/doctors/:id` | Update doctor consultation fee, hours, address |
| `POST` | `/api/auth/doctor-login` | Authenticate doctor |
| `POST` | `/api/patient-auth/login` | Authenticate patient |
| `POST` | `/api/patient-auth/signup`| Register new patient |
| `GET` | `/api/patients` | List all verified patients |
| `GET` | `/api/patients/:id` | Fetch patient record with vitals & prescriptions |
| `POST` | `/api/patients/:id/vitals`| Record daily vitals (BP, sugar, heart rate, weight) |
| `GET` | `/api/appointments` | Get all appointments |
| `POST` | `/api/appointments` | Book new appointment |
| `GET` | `/api/appointments/doctor/:doctorId` | Get doctor's appointments |
| `GET` | `/api/appointments/patient/:patientId` | Get patient's appointments |
| `PATCH` | `/api/appointments/:id/status` | Doctor Accept/Reject/Complete appointment |
| `POST` | `/api/medicines/:id/take`| Record dose taken & decrement stock in MongoDB |
| `GET` | `/api/notifications`| Fetch dynamic patient/doctor/caretaker alerts |
| `GET` | `/api/health` | Health check endpoint returning DB connection status |

---

## ⚙️ Environment Variables (`backend/.env`)

```ini
PORT=5001
MONGO_URI=mongodb://127.0.0.1:27017/medibridge
JWT_SECRET=medibridge_secret_key_2026_production
NODE_ENV=development
```
