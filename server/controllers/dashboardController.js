const Appointment = require('../models/Appointment');
const Bed = require('../models/Bed');
const Admission = require('../models/Admission');
const FollowUp = require('../models/FollowUp');
const asyncHandler = require('../utils/asyncHandler');
const { MS_PER_DAY, getUTCDayBounds, addUTCDays } = require('../utils/dateHelpers');

/**
 * GET /api/dashboard/summary
 * Return hospital operational summary computed via MongoDB aggregation pipelines.
 */
const getDashboardSummary = asyncHandler(async (_req, res) => {
  const now = new Date();
  const { start: todayStart, end: todayEnd } = getUTCDayBounds(now);
  const threeDaysEnd = getUTCDayBounds(addUTCDays(now, 3)).end;
  const thirtyMinutesAgo = new Date(now.getTime() - 30 * 60 * 1000);

  const [appointmentAgg, bedAgg, followUpAgg, admissionAgg] = await Promise.all([
    Appointment.aggregate([
      {
        $match: {
          dateTime: { $gte: todayStart, $lte: todayEnd },
        },
      },
      {
        $facet: {
          statusCounts: [
            { $group: { _id: '$status', count: { $sum: 1 } } },
            {
              $group: {
                _id: null,
                booked: { $sum: { $cond: [{ $eq: ['$_id', 'booked'] }, '$count', 0] } },
                checked_in: { $sum: { $cond: [{ $eq: ['$_id', 'checked_in'] }, '$count', 0] } },
                in_consultation: {
                  $sum: { $cond: [{ $eq: ['$_id', 'in_consultation'] }, '$count', 0] },
                },
                completed: { $sum: { $cond: [{ $eq: ['$_id', 'completed'] }, '$count', 0] } },
                cancelled: { $sum: { $cond: [{ $eq: ['$_id', 'cancelled'] }, '$count', 0] } },
                no_show: { $sum: { $cond: [{ $eq: ['$_id', 'no_show'] }, '$count', 0] } },
                total: { $sum: '$count' },
              },
            },
            { $project: { _id: 0 } },
          ],
          flowStageCounts: [
            {
              $match: {
                status: { $nin: ['cancelled', 'no_show'] },
                $or: [
                  { status: { $in: ['checked_in', 'in_consultation', 'completed'] } },
                  { 'stageHistory.0': { $exists: true } },
                ],
              },
            },
            { $group: { _id: '$flowStage', count: { $sum: 1 } } },
            {
              $group: {
                _id: null,
                waiting: { $sum: { $cond: [{ $eq: ['$_id', 'waiting'] }, '$count', 0] } },
                consultation: {
                  $sum: { $cond: [{ $eq: ['$_id', 'consultation'] }, '$count', 0] },
                },
                lab: { $sum: { $cond: [{ $eq: ['$_id', 'lab'] }, '$count', 0] } },
                pharmacy: { $sum: { $cond: [{ $eq: ['$_id', 'pharmacy'] }, '$count', 0] } },
                billing: { $sum: { $cond: [{ $eq: ['$_id', 'billing'] }, '$count', 0] } },
                done: { $sum: { $cond: [{ $eq: ['$_id', 'done'] }, '$count', 0] } },
                total: { $sum: '$count' },
              },
            },
            { $project: { _id: 0 } },
          ],
          waitingOver30Min: [
            {
              $match: {
                flowStage: 'waiting',
                status: { $nin: ['cancelled', 'no_show'] },
                $or: [
                  { status: { $in: ['checked_in', 'in_consultation', 'completed'] } },
                  { 'stageHistory.0': { $exists: true } },
                ],
              },
            },
            {
              $addFields: {
                latestStageAt: {
                  $let: {
                    vars: { lastEntry: { $arrayElemAt: ['$stageHistory', -1] } },
                    in: { $ifNull: ['$$lastEntry.at', '$checkedInAt'] },
                  },
                },
              },
            },
            {
              $match: {
                latestStageAt: { $ne: null, $lt: thirtyMinutesAgo },
              },
            },
            { $count: 'count' },
          ],
        },
      },
    ]),
    Bed.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      {
        $group: {
          _id: null,
          available: { $sum: { $cond: [{ $eq: ['$_id', 'available'] }, '$count', 0] } },
          occupied: { $sum: { $cond: [{ $eq: ['$_id', 'occupied'] }, '$count', 0] } },
          cleaning: { $sum: { $cond: [{ $eq: ['$_id', 'cleaning'] }, '$count', 0] } },
          reserved: { $sum: { $cond: [{ $eq: ['$_id', 'reserved'] }, '$count', 0] } },
          total: { $sum: '$count' },
        },
      },
      {
        $project: {
          _id: 0,
          available: 1,
          occupied: 1,
          cleaning: 1,
          reserved: 1,
          total: 1,
          occupancyPercentage: {
            $cond: [
              { $gt: ['$total', 0] },
              { $round: [{ $multiply: [{ $divide: ['$occupied', '$total'] }, 100] }, 2] },
              0,
            ],
          },
        },
      },
    ]),
    FollowUp.aggregate([
      {
        $match: {
          status: { $ne: 'completed' },
        },
      },
      {
        $addFields: {
          dueDayStart: {
            $dateFromParts: {
              year: { $year: { date: '$dueDate', timezone: 'UTC' } },
              month: { $month: { date: '$dueDate', timezone: 'UTC' } },
              day: { $dayOfMonth: { date: '$dueDate', timezone: 'UTC' } },
              timezone: 'UTC',
            },
          },
          hasReached: {
            $or: [
              { $eq: ['$status', 'reached'] },
              { $in: ['reached', { $ifNull: ['$attempts.outcome', []] }] },
            ],
          },
          failedAttemptCount: {
            $size: {
              $filter: {
                input: { $ifNull: ['$attempts', []] },
                as: 'attempt',
                cond: { $ne: ['$$attempt.outcome', 'reached'] },
              },
            },
          },
        },
      },
      {
        $addFields: {
          dayDiff: {
            $divide: [{ $subtract: ['$dueDayStart', todayStart] }, MS_PER_DAY],
          },
        },
      },
      {
        $addFields: {
          daysOverdue: {
            $cond: [{ $lt: ['$dayDiff', 0] }, { $multiply: ['$dayDiff', -1] }, 0],
          },
          timeScore: {
            $switch: {
              branches: [
                {
                  case: { $lt: ['$dayDiff', 0] },
                  then: {
                    $add: [
                      50,
                      { $min: [20, { $multiply: [{ $multiply: ['$dayDiff', -1] }, 2] }] },
                    ],
                  },
                },
                { case: { $eq: ['$dayDiff', 0] }, then: 30 },
                { case: { $lte: ['$dayDiff', 3] }, then: 10 },
              ],
              default: 0,
            },
          },
          riskScore: { $cond: ['$isHighRisk', 25, 0] },
          attemptScore: {
            $cond: [
              {
                $and: [{ $not: '$hasReached' }, { $gte: ['$failedAttemptCount', 2] }],
              },
              10,
              0,
            ],
          },
        },
      },
      {
        $addFields: {
          priorityScore: { $add: ['$timeScore', '$riskScore', '$attemptScore'] },
        },
      },
      {
        $group: {
          _id: null,
          overdueCount: {
            $sum: { $cond: [{ $lt: ['$dueDate', todayStart] }, 1, 0] },
          },
          dueTodayCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gte: ['$dueDate', todayStart] },
                    { $lte: ['$dueDate', todayEnd] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          dueWithin3DaysCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gt: ['$dueDate', todayEnd] },
                    { $lte: ['$dueDate', threeDaysEnd] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          criticalCount: {
            $sum: { $cond: [{ $gte: ['$priorityScore', 70] }, 1, 0] },
          },
        },
      },
      { $project: { _id: 0 } },
    ]),
    Admission.aggregate([
      {
        $facet: {
          admissionsToday: [
            { $match: { admitDate: { $gte: todayStart, $lte: todayEnd } } },
            { $count: 'count' },
          ],
          dischargesToday: [
            { $match: { dischargeDate: { $gte: todayStart, $lte: todayEnd } } },
            { $count: 'count' },
          ],
        },
      },
    ]),
  ]);

  const apptFacet = appointmentAgg[0] || {};
  const todayAppointments = (apptFacet.statusCounts && apptFacet.statusCounts[0]) || {
    booked: 0,
    checked_in: 0,
    in_consultation: 0,
    completed: 0,
    cancelled: 0,
    no_show: 0,
    total: 0,
  };

  const flowStages = (apptFacet.flowStageCounts && apptFacet.flowStageCounts[0]) || {
    waiting: 0,
    consultation: 0,
    lab: 0,
    pharmacy: 0,
    billing: 0,
    done: 0,
    total: 0,
  };
  const waitingOver30Min =
    (apptFacet.waitingOver30Min &&
      apptFacet.waitingOver30Min[0] &&
      apptFacet.waitingOver30Min[0].count) ||
    0;

  const beds = bedAgg[0] || {
    available: 0,
    occupied: 0,
    cleaning: 0,
    reserved: 0,
    total: 0,
    occupancyPercentage: 0,
  };

  const followUps = followUpAgg[0] || {
    overdueCount: 0,
    dueTodayCount: 0,
    dueWithin3DaysCount: 0,
    criticalCount: 0,
  };

  const admFacet = admissionAgg[0] || {};
  const admissionsToday =
    (admFacet.admissionsToday && admFacet.admissionsToday[0] && admFacet.admissionsToday[0].count) ||
    0;
  const dischargesToday =
    (admFacet.dischargesToday && admFacet.dischargesToday[0] && admFacet.dischargesToday[0].count) ||
    0;

  res.status(200).json({
    success: true,
    data: {
      todayAppointments,
      patientFlow: {
        stages: {
          waiting: flowStages.waiting,
          consultation: flowStages.consultation,
          lab: flowStages.lab,
          pharmacy: flowStages.pharmacy,
          billing: flowStages.billing,
          done: flowStages.done,
        },
        totalInFlow: flowStages.total,
        waitingOver30Min,
      },
      beds,
      followUps,
      admissionsToday,
      dischargesToday,
    },
  });
});

