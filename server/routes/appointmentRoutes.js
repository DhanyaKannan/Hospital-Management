const express = require('express');
const { body, param, query } = require('express-validator');
const {
  createAppointment,
  getAppointments,
  updateAppointmentStatus,
  updateAppointmentStage,
  getAppointmentFlow,
} = require('../controllers/appointmentController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { audit } = require('../middleware/audit');
const { validate } = require('../middleware/validate');
const { APPOINTMENT_STATUSES, FLOW_STAGES } = require('../models/Appointment');

const router = express.Router();

const createAppointmentValidation = [
  body('patient')
    .notEmpty()
    .withMessage('Patient ID is required')
    .isMongoId()
    .withMessage('Invalid patient ID'),
  body('doctor')
    .notEmpty()
    .withMessage('Doctor ID is required')
    .isMongoId()
    .withMessage('Invalid doctor ID'),
  body('dateTime')
    .notEmpty()
    .withMessage('Appointment dateTime is required')
    .isISO8601()
    .withMessage('dateTime must be a valid ISO 8601 date/time'),
  body('reason')
    .optional()
    .isString()
    .withMessage('Reason must be a string')
    .isLength({ max: 500 })
    .withMessage('Reason cannot exceed 500 characters'),
  body('department')
    .optional()
    .isString()
    .withMessage('Department must be a string')
    .isLength({ max: 100 })
    .withMessage('Department cannot exceed 100 characters'),
  body('notes')
    .optional()
    .isString()
    .withMessage('Notes must be a string')
    .isLength({ max: 1000 })
    .withMessage('Notes cannot exceed 1000 characters'),
];

const listAppointmentsValidation = [
  query('date')
    .optional({ values: 'falsy' })
    .isISO8601()
    .withMessage('date filter must be a valid ISO date (e.g. YYYY-MM-DD)'),
  query('doctor')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('doctor filter must be a valid ID'),
  query('status')
    .optional({ values: 'falsy' })
    .isIn(APPOINTMENT_STATUSES)
    .withMessage(`status filter must be one of: ${APPOINTMENT_STATUSES.join(', ')}`),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
];

const updateStatusValidation = [
  param('id').isMongoId().withMessage('Invalid appointment ID'),
  body('status')
    .trim()
    .notEmpty()
    .withMessage('Status is required')
    .isIn(APPOINTMENT_STATUSES)
    .withMessage(`Status must be one of: ${APPOINTMENT_STATUSES.join(', ')}`),
];

const updateStageValidation = [
  param('id').isMongoId().withMessage('Invalid appointment ID'),
  body().custom((_value, { req }) => {
    const stage = req.body.flowStage || req.body.stage;
    if (!stage || typeof stage !== 'string') {
      throw new Error('flowStage is required');
    }
    if (!FLOW_STAGES.includes(stage.trim())) {
      throw new Error(`flowStage must be one of: ${FLOW_STAGES.join(', ')}`);
    }
    req.body.flowStage = stage.trim();
    return true;
  }),
];

router.use(protect);

router.get(
  '/flow',
  authorize('admin', 'receptionist', 'doctor', 'nurse'),
  getAppointmentFlow
);

router.post(
  '/',
  authorize('admin', 'receptionist'),
  audit('CREATE_APPOINTMENT', 'appointment'),
  createAppointmentValidation,
  validate,
  createAppointment
);

router.get(
  '/',
  authorize('admin', 'receptionist', 'doctor', 'nurse'),
  listAppointmentsValidation,
  validate,
  getAppointments
);

router.patch(
  '/:id/status',
  authorize('admin', 'receptionist', 'doctor', 'nurse'),
  audit('UPDATE_APPOINTMENT_STATUS', 'appointment'),
  updateStatusValidation,
  validate,
  updateAppointmentStatus
);

router.patch(
  '/:id/stage',
  authorize('admin', 'receptionist', 'doctor', 'nurse'),
  audit('UPDATE_APPOINTMENT_STAGE', 'appointment'),
  updateStageValidation,
  validate,
  updateAppointmentStage
);

module.exports = router;
