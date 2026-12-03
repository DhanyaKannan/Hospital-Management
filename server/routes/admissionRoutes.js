const express = require('express');
const { body, param, query } = require('express-validator');
const {
  admitPatient,
  getAdmissions,
  dischargePatient,
} = require('../controllers/admissionController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { audit } = require('../middleware/audit');
const { validate } = require('../middleware/validate');

const router = express.Router();

const admitValidation = [
  body('patient')
    .notEmpty()
    .withMessage('Patient ID is required')
    .isMongoId()
    .withMessage('Invalid patient ID'),
  body('bed')
    .notEmpty()
    .withMessage('Bed ID is required')
    .isMongoId()
    .withMessage('Invalid bed ID'),
  body('admitDate')
    .optional()
    .isISO8601()
    .withMessage('admitDate must be a valid ISO 8601 date'),
  body('expectedDischargeDate')
    .optional({ values: 'null' })
    .isISO8601()
    .withMessage('expectedDischargeDate must be a valid ISO 8601 date'),
  body('diagnosis')
    .optional()
    .isString()
    .withMessage('Diagnosis must be a string')
    .isLength({ max: 500 })
    .withMessage('Diagnosis cannot exceed 500 characters'),
  body('isHighRisk')
    .optional()
    .isBoolean()
    .withMessage('isHighRisk must be a boolean'),
];

const listAdmissionsValidation = [
  query('status')
    .optional({ values: 'falsy' })
    .isIn(['admitted', 'discharged'])
    .withMessage("status filter must be 'admitted' or 'discharged'"),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
];

const dischargeValidation = [
  param('id').isMongoId().withMessage('Invalid admission ID'),
  body('diagnosis')
    .optional()
    .isString()
    .withMessage('Diagnosis must be a string')
    .isLength({ max: 500 })
    .withMessage('Diagnosis cannot exceed 500 characters'),
  body('isHighRisk')
    .optional()
    .isBoolean()
    .withMessage('isHighRisk must be a boolean'),
  body('followUpDueDate')
    .optional()
    .isISO8601()
    .withMessage('followUpDueDate must be a valid ISO 8601 date'),
  body('dischargeNotes')
    .optional()
    .isString()
    .withMessage('dischargeNotes must be a string')
    .isLength({ max: 2000 })
    .withMessage('dischargeNotes cannot exceed 2000 characters'),
];

router.use(protect);

router.post(
  '/',
  authorize('admin', 'doctor', 'nurse'),
  audit('ADMIT_PATIENT', 'admission'),
  admitValidation,
  validate,
  admitPatient
);

router.get(
  '/',
  authorize('admin', 'doctor', 'nurse', 'receptionist'),
  listAdmissionsValidation,
  validate,
  getAdmissions
);

router.post(
  '/:id/discharge',
  authorize('doctor', 'admin'),
  audit('DISCHARGE_PATIENT', 'admission'),
  dischargeValidation,
  validate,
  dischargePatient
);

module.exports = router;
