const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const connectDB = require('../config/db');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Bed = require('../models/Bed');
const Appointment = require('../models/Appointment');
const Admission = require('../models/Admission');
const FollowUp = require('../models/FollowUp');
const { Counter, generateUHID, parseUHIDSequence } = require('../utils/generateUHID');
const { getUTCDayBounds, addUTCDays } = require('../utils/dateHelpers');
const { calculateFollowUpPriority } = require('../services/followUpPriority');

const DEMO_PASSWORD = 'Demo@1234';

const DEMO_USERS = [
  { name: 'Demo Admin', email: 'admin@hms.demo', role: 'admin' },
  { name: 'Demo Receptionist', email: 'receptionist@hms.demo', role: 'receptionist' },
  { name: 'Dr. Demo Physician', email: 'doctor@hms.demo', role: 'doctor' },
  { name: 'Dr. Demo Specialist', email: 'doctor2@hms.demo', role: 'doctor' },
  { name: 'Nurse Demo Care', email: 'nurse@hms.demo', role: 'nurse' },
  { name: 'Demo Pharmacist', email: 'pharmacist@hms.demo', role: 'pharmacist' },
  { name: 'Demo Lab Tech', email: 'lab@hms.demo', role: 'lab' },
];

const DEMO_PATIENTS = [
  { name: 'Test Patient Aarav', age: 34, gender: 'male', phone: '555-010-0001', address: '101 Demo Oak St, Testville', bloodGroup: 'O+', emergencyContact: { name: 'Test Contact Priya', relation: 'Spouse', phone: '555-020-0001' } },
  { name: 'Test Patient Maya', age: 28, gender: 'female', phone: '555-010-0002', address: '102 Demo Pine Rd, Testville', bloodGroup: 'A+', emergencyContact: { name: 'Test Contact Rohan', relation: 'Brother', phone: '555-020-0002' } },
  { name: 'Test Patient Liam', age: 62, gender: 'male', phone: '555-010-0003', address: '103 Demo Maple Ave, Testville', bloodGroup: 'B+', emergencyContact: { name: 'Test Contact Elena', relation: 'Daughter', phone: '555-020-0003' } },
  { name: 'Test Patient Diya', age: 45, gender: 'female', phone: '555-010-0004', address: '104 Demo Cedar Ln, Testville', bloodGroup: 'AB+', emergencyContact: { name: 'Test Contact Vikram', relation: 'Spouse', phone: '555-020-0004' } },
  { name: 'Test Patient Noah', age: 19, gender: 'male', phone: '555-010-0005', address: '105 Demo Birch Blvd, Testville', bloodGroup: 'O-', emergencyContact: { name: 'Test Contact Clara', relation: 'Mother', phone: '555-020-0005' } },
  { name: 'Test Patient Ananya', age: 51, gender: 'female', phone: '555-010-0006', address: '106 Demo Elm St, Testville', bloodGroup: 'A-', emergencyContact: { name: 'Test Contact Kabir', relation: 'Son', phone: '555-020-0006' } },
  { name: 'Test Patient Ethan', age: 7, gender: 'male', phone: '555-010-0007', address: '107 Demo Spruce Ct, Testville', bloodGroup: 'B-', emergencyContact: { name: 'Test Contact Hannah', relation: 'Mother', phone: '555-020-0007' } },
  { name: 'Test Patient Kavya', age: 39, gender: 'female', phone: '555-010-0008', address: '108 Demo Willow Way, Testville', bloodGroup: 'O+', emergencyContact: { name: 'Test Contact Arjun', relation: 'Spouse', phone: '555-020-0008' } },
  { name: 'Test Patient Lucas', age: 71, gender: 'male', phone: '555-010-0009', address: '109 Demo Ash Dr, Testville', bloodGroup: 'A+', emergencyContact: { name: 'Test Contact Sophie', relation: 'Daughter', phone: '555-020-0009' } },
  { name: 'Test Patient Zara', age: 25, gender: 'other', phone: '555-010-0010', address: '110 Demo Poplar Pl, Testville', bloodGroup: 'AB-', emergencyContact: { name: 'Test Contact Omar', relation: 'Sibling', phone: '555-020-0010' } },
  { name: 'Test Patient Vihaan', age: 42, gender: 'male', phone: '555-010-0011', address: '111 Demo Walnut St, Testville', bloodGroup: 'B+', emergencyContact: { name: 'Test Contact Meera', relation: 'Spouse', phone: '555-020-0011' } },
  { name: 'Test Patient Chloe', age: 33, gender: 'female', phone: '555-010-0012', address: '112 Demo Chestnut Rd, Testville', bloodGroup: 'O+', emergencyContact: { name: 'Test Contact Daniel', relation: 'Spouse', phone: '555-020-0012' } },
  { name: 'Test Patient Aditya', age: 58, gender: 'male', phone: '555-010-0013', address: '113 Demo Sycamore Ave, Testville', bloodGroup: 'A+', emergencyContact: { name: 'Test Contact Nisha', relation: 'Wife', phone: '555-020-0013' } },
  { name: 'Test Patient Grace', age: 66, gender: 'female', phone: '555-010-0014', address: '114 Demo Cypress Ln, Testville', bloodGroup: 'O-', emergencyContact: { name: 'Test Contact Mark', relation: 'Son', phone: '555-020-0014' } },
  { name: 'Test Patient Siddharth', age: 29, gender: 'male', phone: '555-010-0015', address: '115 Demo Magnolia Ct, Testville', bloodGroup: 'B+', emergencyContact: { name: 'Test Contact Ritu', relation: 'Sister', phone: '555-020-0015' } },
  { name: 'Test Patient Elena', age: 48, gender: 'female', phone: '555-010-0016', address: '116 Demo Redwood Dr, Testville', bloodGroup: 'A-', emergencyContact: { name: 'Test Contact Mateo', relation: 'Spouse', phone: '555-020-0016' } },
  { name: 'Test Patient Ishaan', age: 12, gender: 'male', phone: '555-010-0017', address: '117 Demo Sequoia Way, Testville', bloodGroup: 'O+', emergencyContact: { name: 'Test Contact Pooja', relation: 'Mother', phone: '555-020-0017' } },
  { name: 'Test Patient Nora', age: 37, gender: 'female', phone: '555-010-0018', address: '118 Demo Juniper St, Testville', bloodGroup: 'AB+', emergencyContact: { name: 'Test Contact Leo', relation: 'Spouse', phone: '555-020-0018' } },
  { name: 'Test Patient Dev', age: 54, gender: 'male', phone: '555-010-0019', address: '119 Demo Laurel Rd, Testville', bloodGroup: 'B-', emergencyContact: { name: 'Test Contact Tara', relation: 'Daughter', phone: '555-020-0019' } },
  { name: 'Test Patient Aria', age: 23, gender: 'female', phone: '555-010-0020', address: '120 Demo Acacia Ave, Testville', bloodGroup: 'Unknown', emergencyContact: { name: 'Test Contact Julian', relation: 'Father', phone: '555-020-0020' } },
];

