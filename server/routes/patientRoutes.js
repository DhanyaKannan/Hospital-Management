const express = require('express');
const { body, param, query } = require('express-validator');
const {
  createPatient,
  getPatients,
  getPatientById,
  updatePatient,
  deletePatient,
} = require('../controllers/patientController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { audit } = require('../middleware/audit');
const { validate } = require('../middleware/validate');
const { GENDERS, BLOOD_GROUPS } = require('../models/Patient');

const router = express.Router();

const createPatientValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Patient name is required')
    .isLength({ max: 120 })
    .withMessage('Name cannot exceed 120 characters'),
  body('age')
    .notEmpty()
    .withMessage('Age is required')
    .isInt({ min: 0, max: 150 })
    .withMessage('Age must be an integer between 0 and 150'),
  body('gender')
    .trim()
    .notEmpty()
    .withMessage('Gender is required')
    .toLowerCase()
    .isIn(GENDERS)
    .withMessage(`Gender must be one of: ${GENDERS.join(', ')}`),
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required')
    .matches(/^[+\d\s()-]{7,20}$/)
    .withMessage('Phone number must be 7-20 valid phone characters'),
  body('address')
    .optional()
    .isString()
    .withMessage('Address must be a string')
    .isLength({ max: 300 })
    .withMessage('Address cannot exceed 300 characters'),
  body('bloodGroup')
    .optional()
    .isIn(BLOOD_GROUPS)
    .withMessage(`Blood group must be one of: ${BLOOD_GROUPS.join(', ')}`),
  body('emergencyContact')
    .optional()
    .isObject()
    .withMessage('emergencyContact must be an object'),
  body('emergencyContact.name')
    .optional()
    .isString()
    .withMessage('Emergency contact name must be a string'),
  body('emergencyContact.relation')
    .optional()
    .isString()
    .withMessage('Emergency contact relation must be a string'),
  body('emergencyContact.phone')
    .optional({ values: 'falsy' })
    .matches(/^[+\d\s()-]{7,20}$/)
    .withMessage('Emergency contact phone must be 7-20 valid phone characters'),
];

const updatePatientValidation = [
  param('id').isMongoId().withMessage('Invalid patient ID'),
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Patient name cannot be empty')
    .isLength({ max: 120 })
    .withMessage('Name cannot exceed 120 characters'),
  body('age')
    .optional()
    .isInt({ min: 0, max: 150 })
    .withMessage('Age must be an integer between 0 and 150'),
  body('gender')
    .optional()
    .trim()
    .toLowerCase()
    .isIn(GENDERS)
    .withMessage(`Gender must be one of: ${GENDERS.join(', ')}`),
  body('phone')
    .optional()
    .trim()
    .matches(/^[+\d\s()-]{7,20}$/)
    .withMessage('Phone number must be 7-20 valid phone characters'),
  body('address')
    .optional()
    .isString()
    .withMessage('Address must be a string')
    .isLength({ max: 300 })
    .withMessage('Address cannot exceed 300 characters'),
  body('bloodGroup')
    .optional()
    .isIn(BLOOD_GROUPS)
    .withMessage(`Blood group must be one of: ${BLOOD_GROUPS.join(', ')}`),
  body('emergencyContact')
    .optional()
    .isObject()
    .withMessage('emergencyContact must be an object'),
  body('emergencyContact.phone')
    .optional({ values: 'falsy' })
    .matches(/^[+\d\s()-]{7,20}$/)
    .withMessage('Emergency contact phone must be 7-20 valid phone characters'),
];

const listPatientsValidation = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
];

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid patient ID'),
];

router.use(protect);

router.post(
  '/',
  authorize('admin', 'receptionist'),
  audit('CREATE_PATIENT', 'patient'),
  createPatientValidation,
  validate,
  createPatient
);

router.get(
  '/',
  authorize('admin', 'receptionist', 'doctor', 'nurse'),
  audit('SEARCH_PATIENTS', 'patient'),
  listPatientsValidation,
  validate,
  getPatients
);

router.get(
  '/:id',
  authorize('admin', 'receptionist', 'doctor', 'nurse'),
  audit('VIEW_PATIENT', 'patient'),
  idParamValidation,
  validate,
  getPatientById
);

router.put(
  '/:id',
  authorize('admin', 'receptionist'),
  audit('UPDATE_PATIENT', 'patient'),
  updatePatientValidation,
  validate,
  updatePatient
);

router.delete(
  '/:id',
  authorize('admin'),
  audit('DELETE_PATIENT', 'patient'),
  idParamValidation,
  validate,
  deletePatient
);

module.exports = router;
