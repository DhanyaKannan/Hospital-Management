const express = require('express');
const { body, param, query } = require('express-validator');
const { getBeds, updateBedStatus, getBedForecast } = require('../controllers/bedController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { audit } = require('../middleware/audit');
const { validate } = require('../middleware/validate');
const { BED_STATUSES, MANUAL_BED_STATUSES } = require('../models/Bed');

const router = express.Router();

const updateBedStatusValidation = [
  param('id').isMongoId().withMessage('Invalid bed ID'),
  body('status')
    .trim()
    .notEmpty()
    .withMessage('Status is required')
    .isIn(BED_STATUSES)
    .withMessage(`Status must be one of: ${MANUAL_BED_STATUSES.join(', ')}`),
];

const forecastValidation = [
  query('days')
    .optional()
    .isInt({ min: 1, max: 30 })
    .withMessage('days must be an integer between 1 and 30'),
];

router.use(protect);

router.get(
  '/forecast',
  authorize('admin', 'doctor', 'nurse', 'receptionist'),
  forecastValidation,
  validate,
  getBedForecast
);

router.get(
  '/',
  authorize('admin', 'doctor', 'nurse', 'receptionist'),
  getBeds
);

router.patch(
  '/:id/status',
  authorize('nurse', 'admin'),
  audit('UPDATE_BED_STATUS', 'bed'),
  updateBedStatusValidation,
  validate,
  updateBedStatus
);

module.exports = router;
