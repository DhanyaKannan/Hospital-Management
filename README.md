# Hospital Management System (HMS) — Backend

MERN-stack backend for a small/medium multispeciality hospital, built with **Node.js**, **Express**, **MongoDB Atlas (Mongoose)**, and **JWT authentication**.

## Folder Structure

```text
hms/
  server/
    config/
      db.js
    controllers/
      admissionController.js
      appointmentController.js
      authController.js
      bedController.js
      dashboardController.js
      followUpController.js
      patientController.js
      userController.js
    middleware/
      audit.js
      auth.js
      error.js
      role.js
      validate.js
    models/
      Admission.js
      Appointment.js
      AuditLog.js
      Bed.js
      FollowUp.js
      Patient.js
      User.js
    routes/
      admissionRoutes.js
      appointmentRoutes.js
      authRoutes.js
      bedRoutes.js
      dashboardRoutes.js
      followUpRoutes.js
      patientRoutes.js
      userRoutes.js
    seed/
      seed.js
    services/
      followUpPriority.js
    tests/
      api.test.js
      phase2.test.js
    utils/
      AppError.js
      asyncHandler.js
      dateHelpers.js
      generateTokenNumber.js
      generateUHID.js
    .env.example
    .gitignore
    package.json
    server.js
  README.md
```

## Setup Steps

1. Navigate to the server directory:
   ```bash
   cd server
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your `.env` file from `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Update `MONGO_URI` with your MongoDB Atlas connection string and set a strong `JWT_SECRET`.
4. (Optional) Seed demo data:
   ```bash
   npm run seed
   ```
5. Start the server:
   - Development (with `nodemon`):
     ```bash
     npm run dev
     ```
   - Production:
     ```bash
     npm start
     ```
6. Run tests:
   ```bash
   npm test
   ```

## Environment Variables (`server/.env.example`)

| Variable | Description | Example |
| --- | --- | --- |
| `PORT` | HTTP server port | `5000` |
| `MONGO_URI` | MongoDB Atlas connection URI | `mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/hms?retryWrites=true&w=majority` |
| `JWT_SECRET` | Secret key used to sign JWT tokens | `replace_with_a_long_random_secret_key` |
| `JWT_EXPIRES_IN` | JWT expiration duration | `1d` |
| `CLIENT_URL` | Allowed CORS origin for the CRA frontend | `http://localhost:3000` |

## Seeding Demo Data (`npm run seed`)

Running `npm run seed` from `server/` safely clears previous demo records and creates:
- **7 staff users** (all using password `Demo@1234`):
  - `admin@hms.demo` (`admin`)
  - `receptionist@hms.demo` (`receptionist`)
  - `doctor@hms.demo` (`doctor`)
  - `doctor2@hms.demo` (`doctor`)
  - `nurse@hms.demo` (`nurse`)
  - `pharmacist@hms.demo` (`pharmacist`)
  - `lab@hms.demo` (`lab`)
- **20 fake patients** with sequential UHIDs (`HMS-YYYY-000001`, etc.)
- **15 beds** across **3 wards** (`General Ward`, `ICU`, `Pediatrics Ward`) — 6 occupied, 2 cleaning (1 over 2 hours), 7 available
- **6 active admissions** occupying the 6 occupied beds (with staggered `expectedDischargeDate` values)
- **15 appointments today** across both doctors and all flow stages (including patients waiting 40+ minutes)
- **10 follow-ups** (linked to discharged historical admissions) with a mix of overdue, due today, upcoming, high-risk, attempted, reached, not-reachable, and completed records

## Status & Flow Diagrams

### Appointment Status Transitions
```text
             +--> checked_in --> in_consultation --> completed
             |        |
booked ------+--------+--> cancelled
             |
             +--> no_show
```
- Allowed transitions:
  - `booked` -> `checked_in` | `cancelled` | `no_show`
  - `checked_in` -> `in_consultation` | `cancelled`
  - `in_consultation` -> `completed`

### Live Patient Flow Stages
```text
waiting --> consultation --> lab --> pharmacy --> billing --> done
```
Each stage move appends `{ stage, at, by }` to `stageHistory`, and `GET /api/appointments/flow` computes `minutesInStage` from the latest `stageHistory` entry.

### Bed & Admission Lifecycle
```text
available --(POST /api/admissions)--> occupied --(POST /api/admissions/:id/discharge)--> cleaning --(PATCH /api/beds/:id/status)--> available
   ^                                                                                         |
   +-------------------------------------- reserved <----------------------------------------+
```
- Beds cannot be set to `occupied` manually via `PATCH /api/beds/:id/status`.
- Beds in `cleaning` for more than 2 hours have `cleaningTooLong: true`.

### Follow-Up Callback Status Flow
```text
pending / called --(outcome: reached)------------------------> reached --> completed
                 --(outcome: no_answer/wrong_number, < 3x)---> called
                 --(outcome: no_answer/wrong_number, >= 3x)--> not_reachable
                 --(outcome: rescheduled)--------------------> pending (updated dueDate & nextCallDate)
```

## Follow-Up Priority Score Rules

Computed in `server/services/followUpPriority.js`:
- **Overdue**: `+50`, plus `+2` per day overdue (capped at `+20`)
- **Due today**: `+30`
- **Due within 3 days** (1 to 3 days ahead): `+10`
- **High risk (`isHighRisk: true`)**: `+25`
- **2+ failed attempts without reaching**: `+10`

