const Appointment = require('../models/Appointment');
const { FLOW_STAGES, ALLOWED_STATUS_TRANSITIONS } = require('../models/Appointment');
const Patient = require('../models/Patient');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { getUTCDayBounds } = require('../utils/dateHelpers');
const { generateTokenNumber } = require('../utils/generateTokenNumber');

const RECEPTIONIST_ALLOWED_TARGET_STATUSES = ['checked_in', 'cancelled', 'no_show'];
const CLINICAL_ALLOWED_TARGET_STATUSES = ['in_consultation', 'completed'];

/**
 * Compute elapsed whole minutes since the latest stageHistory entry (or checkedInAt fallback).
 * @param {object} appointmentDoc
 * @param {Date} [now]
 * @returns {number}
 */
const computeMinutesInStage = (appointmentDoc, now = new Date()) => {
  const history = Array.isArray(appointmentDoc.stageHistory) ? appointmentDoc.stageHistory : [];
  const latestEntry = history.length > 0 ? history[history.length - 1] : null;
  const referenceTime = (latestEntry && latestEntry.at) || appointmentDoc.checkedInAt;

  if (!referenceTime) {
    return 0;
  }

  return Math.max(0, Math.floor((now.getTime() - new Date(referenceTime).getTime()) / 60000));
};

const toAppointmentResponse = (doc, now = new Date()) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.__v;
  obj.minutesInStage = computeMinutesInStage(obj, now);
  return obj;
};

/**
 * POST /api/appointments
 * Book a new appointment with auto-generated daily per-doctor tokenNumber (admin, receptionist).
 */
const createAppointment = asyncHandler(async (req, res) => {
  const { patient: patientId, doctor: doctorId, dateTime, reason, department, notes } = req.body;
  const parsedDate = new Date(dateTime);

  const [patient, doctor] = await Promise.all([
    Patient.findOne({ _id: patientId, isDeleted: false }),
    User.findById(doctorId).select('-passwordHash'),
  ]);

  if (!patient) {
    throw new AppError('Patient not found', 404);
  }

  if (!doctor || doctor.role !== 'doctor' || !doctor.isActive) {
    throw new AppError('Selected doctor is invalid or inactive', 400);
  }

  const existingSlot = await Appointment.findOne({
    doctor: doctorId,
    dateTime: parsedDate,
    status: { $nin: ['cancelled', 'no_show'] },
  });

  if (existingSlot) {
    throw new AppError('Doctor already has an appointment booked at this date and time', 409);
  }

  const tokenNumber = await generateTokenNumber(doctorId, parsedDate);

  const appointment = await Appointment.create({
    patient: patientId,
    doctor: doctorId,
    dateTime: parsedDate,
    reason: reason ? reason.trim() : '',
    department: department ? department.trim() : '',
    notes: notes ? notes.trim() : '',
    tokenNumber,
    status: 'booked',
    flowStage: 'waiting',
    stageHistory: [],
    checkedInAt: null,
  });

  await appointment.populate([
    { path: 'patient', select: 'uhid name phone age gender' },
    { path: 'doctor', select: 'name email role' },
  ]);

  req.auditPatientId = patient._id;

  res.status(201).json({
    success: true,
    message: 'Appointment booked successfully',
    data: toAppointmentResponse(appointment),
  });
});

/**
 * GET /api/appointments
 * List appointments filtered by date, doctor, and status with pagination.
 */