/**
 * GET /api/dashboard/followup-analytics
 * Return follow-up outcome percentages and average attempts before reached using MongoDB aggregation.
 */
const getFollowUpAnalytics = asyncHandler(async (_req, res) => {
  const [analytics] = await FollowUp.aggregate([
    {
      $facet: {
        overview: [
          {
            $group: {
              _id: null,
              totalFollowUps: { $sum: 1 },
              reachedCount: {
                $sum: { $cond: [{ $eq: ['$status', 'reached'] }, 1, 0] },
              },
              notReachableCount: {
                $sum: { $cond: [{ $eq: ['$status', 'not_reachable'] }, 1, 0] },
              },
              completedCount: {
                $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
              },
              pendingCount: {
                $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] },
              },
              calledCount: {
                $sum: { $cond: [{ $eq: ['$status', 'called'] }, 1, 0] },
              },
            },
          },
          {
            $project: {
              _id: 0,
              totalFollowUps: 1,
              counts: {
                pending: '$pendingCount',
                called: '$calledCount',
                reached: '$reachedCount',
                not_reachable: '$notReachableCount',
                completed: '$completedCount',
              },
              reachedPercentage: {
                $cond: [
                  { $gt: ['$totalFollowUps', 0] },
                  {
                    $round: [
                      { $multiply: [{ $divide: ['$reachedCount', '$totalFollowUps'] }, 100] },
                      2,
                    ],
                  },
                  0,
                ],
              },
              notReachablePercentage: {
                $cond: [
                  { $gt: ['$totalFollowUps', 0] },
                  {
                    $round: [
                      { $multiply: [{ $divide: ['$notReachableCount', '$totalFollowUps'] }, 100] },
                      2,
                    ],
                  },
                  0,
                ],
              },
              completedPercentage: {
                $cond: [
                  { $gt: ['$totalFollowUps', 0] },
                  {
                    $round: [
                      { $multiply: [{ $divide: ['$completedCount', '$totalFollowUps'] }, 100] },
                      2,
                    ],
                  },
                  0,
                ],
              },
            },
          },
        ],
        attemptsToReach: [
          {
            $match: {
              $or: [{ status: 'reached' }, { 'attempts.outcome': 'reached' }],
            },
          },
          {
            $addFields: {
              reachedIndex: { $indexOfArray: ['$attempts.outcome', 'reached'] },
            },
          },
          {
            $addFields: {
              attemptsCount: {
                $cond: [
                  { $gte: ['$reachedIndex', 0] },
                  { $add: ['$reachedIndex', 1] },
                  { $size: { $ifNull: ['$attempts', []] } },
                ],
              },
            },
          },
          {
            $group: {
              _id: null,
              averageAttemptsBeforeReached: { $avg: '$attemptsCount' },
              sampleSize: { $sum: 1 },
            },
          },
          {
            $project: {
              _id: 0,
              averageAttemptsBeforeReached: { $round: ['$averageAttemptsBeforeReached', 2] },
              sampleSize: 1,
            },
          },
        ],
      },
    },
  ]);

  const overview = (analytics && analytics.overview && analytics.overview[0]) || {
    totalFollowUps: 0,
    counts: { pending: 0, called: 0, reached: 0, not_reachable: 0, completed: 0 },
    reachedPercentage: 0,
    notReachablePercentage: 0,
    completedPercentage: 0,
  };

  const attemptsInfo = (analytics && analytics.attemptsToReach && analytics.attemptsToReach[0]) || {
    averageAttemptsBeforeReached: 0,
    sampleSize: 0,
  };

  res.status(200).json({
    success: true,
    data: {
      ...overview,
      averageAttemptsBeforeReached: attemptsInfo.averageAttemptsBeforeReached || 0,
      reachedSampleSize: attemptsInfo.sampleSize || 0,
    },
  });
});

module.exports = {
  getDashboardSummary,
  getFollowUpAnalytics,
};