const DEMO_WARDS = [
  { ward: 'General Ward', prefix: 'GEN', count: 5 },
  { ward: 'ICU', prefix: 'ICU', count: 5 },
  { ward: 'Pediatrics Ward', prefix: 'PED', count: 5 },
];

const buildDemoBeds = (now) => {
  const beds = [];
  for (const { ward, prefix, count } of DEMO_WARDS) {
    for (let i = 1; i <= count; i += 1) {
      beds.push({
        ward,
        bedNumber: `${prefix}-${String(i).padStart(2, '0')}`,
        status: 'available',
        currentAdmission: null,
        statusChangedAt: now,
      });
    }
  }
  return beds;
};

const runSeed = async () => {
  try {
    await connectDB();

    const now = new Date();
    const { start: todayStart, dateKey: todayKey } = getUTCDayBounds(now);
    const demoEmails = DEMO_USERS.map((u) => u.email);
    const demoWards = DEMO_WARDS.map((w) => w.ward);

    // Find existing demo records so related Phase 2 docs are cleared cleanly
    const [existingDemoUsers, existingDemoPatients, existingDemoBeds] = await Promise.all([
      User.find({ email: { $in: demoEmails } }).select('_id').lean(),
      Patient.find({ phone: /^555-010-/ }).select('_id').lean(),
      Bed.find({ ward: { $in: demoWards } }).select('_id').lean(),
    ]);

    const oldUserIds = existingDemoUsers.map((u) => u._id);
    const oldPatientIds = existingDemoPatients.map((p) => p._id);
    const oldBedIds = existingDemoBeds.map((b) => b._id);

    await Promise.all([
      FollowUp.deleteMany({ patient: { $in: oldPatientIds } }),
      Admission.deleteMany({
        $or: [{ patient: { $in: oldPatientIds } }, { bed: { $in: oldBedIds } }],
      }),
      Appointment.deleteMany({
        $or: [{ patient: { $in: oldPatientIds } }, { doctor: { $in: oldUserIds } }],
      }),
      Counter.deleteMany({ _id: new RegExp(`^appt_token_.*_${todayKey}$`) }),
    ]);

    await Promise.all([
      User.deleteMany({ email: { $in: demoEmails } }),
      Patient.deleteMany({ phone: /^555-010-/ }),
      Bed.deleteMany({ ward: { $in: demoWards } }),
    ]);

    // Sync UHID counter with any remaining non-demo patients for the current year
    const year = now.getUTCFullYear();
    const counterKey = `patient_uhid_${year}`;
    const latestRemaining = await Patient.findOne({ uhid: new RegExp(`^HMS-${year}-`) })
      .sort({ uhid: -1 })
      .select('uhid')
      .lean();
    const maxRemainingSeq = latestRemaining ? parseUHIDSequence(latestRemaining.uhid) : 0;
    await Counter.findOneAndUpdate(
      { _id: counterKey },
      { $set: { seq: maxRemainingSeq } },
      { upsert: true }
    );

    // 1. Seed demo staff users
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, salt);
    const userDocs = DEMO_USERS.map((u) => ({
      ...u,
      passwordHash,
      isActive: true,
    }));
    const createdUsers = await User.insertMany(userDocs);
    const userByEmail = new Map(createdUsers.map((u) => [u.email, u]));
    const adminUser = userByEmail.get('admin@hms.demo');
    const receptionistUser = userByEmail.get('receptionist@hms.demo');
    const doctor1 = userByEmail.get('doctor@hms.demo');
    const doctor2 = userByEmail.get('doctor2@hms.demo');
    const nurseUser = userByEmail.get('nurse@hms.demo');

    // 2. Seed 20 fake patients with generated UHIDs
    const createdPatients = [];
    for (const p of DEMO_PATIENTS) {
      const uhid = await generateUHID(year);
      const patient = await Patient.create({ ...p, uhid });
      createdPatients.push(patient);
    }

    // 3. Seed 15 beds across 3 wards
    const createdBeds = await Bed.insertMany(buildDemoBeds(now));
    const bedByNumber = new Map(createdBeds.map((b) => [b.bedNumber, b]));

    // Configure 2 beds in cleaning (one over 2 hours, one under 2 hours)
    const cleaningRecentBed = bedByNumber.get('GEN-03');
    cleaningRecentBed.status = 'cleaning';
    cleaningRecentBed.statusChangedAt = new Date(now.getTime() - 35 * 60 * 1000);
    await cleaningRecentBed.save();

    const cleaningOverdueBed = bedByNumber.get('ICU-03');
    cleaningOverdueBed.status = 'cleaning';
    cleaningOverdueBed.statusChangedAt = new Date(now.getTime() - 3.5 * 60 * 60 * 1000);
    await cleaningOverdueBed.save();

    // 4. Seed 6 active admissions occupying 6 beds
    const activeAdmissionSpecs = [
      {
        patient: createdPatients[0]._id,
        bed: bedByNumber.get('GEN-01'),
        admitDate: addUTCDays(now, -2),
        expectedDischargeDate: now,
        diagnosis: 'Demo Observation - Viral Fever',
        isHighRisk: false,
      },
      {
        patient: createdPatients[1]._id,
        bed: bedByNumber.get('GEN-02'),
        admitDate: now,
        expectedDischargeDate: addUTCDays(now, 2),
        diagnosis: 'Demo Post-Op Recovery',
        isHighRisk: false,
      },
      {
        patient: createdPatients[2]._id,
        bed: bedByNumber.get('ICU-01'),
        admitDate: addUTCDays(now, -3),
        expectedDischargeDate: addUTCDays(now, 1),
        diagnosis: 'Demo Cardiac Monitoring',
        isHighRisk: true,
      },
      {
        patient: createdPatients[3]._id,
        bed: bedByNumber.get('ICU-02'),
        admitDate: now,
        expectedDischargeDate: addUTCDays(now, 3),
        diagnosis: 'Demo Respiratory Support',
        isHighRisk: true,
      },
      {
        patient: createdPatients[4]._id,
        bed: bedByNumber.get('PED-01'),
        admitDate: addUTCDays(now, -1),
        expectedDischargeDate: addUTCDays(now, 1),
        diagnosis: 'Demo Dehydration Care',
        isHighRisk: false,
      },
      {
        patient: createdPatients[5]._id,
        bed: bedByNumber.get('PED-02'),
        admitDate: addUTCDays(now, -1),
        expectedDischargeDate: addUTCDays(now, 4),
        diagnosis: 'Demo Orthopedic Traction',
        isHighRisk: false,
      },
    ];

    const createdActiveAdmissions = [];
    for (const spec of activeAdmissionSpecs) {
      const admission = await Admission.create({
        patient: spec.patient,
        bed: spec.bed._id,
        admitDate: spec.admitDate,
        expectedDischargeDate: spec.expectedDischargeDate,
        diagnosis: spec.diagnosis,
        isHighRisk: spec.isHighRisk,
        admittedBy: nurseUser._id,
      });
      spec.bed.status = 'occupied';
      spec.bed.currentAdmission = admission._id;
      spec.bed.statusChangedAt = spec.admitDate;
      await spec.bed.save();
      createdActiveAdmissions.push(admission);
    }

    // 5. Seed 15 appointments today across doctors & flow stages (some waiting 40+ minutes)
    const minutesAgo = (mins) => new Date(now.getTime() - mins * 60 * 1000);
    const slotTimeToday = (hour, minute = 0) =>
      new Date(todayStart.getTime() + hour * 60 * 60 * 1000 + minute * 60 * 1000);

    const appointmentSpecs = [
      // Waiting (some 40+ mins)
      { patientIdx: 6, doctor: doctor1, token: 1, slot: [8, 30], status: 'checked_in', flowStage: 'waiting', waitMins: 52, reason: 'Demo Fever Checkup', department: 'General Medicine' },
      { patientIdx: 7, doctor: doctor2, token: 1, slot: [8, 45], status: 'checked_in', flowStage: 'waiting', waitMins: 44, reason: 'Demo Chest Tightness', department: 'Cardiology' },
      { patientIdx: 8, doctor: doctor1, token: 2, slot: [9, 0], status: 'checked_in', flowStage: 'waiting', waitMins: 18, reason: 'Demo Follow-up BP', department: 'General Medicine' },
      { patientIdx: 9, doctor: doctor2, token: 2, slot: [9, 15], status: 'checked_in', flowStage: 'waiting', waitMins: 9, reason: 'Demo Migraine Consult', department: 'Neurology' },
      // Consultation
      { patientIdx: 10, doctor: doctor1, token: 3, slot: [9, 30], status: 'in_consultation', flowStage: 'consultation', waitMins: 14, reason: 'Demo Diabetes Review', department: 'General Medicine' },
      { patientIdx: 11, doctor: doctor2, token: 3, slot: [9, 45], status: 'in_consultation', flowStage: 'consultation', waitMins: 26, reason: 'Demo ECG Review', department: 'Cardiology' },
      { patientIdx: 12, doctor: doctor1, token: 4, slot: [10, 0], status: 'in_consultation', flowStage: 'consultation', waitMins: 41, reason: 'Demo Joint Pain', department: 'Orthopedics' },
      // Lab
      { patientIdx: 13, doctor: doctor2, token: 4, slot: [10, 15], status: 'completed', flowStage: 'lab', waitMins: 33, reason: 'Demo Blood Panel', department: 'Cardiology' },
      { patientIdx: 14, doctor: doctor1, token: 5, slot: [10, 30], status: 'completed', flowStage: 'lab', waitMins: 12, reason: 'Demo Lipid Profile', department: 'General Medicine' },
      // Pharmacy
      { patientIdx: 15, doctor: doctor2, token: 5, slot: [10, 45], status: 'completed', flowStage: 'pharmacy', waitMins: 19, reason: 'Demo Prescription Pickup', department: 'Cardiology' },
      { patientIdx: 16, doctor: doctor1, token: 6, slot: [11, 0], status: 'completed', flowStage: 'pharmacy', waitMins: 7, reason: 'Demo Pediatric Syrup', department: 'Pediatrics' },
      // Billing
      { patientIdx: 17, doctor: doctor2, token: 6, slot: [11, 15], status: 'completed', flowStage: 'billing', waitMins: 11, reason: 'Demo Outpatient Billing', department: 'General Medicine' },
      // Done
      { patientIdx: 18, doctor: doctor1, token: 7, slot: [11, 30], status: 'completed', flowStage: 'done', waitMins: 4, reason: 'Demo Annual Screening', department: 'General Medicine' },
      // Booked (not checked in yet)
      { patientIdx: 19, doctor: doctor1, token: 8, slot: [14, 0], status: 'booked', flowStage: 'waiting', waitMins: null, reason: 'Demo Afternoon Visit', department: 'General Medicine' },
      { patientIdx: 0, doctor: doctor2, token: 7, slot: [14, 30], status: 'booked', flowStage: 'waiting', waitMins: null, reason: 'Demo Cardiology Consult', department: 'Cardiology' },
    ];

    const appointmentDocs = appointmentSpecs.map((spec) => {
      const checkedIn = spec.status !== 'booked';
      const stageHistory = [];
      if (checkedIn) {
        const checkInTime = minutesAgo(spec.waitMins + 15);
        stageHistory.push({ stage: 'waiting', at: checkInTime, by: receptionistUser._id });
        if (spec.flowStage !== 'waiting') {
          stageHistory.push({
            stage: spec.flowStage,
            at: minutesAgo(spec.waitMins),
            by: spec.doctor._id,
          });
        } else {
          // Ensure latest stageHistory entry reflects exact waiting time
          stageHistory[0].at = minutesAgo(spec.waitMins);
        }
      }

      return {
        patient: createdPatients[spec.patientIdx]._id,
        doctor: spec.doctor._id,
        dateTime: slotTimeToday(spec.slot[0], spec.slot[1]),
        reason: spec.reason,
        department: spec.department,
        tokenNumber: spec.token,
        status: spec.status,
        flowStage: spec.flowStage,
        stageHistory,
        checkedInAt: checkedIn ? stageHistory[0].at : null,
      };
    });

    const createdAppointments = await Appointment.insertMany(appointmentDocs);

    await Promise.all([
      Counter.findOneAndUpdate(
        { _id: `appt_token_${doctor1._id}_${todayKey}` },
        { $set: { seq: 8 } },
        { upsert: true }
      ),
      Counter.findOneAndUpdate(
        { _id: `appt_token_${doctor2._id}_${todayKey}` },
        { $set: { seq: 7 } },
        { upsert: true }
      ),
    ]);

    // 6. Seed 10 discharged historical admissions + 10 FollowUps
    const followUpSpecs = [
      {
        patientIdx: 6,
        bedKey: 'GEN-04',
        admitDaysAgo: 10,
        dischargeDaysAgo: 7,
        diagnosis: 'Demo Post-Angioplasty Care',
        isHighRisk: true,
        dueDaysOffset: -6,
        status: 'called',
        attempts: [
          { calledBy: nurseUser._id, calledAt: addUTCDays(now, -5), outcome: 'no_answer', note: 'Demo call 1 - rang no answer' },
          { calledBy: nurseUser._id, calledAt: addUTCDays(now, -3), outcome: 'no_answer', note: 'Demo call 2 - voicemail left' },
        ],
      },
      {
        patientIdx: 7,
        bedKey: 'GEN-05',
        admitDaysAgo: 9,
        dischargeDaysAgo: 5,
        diagnosis: 'Demo Pneumonia Recovery',
        isHighRisk: false,
        dueDaysOffset: -4,
        status: 'not_reachable',
        attempts: [
          { calledBy: receptionistUser._id, calledAt: addUTCDays(now, -3), outcome: 'no_answer', note: 'Demo attempt 1' },
          { calledBy: nurseUser._id, calledAt: addUTCDays(now, -2), outcome: 'no_answer', note: 'Demo attempt 2' },
          { calledBy: nurseUser._id, calledAt: addUTCDays(now, -1), outcome: 'wrong_number', note: 'Demo attempt 3 - unreachable' },
        ],
      },
      {
        patientIdx: 8,
        bedKey: 'ICU-04',
        admitDaysAgo: 5,
        dischargeDaysAgo: 2,
        diagnosis: 'Demo Stroke Monitoring',
        isHighRisk: true,
        dueDaysOffset: -1,
        status: 'pending',
        attempts: [],
      },
      {
        patientIdx: 9,
        bedKey: 'ICU-05',
        admitDaysAgo: 4,
        dischargeDaysAgo: 0,
        diagnosis: 'Demo Sepsis Follow-Up',
        isHighRisk: true,
        dueDaysOffset: 0,
        status: 'pending',
        attempts: [],
      },
      {
        patientIdx: 10,
        bedKey: 'PED-03',
        admitDaysAgo: 3,
        dischargeDaysAgo: 0,
        diagnosis: 'Demo Appendectomy Recovery',
        isHighRisk: false,
        dueDaysOffset: 0,
        status: 'called',
        attempts: [
          { calledBy: nurseUser._id, calledAt: minutesAgo(90), outcome: 'no_answer', note: 'Demo morning call missed' },
        ],
      },
      {
        patientIdx: 11,
        bedKey: 'PED-04',
        admitDaysAgo: 6,
        dischargeDaysAgo: 3,
        diagnosis: 'Demo Asthma Exacerbation',
        isHighRisk: false,
        dueDaysOffset: 0,
        status: 'reached',
        attempts: [
          { calledBy: receptionistUser._id, calledAt: addUTCDays(now, -1), outcome: 'no_answer', note: 'Demo callback 1' },
          { calledBy: nurseUser._id, calledAt: minutesAgo(45), outcome: 'reached', note: 'Demo patient feeling better' },
        ],
      },
      {
        patientIdx: 12,
        bedKey: 'PED-05',
        admitDaysAgo: 4,
        dischargeDaysAgo: 1,
        diagnosis: 'Demo Diabetic Ketoacidosis',
        isHighRisk: true,
        dueDaysOffset: 1,
        status: 'pending',
        attempts: [],
      },
      {
        patientIdx: 13,
        bedKey: 'GEN-04',
        admitDaysAgo: 5,
        dischargeDaysAgo: 2,
        diagnosis: 'Demo Knee Arthroplasty',
        isHighRisk: false,
        dueDaysOffset: 2,
        status: 'pending',
        nextCallDate: addUTCDays(now, 2),
        attempts: [
          { calledBy: receptionistUser._id, calledAt: addUTCDays(now, -1), outcome: 'rescheduled', note: 'Demo requested call in 2 days' },
        ],
      },
      {
        patientIdx: 14,
        bedKey: 'GEN-05',
        admitDaysAgo: 3,
        dischargeDaysAgo: 1,
        diagnosis: 'Demo Fracture Observation',
        isHighRisk: false,
        dueDaysOffset: 5,
        status: 'pending',
        attempts: [],
      },
      {
        patientIdx: 15,
        bedKey: 'ICU-04',
        admitDaysAgo: 8,
        dischargeDaysAgo: 4,
        diagnosis: 'Demo Hypertensive Crisis',
        isHighRisk: false,
        dueDaysOffset: -2,
        status: 'completed',
        attempts: [
          { calledBy: doctor1._id, calledAt: addUTCDays(now, -2), outcome: 'reached', note: 'Demo vitals stable, completed' },
        ],
      },
    ];

    const createdFollowUps = [];
    for (const spec of followUpSpecs) {
      const admitDate = addUTCDays(now, -spec.admitDaysAgo);
      const dischargeDate = spec.dischargeDaysAgo === 0 ? now : addUTCDays(now, -spec.dischargeDaysAgo);
      const admission = await Admission.create({
        patient: createdPatients[spec.patientIdx]._id,
        bed: bedByNumber.get(spec.bedKey)._id,
        admitDate,
        expectedDischargeDate: dischargeDate,
        dischargeDate,
        diagnosis: spec.diagnosis,
        isHighRisk: spec.isHighRisk,
        dischargeNotes: 'Demo discharge summary - follow up as scheduled.',
        admittedBy: nurseUser._id,
        dischargedBy: adminUser._id,
      });

      const dueDate = spec.dueDaysOffset === 0 ? now : addUTCDays(now, spec.dueDaysOffset);
      const priorityResult = calculateFollowUpPriority(
        {
          dueDate,
          isHighRisk: spec.isHighRisk,
          attempts: spec.attempts,
          status: spec.status,
        },
        now
      );

      const followUp = await FollowUp.create({
        patient: createdPatients[spec.patientIdx]._id,
        admission: admission._id,
        dueDate,
        isHighRisk: spec.isHighRisk,
        priority: priorityResult.label,
        status: spec.status,
        attempts: spec.attempts,
        nextCallDate: spec.nextCallDate || null,
      });
      createdFollowUps.push(followUp);
    }

    console.log('Seed completed successfully:');
    console.log(`- Users created: ${createdUsers.length} (password: ${DEMO_PASSWORD})`);
    console.log(`- Patients created: ${createdPatients.length}`);
    console.log(`- Beds created: ${createdBeds.length} across ${DEMO_WARDS.length} wards (6 occupied, 2 cleaning, 7 available)`);
    console.log(`- Active admissions created: ${createdActiveAdmissions.length}`);
    console.log(`- Appointments created for today: ${createdAppointments.length}`);
    console.log(`- Follow-ups created: ${createdFollowUps.length}`);
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
};

runSeed();
