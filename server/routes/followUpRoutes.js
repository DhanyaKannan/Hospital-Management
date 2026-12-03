const express = require('express');
const { body, param, query } = require('express-validator');
const {
  getPriorityFollowUps,
  getFollowUps,
  recordFollowUpAttempt,
  completeFollowUp,
} = require('../controllers/followUpController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { audit } = require('../middleware/audit');
const { validate } = require('../middleware/validate');
const { FOLLOW_UP_STATUSES, FOLLOW_UP_OUTCOMES } = require('../models/FollowUp');

const router = express.Router();

const listFollowUpsValidation = [
  query('status')
    .optional({ values: 'falsy' })
    .isIn(FOLLOW_UP_STATUSES)
    .withMessage(`status filter must be one of: ${FOLLOW_UP_STATUSES.join(', ')}`),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
];

const recordAttemptValidation = [
  param('id').isMongoId().withMessage('Invalid follow-up ID'),
  body('outcome')
    .trim()
    .notEmpty()
    .withMessage('Outcome is required')
    .isIn(FOLLOW_UP_OUTCOMES)
    .withMessage(`Outcome must be one of: ${FOLLOW_UP_OUTCOMES.join(', ')}`),
  body('note')
    .optional()
    .isString()
    .withMessage('Note must be a string')
    .isLength({ max: 1000 })
    .withMessage('Note cannot exceed 1000 characters'),
  body('newDueDate')
    .optional()
    .isISO8601()
    .withMessage('newDueDate must be a valid ISO 8601 date'),
  body('dueDate')
    .optional()
    .isISO8601()
    .withMessage('dueDate must be a valid ISO 8601 date'),
  body('nextCallDate')
    .optional()
    .isISO8601()
    .withMessage('nextCallDate must be a valid ISO 8601 date'),
];

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid follow-up ID'),
];

router.use(protect, authorize('nurse', 'receptionist', 'doctor', 'admin'));

router.get('/priority', getPriorityFollowUps);

router.get('/', listFollowUpsValidation, validate, getFollowUps);

router.post(
  '/:id/attempts',
  audit('RECORD_FOLLOWUP_ATTEMPT', 'followup'),
  recordAttemptValidation,
  validate,
  recordFollowUpAttempt
);

router.patch(
  '/:id/complete',
  audit('COMPLETE_FOLLOWUP', 'followup'),
  idParamValidation,
  validate,
  completeFollowUp
);

module.exports = router;
