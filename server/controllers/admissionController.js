const mongoose = require('mongoose');
const Admission = require('../models/Admission');
const Bed = require('../models/Bed');
const FollowUp = require('../models/FollowUp');
const Patient = require('../models/Patient');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { addUTCDays } = require('../utils/dateHelpers');
const { calculateFollowUpPriority } = require('../services/followUpPriority');

const isUnsupportedTransactionError = (error) => {
  const msg = String((error && error.message) || '');
  return (
    error.code === 20 ||
    error.codeName === 'IllegalOperation' ||
    /transaction numbers are only allowed/i.test(msg) ||
    /replica set/i.test(msg) ||
    /sessions are not supported/i.test(msg)
  );
};

/**
 * POST /api/admissions
 * Admit a patient to an available bed (admin, doctor, nurse).
 */
const admitPatient = asyncHandler(async (req, res) => {
  const { patient: patientId, bed: bedId, expectedDischargeDate, diagnosis, isHighRisk, admitDate } =
    req.body;

  const [patient, bed, activeAdmission] = await Promise.all([
    Patient.findOne({ _id: patientId, isDeleted: false }),
    Bed.findById(bedId),
    Admission.findOne({ patient: patientId, dischargeDate: null }),
  ]);

  if (!patient) {
    throw new AppError('Patient not found', 404);
  }

  if (activeAdmission) {
    throw new AppError('Patient is already admitted to a bed', 409);
  }

  if (!bed) {
    throw new AppError('Bed not found', 404);
  }

  if (bed.status !== 'available' || bed.currentAdmission) {
    throw new AppError(
      `Bed ${bed.bedNumber} is not available for admission (current status: ${bed.status})`,
      409
    );
  }

  const now = new Date();
  const admission = await Admission.create({
    patient: patientId,
    bed: bedId,
    admitDate: admitDate ? new Date(admitDate) : now,
    expectedDischargeDate: expectedDischargeDate ? new Date(expectedDischargeDate) : null,
    diagnosis: diagnosis ? diagnosis.trim() : '',
    isHighRisk: Boolean(isHighRisk),
    admittedBy: req.user._id,
  });

  try {
    bed.status = 'occupied';
    bed.currentAdmission = admission._id;
    bed.statusChangedAt = now;
    await bed.save();
  } catch (err) {
    if (typeof Admission.deleteOne === 'function') {
      await Admission.deleteOne({ _id: admission._id }).catch(() => {});
    }
    throw err;
  }

  await admission.populate([
    { path: 'patient', select: 'uhid name phone age gender' },
    { path: 'bed', select: 'ward bedNumber status' },
  ]);

  req.auditPatientId = patient._id;

  res.status(201).json({
    success: true,
    message: 'Patient admitted successfully',
    data: admission,
  });
});

/**
 * GET /api/admissions?status=admitted|discharged
 * List admissions filtered by admitted or discharged status.
 */
