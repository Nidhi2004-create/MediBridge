# MediBridge — Connected Care. Better Living.

MediBridge is a full-stack healthcare coordination platform connecting **Patients**, **Doctors**, **Nurses / Care Coordinators**, **Family Members / Caregivers**, and **Platform Administrators** around a shared, role-authorized patient care timeline.

## Core Architecture

- **Backend**: Node.js, Express v5, Mongoose v8, Socket.IO v4, Multer, bcryptjs, JWT (`jsonwebtoken`), Helmet, `express-rate-limit`
- **Database**: MongoDB (`medibridge`)
- **Frontend**: Modular ES6 components + custom design system (`frontend/css/design-system.css`) with White (`#FFFFFF`), Deep Teal (`#147D78`), Soft Mint (`#DCEFEB`), and Warm Coral (`#F08A5D`)

## Role Portals & Workflows

- **Patient (`/patient-dashboard.html`)**: Medication schedule (`Taken` / `Missed` with immutable audit logs), appointment booking & cancellation, printable digital prescriptions, medical history & encrypted lab report uploads, granular family consent controls, real-time messaging, and emergency assistance alerts.
- **Doctor (`/doctor-dashboard.html`)**: Pending appointment approvals/rejections/rescheduling/completion notes, authorized patient chart inspection, structured digital prescription builder (auto-syncing to patient schedules & nurse tasks), adherence reports, and care-team messaging.
- **Nurse / Care Coordinator (`/nurse-dashboard.html`)**: Assigned patient workspaces, missed-dose follow-up queue, structured check-in forms, care schedules, family communication & response logging, doctor escalations, and emergency acknowledgement/resolution.
- **Family Caregiver (`/family-dashboard.html`)**: Consent-scoped access to linked patients, family-assisted dose reporting (`Family reported` attribution), nurse check-in/assistance requests, and care updates.
- **Admin (`/admin-dashboard.html`)**: Least-privilege user management, doctor/nurse verification, care-team assignments, security audit logs, and platform settings.

## Quick Start

1. **Install dependencies**
   ```bash
   cd backend
   npm install
   ```
2. **Configure environment**
   Copy `backend/.env.example` to `backend/.env` and update `MONGO_URI` and JWT secrets.
3. **Seed development demo data**
   ```bash
   cd backend
   npm run seed
   ```
4. **Run tests & start server**
   ```bash
   cd backend
   npm test
   npm start
   ```
5. Open `http://localhost:5001` in your browser.

## Development Demo Accounts (`/login.html`, Password: `Demo@123`)

- **Patient**: `aarav@example.com`
- **Doctor**: `dr.sharma@example.com`
- **Nurse / Care Coordinator**: `nurse.priya@example.com`
- **Family Member**: `ananya@example.com`
- **Admin**: `admin@medibridge.in`