const getAppointments = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.date) {
    const { start, end } = getUTCDayBounds(req.query.date);
    filter.dateTime = { $gte: start, $lte: end };
  }
  if (req.query.doctor) {
    filter.doctor = req.query.doctor;
  }
  if (req.query.status) {
    filter.status = req.query.status;
  }

  const [appointments, total] = await Promise.all([
    Appointment.find(filter)
      .populate('patient', 'uhid name phone age gender')
      .populate('doctor', 'name email role')
      .sort({ dateTime: 1, tokenNumber: 1 })
      .skip(skip)
      .limit(limit),
    Appointment.countDocuments(filter),
  ]);

  const now = new Date();
  res.status(200).json({
    success: true,
    data: appointments.map((doc) => toAppointmentResponse(doc, now)),
    pagination: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

/**
 * PATCH /api/appointments/:id/status
 * Update appointment status with state-transition validation and role checks.
 */
const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const { status: nextStatus } = req.body;
  const appointment = await Appointment.findById(req.params.id);

  if (!appointment) {
    throw new AppError('Appointment not found', 404);
  }

  const allowedNext = ALLOWED_STATUS_TRANSITIONS[appointment.status] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new AppError(
      `Invalid status transition from '${appointment.status}' to '${nextStatus}'. Allowed transitions: ${
        allowedNext.length ? allowedNext.join(', ') : 'none'
      }`,
      400
    );
  }

  const { role } = req.user;
  if (role === 'receptionist' && !RECEPTIONIST_ALLOWED_TARGET_STATUSES.includes(nextStatus)) {
    throw new AppError(
      `Role 'receptionist' is not authorized to transition appointment to '${nextStatus}'`,
      403
    );
  }
  if ((role === 'doctor' || role === 'nurse') && !CLINICAL_ALLOWED_TARGET_STATUSES.includes(nextStatus)) {
    throw new AppError(
      `Role '${role}' is not authorized to transition appointment to '${nextStatus}'`,
      403
    );
  }

  const now = new Date();
  appointment.status = nextStatus;

  if (nextStatus === 'checked_in') {
    appointment.checkedInAt = now;
    appointment.flowStage = 'waiting';
    appointment.stageHistory.push({ stage: 'waiting', at: now, by: req.user._id });
  } else if (nextStatus === 'in_consultation') {
    appointment.flowStage = 'consultation';
    appointment.stageHistory.push({ stage: 'consultation', at: now, by: req.user._id });
  }

  await appointment.save();
  await appointment.populate([
    { path: 'patient', select: 'uhid name phone age gender' },
    { path: 'doctor', select: 'name email role' },
  ]);

  req.auditPatientId = appointment.patient._id || appointment.patient;

  res.status(200).json({
    success: true,
    message: `Appointment status updated to '${nextStatus}'`,
    data: toAppointmentResponse(appointment, now),
  });
});

/**
 * PATCH /api/appointments/:id/stage
 * Move an appointment between live flow stages and append to stageHistory.
 */
const updateAppointmentStage = asyncHandler(async (req, res) => {
  const targetStage = req.body.flowStage || req.body.stage;
  const appointment = await Appointment.findById(req.params.id);

  if (!appointment) {
    throw new AppError('Appointment not found', 404);
  }

  if (['cancelled', 'no_show'].includes(appointment.status)) {
    throw new AppError(
      `Cannot update flow stage for an appointment with status '${appointment.status}'`,
      400
    );
  }

  const now = new Date();
  appointment.flowStage = targetStage;
  appointment.stageHistory.push({
    stage: targetStage,
    at: now,
    by: req.user._id,
  });

  await appointment.save();
  await appointment.populate([
    { path: 'patient', select: 'uhid name phone age gender' },
    { path: 'doctor', select: 'name email role' },
  ]);

  req.auditPatientId = appointment.patient._id || appointment.patient;

  res.status(200).json({
    success: true,
    message: `Appointment moved to '${targetStage}' stage`,
    data: toAppointmentResponse(appointment, now),
  });
});

/**
 * GET /api/appointments/flow
 * Return today's active patients grouped by flowStage with minutesInStage computed.
 */
const getAppointmentFlow = asyncHandler(async (_req, res) => {
  const now = new Date();
  const { start, end, dateKey } = getUTCDayBounds(now);

  const appointments = await Appointment.find({
    dateTime: { $gte: start, $lte: end },
    status: { $nin: ['cancelled', 'no_show'] },
    $or: [
      { status: { $in: ['checked_in', 'in_consultation', 'completed'] } },
      { 'stageHistory.0': { $exists: true } },
    ],
  })
    .populate('patient', 'uhid name phone age gender')
    .populate('doctor', 'name email role')
    .sort({ tokenNumber: 1, dateTime: 1 });

  const grouped = {};
  const counts = { total: 0 };
  for (const stage of FLOW_STAGES) {
    grouped[stage] = [];
    counts[stage] = 0;
  }

  for (const doc of appointments) {
    const item = toAppointmentResponse(doc, now);
    const stageKey = FLOW_STAGES.includes(item.flowStage) ? item.flowStage : 'waiting';
    grouped[stageKey].push(item);
    counts[stageKey] += 1;
    counts.total += 1;
  }

  res.status(200).json({
    success: true,
    date: dateKey,
    counts,
    data: grouped,
  });
});

module.exports = {
  createAppointment,
  getAppointments,
  updateAppointmentStatus,
  updateAppointmentStage,
  getAppointmentFlow,
  computeMinutesInStage,
};