const getAdmissions = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.status === 'admitted') {
    filter.dischargeDate = null;
  } else if (req.query.status === 'discharged') {
    filter.dischargeDate = { $ne: null };
  }

  const [admissions, total] = await Promise.all([
    Admission.find(filter)
      .populate('patient', 'uhid name phone age gender')
      .populate('bed', 'ward bedNumber status')
      .sort({ admitDate: -1 })
      .skip(skip)
      .limit(limit),
    Admission.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: admissions,
    pagination: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

/**
 * POST /api/admissions/:id/discharge
 * Discharge a patient: set dischargeDate, set bed to cleaning, and create a FollowUp record
 * atomically via MongoDB transaction when supported, or ordered updates with rollback.
 */
const dischargePatient = asyncHandler(async (req, res) => {
  const admission = await Admission.findById(req.params.id);
  if (!admission) {
    throw new AppError('Admission record not found', 404);
  }

  if (admission.dischargeDate) {
    throw new AppError('Patient is already discharged', 400);
  }

  const bed = await Bed.findById(admission.bed);
  if (!bed) {
    throw new AppError('Associated bed record not found', 404);
  }

  const { diagnosis, isHighRisk, followUpDueDate, dischargeNotes } = req.body;
  const now = new Date();
  const resolvedIsHighRisk =
    isHighRisk !== undefined ? Boolean(isHighRisk) : Boolean(admission.isHighRisk);
  const resolvedDueDate = followUpDueDate ? new Date(followUpDueDate) : addUTCDays(now, 3);
  const resolvedDiagnosis =
    diagnosis !== undefined ? diagnosis.trim() : admission.diagnosis || '';
  const resolvedNotes =
    dischargeNotes !== undefined ? dischargeNotes.trim() : admission.dischargeNotes || '';

  const initialPriority = calculateFollowUpPriority(
    {
      dueDate: resolvedDueDate,
      isHighRisk: resolvedIsHighRisk,
      attempts: [],
      status: 'pending',
    },
    now
  );

  const prevAdmissionState = {
    dischargeDate: admission.dischargeDate,
    diagnosis: admission.diagnosis,
    isHighRisk: admission.isHighRisk,
    dischargeNotes: admission.dischargeNotes,
    dischargedBy: admission.dischargedBy,
  };
  const prevBedState = {
    status: bed.status,
    currentAdmission: bed.currentAdmission,
    statusChangedAt: bed.statusChangedAt,
  };

  let createdFollowUp = null;

  const executeOrderedUpdatesWithRollback = async () => {
    let admissionSaved = false;
    let bedSaved = false;

    try {
      admission.dischargeDate = now;
      admission.diagnosis = resolvedDiagnosis;
      admission.isHighRisk = resolvedIsHighRisk;
      admission.dischargeNotes = resolvedNotes;
      admission.dischargedBy = req.user._id;
      await admission.save();
      admissionSaved = true;

      bed.status = 'cleaning';
      bed.currentAdmission = null;
      bed.statusChangedAt = now;
      await bed.save();
      bedSaved = true;

      createdFollowUp = await FollowUp.create({
        patient: admission.patient,
        admission: admission._id,
        dueDate: resolvedDueDate,
        isHighRisk: resolvedIsHighRisk,
        priority: initialPriority.label,
        status: 'pending',
        attempts: [],
      });
    } catch (err) {
      if (bedSaved) {
        bed.status = prevBedState.status;
        bed.currentAdmission = prevBedState.currentAdmission;
        bed.statusChangedAt = prevBedState.statusChangedAt;
        await bed.save().catch(() => {});
      }
      if (admissionSaved) {
        admission.dischargeDate = prevAdmissionState.dischargeDate;
        admission.diagnosis = prevAdmissionState.diagnosis;
        admission.isHighRisk = prevAdmissionState.isHighRisk;
        admission.dischargeNotes = prevAdmissionState.dischargeNotes;
        admission.dischargedBy = prevAdmissionState.dischargedBy;
        await admission.save().catch(() => {});
      }
      throw err;
    }
  };

  const canTryTransaction =
    typeof mongoose.startSession === 'function' &&
    mongoose.connection &&
    mongoose.connection.readyState === 1;

  if (canTryTransaction) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        admission.dischargeDate = now;
        admission.diagnosis = resolvedDiagnosis;
        admission.isHighRisk = resolvedIsHighRisk;
        admission.dischargeNotes = resolvedNotes;
        admission.dischargedBy = req.user._id;
        await admission.save({ session });

        bed.status = 'cleaning';
        bed.currentAdmission = null;
        bed.statusChangedAt = now;
        await bed.save({ session });

        const [followUpDoc] = await FollowUp.create(
          [
            {
              patient: admission.patient,
              admission: admission._id,
              dueDate: resolvedDueDate,
              isHighRisk: resolvedIsHighRisk,
              priority: initialPriority.label,
              status: 'pending',
              attempts: [],
            },
          ],
          { session }
        );
        createdFollowUp = followUpDoc;
      });
    } catch (err) {
      if (isUnsupportedTransactionError(err)) {
        await executeOrderedUpdatesWithRollback();
      } else {
        throw err;
      }
    } finally {
      await session.endSession();
    }
  } else {
    await executeOrderedUpdatesWithRollback();
  }

  req.auditPatientId = admission.patient;

  res.status(200).json({
    success: true,
    message: 'Patient discharged successfully',
    data: {
      admission,
      bed,
      followUp: createdFollowUp,
    },
  });
});

module.exports = {
  admitPatient,
  getAdmissions,
  dischargePatient,
};
