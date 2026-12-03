const { diffUTCDays } = require('../utils/dateHelpers');

/**
 * Map a numeric priority score to a priority label.
 * @param {number} score
 * @returns {'critical'|'high'|'medium'|'low'}
 */
const getPriorityLabel = (score) => {
  if (score >= 70) return 'critical';
  if (score >= 40) return 'high';
  if (score >= 20) return 'medium';
  return 'low';
};

/**
 * Compute follow-up priority score, label, days overdue, and attempt count.
 *
 * Scoring rules:
 * - Overdue: +50, plus +2 per day overdue (max +20)
 * - Due today: +30
 * - Due within 3 days: +10
 * - High risk (isHighRisk): +25
 * - Already attempted 2 or more times without reaching: +10
 *
 * @param {object} followUp
 * @param {Date} [referenceDate]
 * @returns {{ score: number, label: 'critical'|'high'|'medium'|'low', daysOverdue: number, attemptCount: number }}
 */
const calculateFollowUpPriority = (followUp, referenceDate = new Date()) => {
  const attempts = Array.isArray(followUp.attempts) ? followUp.attempts : [];
  const dayDiff = diffUTCDays(referenceDate, followUp.dueDate);

  let score = 0;
  let daysOverdue = 0;

  if (dayDiff < 0) {
    daysOverdue = -dayDiff;
    score += 50 + Math.min(20, daysOverdue * 2);
  } else if (dayDiff === 0) {
    score += 30;
  } else if (dayDiff <= 3) {
    score += 10;
  }

  if (followUp.isHighRisk) {
    score += 25;
  }

  const hasReached =
    followUp.status === 'reached' || attempts.some((attempt) => attempt.outcome === 'reached');
  const failedAttempts = attempts.filter((attempt) => attempt.outcome !== 'reached').length;

  if (!hasReached && failedAttempts >= 2) {
    score += 10;
  }

  return {
    score,
    label: getPriorityLabel(score),
    daysOverdue,
    attemptCount: attempts.length,
  };
};

module.exports = {
  getPriorityLabel,
  calculateFollowUpPriority,
};
