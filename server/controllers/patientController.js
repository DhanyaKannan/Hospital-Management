const Patient = require('../models/Patient');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { generateUHID } = require('../utils/generateUHID');

/**
 * Strip clinical notes when the requesting user is a receptionist.
 * @param {object} patientDoc
 * @param {string} role
 * @returns {object}
 */
const sanitizePatientForRole = (patientDoc, role) => {
  const obj = typeof patientDoc.toObject === 'function' ? patientDoc.toObject() : { ...patientDoc };
  delete obj.__v;

  if (role === 'receptionist') {
    delete obj.clinicalNotes;
  }

  return obj;
};

/**
 * POST /api/patients
 * Register a new patient with an auto-generated UHID (admin, receptionist).
 */
const createPatient = asyncHandler(async (req, res) => {
  const { name, age, gender, phone, address, bloodGroup, emergencyContact, clinicalNotes } = req.body;

  const uhid = await generateUHID();

  const patientPayload = {
    uhid,
    name: name.trim(),
    age: Number(age),
    gender: gender.toLowerCase().trim(),
    phone: phone.trim(),
    address: address ? address.trim() : '',
    bloodGroup: bloodGroup || 'Unknown',
    emergencyContact: emergencyContact
      ? {
          name: emergencyContact.name ? emergencyContact.name.trim() : '',
          relation: emergencyContact.relation ? emergencyContact.relation.trim() : '',
          phone: emergencyContact.phone ? emergencyContact.phone.trim() : '',
        }
      : {},
  };

  if (req.user.role === 'admin' && typeof clinicalNotes === 'string') {
    patientPayload.clinicalNotes = clinicalNotes.trim();
  }

  const patient = await Patient.create(patientPayload);
  req.auditPatientId = patient._id;

  res.status(201).json({
    success: true,
    message: 'Patient registered successfully',
    data: sanitizePatientForRole(patient, req.user.role),
  });
});

/**
 * GET /api/patients
 * Search active (non-deleted) patients by name, phone, or UHID with pagination.
 */
const getPatients = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const skip = (page - 1) * limit;

  const filter = { isDeleted: false };

  if (req.query.search && req.query.search.trim()) {
    const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { phone: regex }, { uhid: regex }];
  }

  const [patients, total] = await Promise.all([
    Patient.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Patient.countDocuments(filter),
  ]);

  const sanitized = patients.map((p) => sanitizePatientForRole(p, req.user.role));

  res.status(200).json({
    success: true,
    data: sanitized,
    pagination: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

/**
 * GET /api/patients/:id
 * Fetch a single non-deleted patient by ID (admin, receptionist, doctor, nurse).
 */
const getPatientById = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ _id: req.params.id, isDeleted: false });

  if (!patient) {
    throw new AppError('Patient not found', 404);
  }

  req.auditPatientId = patient._id;

  res.status(200).json({
    success: true,
    data: sanitizePatientForRole(patient, req.user.role),
  });
});

/**
 * PUT /api/patients/:id
 * Update patient registration details (admin, receptionist).
 */
const updatePatient = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ _id: req.params.id, isDeleted: false });

  if (!patient) {
    throw new AppError('Patient not found', 404);
  }

  const allowedFields = ['name', 'age', 'gender', 'phone', 'address', 'bloodGroup', 'emergencyContact'];
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      if (field === 'emergencyContact' && req.body.emergencyContact) {
        patient.emergencyContact = {
          name: req.body.emergencyContact.name ? req.body.emergencyContact.name.trim() : '',
          relation: req.body.emergencyContact.relation ? req.body.emergencyContact.relation.trim() : '',
          phone: req.body.emergencyContact.phone ? req.body.emergencyContact.phone.trim() : '',
        };
      } else if (typeof req.body[field] === 'string') {
        patient[field] = req.body[field].trim();
      } else {
        patient[field] = req.body[field];
      }
    }
  }

  if (req.user.role === 'admin' && typeof req.body.clinicalNotes === 'string') {
    patient.clinicalNotes = req.body.clinicalNotes.trim();
  }

  await patient.save();
  req.auditPatientId = patient._id;

  res.status(200).json({
    success: true,
    message: 'Patient updated successfully',
    data: sanitizePatientForRole(patient, req.user.role),
  });
});

/**
 * DELETE /api/patients/:id
 * Soft delete a patient record (admin only).
 */
const deletePatient = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ _id: req.params.id, isDeleted: false });

  if (!patient) {
    throw new AppError('Patient not found', 404);
  }

  patient.isDeleted = true;
  await patient.save();

  req.auditPatientId = patient._id;

  res.status(200).json({
    success: true,
    message: 'Patient deleted successfully',
  });
});

module.exports = {
  createPatient,
  getPatients,
  getPatientById,
  updatePatient,
  deletePatient,
};
