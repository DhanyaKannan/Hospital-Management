const FollowUp = require('../models/FollowUp');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { getUTCDayBounds, addUTCDays } = require('../utils/dateHelpers');
const { calculateFollowUpPriority } = require('../services/followUpPriority');

const formatFollowUp = (doc, now = new Date()) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.__v;

  const metrics = calculateFollowUpPriority(obj, now);
  obj.score = metrics.score;
  obj.label = metrics.label;
  obj.priority = metrics.label;
  obj.daysOverdue = metrics.daysOverdue;
  obj.attemptCount = metrics.attemptCount;

  if (obj.patient && typeof obj.patient === 'object') {
    obj.patientName = obj.patient.name || '';
    obj.patientPhone = obj.patient.phone || '';
  }

  return obj;
};

/**
 * GET /api/followups/priority
 * Today's prioritized callback queue: overdue + due today + due within 3 days, not completed,
 * sorted by priority score descending.
 */
const getPriorityFollowUps = asyncHandler(async (_req, res) => {
  const now = new Date();
  const threeDaysEnd = getUTCDayBounds(addUTCDays(now, 3)).end;

  const followUps = await FollowUp.find({
    status: { $ne: 'completed' },
    dueDate: { $lte: threeDaysEnd },
  })
    .populate('patient', 'uhid name phone age gender')
    .populate('admission', 'admitDate dischargeDate diagnosis isHighRisk');

  const enriched = followUps
    .map((doc) => formatFollowUp(doc, now))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
      return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    });

  res.status(200).json({
    success: true,
    count: enriched.length,
    data: enriched,
  });
});

/**
 * GET /api/followups?status=&page=&limit=
 * List follow-ups with optional status filter and pagination.
 */
const getFollowUps = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.status) {
    filter.status = req.query.status;
  }

  const [followUps, total] = await Promise.all([
    FollowUp.find(filter)
      .populate('patient', 'uhid name phone age gender')
      .populate('admission', 'admitDate dischargeDate diagnosis isHighRisk')
      .sort({ dueDate: 1 })
      .skip(skip)
      .limit(limit),
    FollowUp.countDocuments(filter),
  ]);

  const now = new Date();
  res.status(200).json({
    success: true,
    data: followUps.map((doc) => formatFollowUp(doc, now)),
    pagination: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

/**
 * POST /api/followups/:id/attempts
 * Record a follow-up callback attempt and update status based on outcome.
 */
const recordFollowUpAttempt = asyncHandler(async (req, res) => {
  const followUp = await FollowUp.findById(req.params.id);
  if (!followUp) {
    throw new AppError('Follow-up record not found', 404);
  }

  if (followUp.status === 'completed') {
    throw new AppError('Cannot record a callback attempt on a completed follow-up', 400);
  }

  const { outcome, note } = req.body;
  const rescheduledDateRaw = req.body.newDueDate || req.body.dueDate || req.body.nextCallDate;

  if (outcome === 'rescheduled' && !rescheduledDateRaw) {
    throw new AppError(
      'A new dueDate (newDueDate, dueDate, or nextCallDate) is required when outcome is rescheduled',
      400
    );
  }

  const now = new Date();
  followUp.attempts.push({
    calledBy: req.user._id,
    calledAt: now,
    outcome,
    note: note ? note.trim() : '',
  });

  if (outcome === 'reached') {
    followUp.status = 'reached';
    followUp.nextCallDate = null;
  } else if (outcome === 'no_answer' || outcome === 'wrong_number') {
    const failedCount = followUp.attempts.filter(
      (a) => a.outcome === 'no_answer' || a.outcome === 'wrong_number'
    ).length;
    followUp.status = failedCount >= 3 ? 'not_reachable' : 'called';
  } else if (outcome === 'rescheduled') {
    const nextDate = new Date(rescheduledDateRaw);
    followUp.status = 'pending';
    followUp.dueDate = nextDate;
    followUp.nextCallDate = nextDate;
  }

  followUp.priority = calculateFollowUpPriority(followUp, now).label;
  await followUp.save();

  await followUp.populate([
    { path: 'patient', select: 'uhid name phone age gender' },
    { path: 'admission', select: 'admitDate dischargeDate diagnosis isHighRisk' },
    { path: 'attempts.calledBy', select: 'name role' },
  ]);

  req.auditPatientId = followUp.patient._id || followUp.patient;

  res.status(200).json({
    success: true,
    message: 'Follow-up attempt recorded successfully',
    data: formatFollowUp(followUp, now),
  });
});

/**
 * PATCH /api/followups/:id/complete
 * Mark a follow-up as completed.
 */
const completeFollowUp = asyncHandler(async (req, res) => {
  const followUp = await FollowUp.findById(req.params.id);
  if (!followUp) {
    throw new AppError('Follow-up record not found', 404);
  }

  if (followUp.status === 'completed') {
    throw new AppError('Follow-up is already completed', 400);
  }

  followUp.status = 'completed';
  followUp.nextCallDate = null;
  await followUp.save();

  await followUp.populate([
    { path: 'patient', select: 'uhid name phone age gender' },
    { path: 'admission', select: 'admitDate dischargeDate diagnosis isHighRisk' },
  ]);

  req.auditPatientId = followUp.patient._id || followUp.patient;

  res.status(200).json({
    success: true,
    message: 'Follow-up marked as completed',
    data: formatFollowUp(followUp),
  });
});

module.exports = {
  getPriorityFollowUps,
  getFollowUps,
  recordFollowUpAttempt,
  completeFollowUp,
};