Priority Labels:
- `critical`: score `>= 70`
- `high`: score `>= 40`
- `medium`: score `>= 20`
- `low`: score `< 20`

## API Endpoints

### Health & Authentication
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server & database health status |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticate user and return JWT + user info |
| `GET` | `/api/auth/me` | Authenticated | Return current logged-in user profile |

### Staff Users
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/users` | `admin` | Create a new staff user |
| `GET` | `/api/users` | `admin` | List staff users (`?role=&search=&page=&limit=`) |

### Patients
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/patients` | `admin`, `receptionist` | Register a new patient (auto-generates UHID) |
| `GET` | `/api/patients` | `admin`, `receptionist`, `doctor`, `nurse` | Search non-deleted patients (`?search=&page=&limit=`) |
| `GET` | `/api/patients/:id` | `admin`, `receptionist`, `doctor`, `nurse` | Get a single non-deleted patient by ID |
| `PUT` | `/api/patients/:id` | `admin`, `receptionist` | Update patient registration details |
| `DELETE` | `/api/patients/:id` | `admin` | Soft delete a patient (`isDeleted = true`) |

### Appointments & Live Patient Flow
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/appointments` | `admin`, `receptionist` | Book appointment (auto tokenNumber/doctor/day; prevents double-booking) |
| `GET` | `/api/appointments` | `admin`, `receptionist`, `doctor`, `nurse` | List appointments (`?date=&doctor=&status=&page=&limit=`) |
| `GET` | `/api/appointments/flow` | `admin`, `receptionist`, `doctor`, `nurse` | Today's active patients grouped by `flowStage` with `minutesInStage` |
| `PATCH` | `/api/appointments/:id/status` | `admin`, `receptionist`, `doctor`, `nurse` | Transition status (`receptionist`: check-in/cancel/no-show; `doctor`/`nurse`: consultation/completed; `admin`: all) |
| `PATCH` | `/api/appointments/:id/stage` | `admin`, `receptionist`, `doctor`, `nurse` | Move patient between flow stages and append to `stageHistory` |

### Beds
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/beds` | `admin`, `doctor`, `nurse`, `receptionist` | Bed board grouped by ward with counts, `cleaningTooLong`, and occupied patient name |
| `PATCH` | `/api/beds/:id/status` | `nurse`, `admin` | Manually set bed status (`available`, `cleaning`, `reserved`; `occupied` disallowed) |
| `GET` | `/api/beds/forecast` | `admin`, `doctor`, `nurse`, `receptionist` | Expected free beds per day (`?days=3`) |

### Admissions & Discharges
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/admissions` | `admin`, `doctor`, `nurse` | Admit a patient into an available bed |
| `GET` | `/api/admissions` | `admin`, `doctor`, `nurse`, `receptionist` | List admissions (`?status=admitted\|discharged&page=&limit=`) |
| `POST` | `/api/admissions/:id/discharge` | `doctor`, `admin` | Discharge patient, set bed to `cleaning`, and create `FollowUp` atomically |

### Follow-Up Tracker
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/followups/priority` | `nurse`, `receptionist`, `doctor`, `admin` | Prioritized callback list sorted by score descending |
| `GET` | `/api/followups` | `nurse`, `receptionist`, `doctor`, `admin` | List follow-ups (`?status=&page=&limit=`) |
| `POST` | `/api/followups/:id/attempts` | `nurse`, `receptionist`, `doctor`, `admin` | Record callback attempt (audit-logged) and update status |
| `PATCH` | `/api/followups/:id/complete` | `nurse`, `receptionist`, `doctor`, `admin` | Mark follow-up completed (audit-logged) |

### Dashboard (MongoDB Aggregation)
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/dashboard/summary` | `admin`, `doctor`, `nurse`, `receptionist` | Today's appointments, flow stages, >30m waits, bed occupancy, follow-up counts, admissions/discharges |
| `GET` | `/api/dashboard/followup-analytics` | `admin`, `doctor`, `nurse`, `receptionist` | Follow-up reached / not-reachable / completed percentages & avg attempts before reached |

## Role-Permission Matrix

| Capability | `admin` | `receptionist` | `doctor` | `nurse` | `pharmacist` | `lab` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Health / Auth Me | Yes | Yes | Yes | Yes | Yes | Yes |
| Manage Staff (`/api/users`) | Yes | No | No | No | No | No |
| Register / Update Patients | Yes | Yes | No | No | No | No |
| Search / View Patients | Yes | Yes (no notes) | Yes | Yes | No | No |
| Soft-Delete Patients | Yes | No | No | No | No | No |
| Book Appointments | Yes | Yes | No | No | No | No |
| Check-In / Cancel / No-Show | Yes | Yes | No | No | No | No |
| Consultation Status (`in_consultation` / `completed`) | Yes | No | Yes | Yes | No | No |
| View Appointments & Live Flow / Move Stage | Yes | Yes | Yes | Yes | No | No |
| View Bed Board & Forecast | Yes | Yes | Yes | Yes | No | No |
| Update Bed Status (`available`/`cleaning`/`reserved`) | Yes | No | No | Yes | No | No |
| Admit Patient / View Admissions | Yes | View only | Yes | Yes | No | No |
| Discharge Patient | Yes | No | Yes | No | No | No |
| View & Record Follow-Up Calls / Complete | Yes | Yes | Yes | Yes | No | No |
| Dashboard Summary & Analytics | Yes | Yes | Yes | Yes | No | No |
