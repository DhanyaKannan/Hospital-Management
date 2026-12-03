const Bed = require('../models/Bed');
const { BED_STATUSES, CLEANING_TOO_LONG_MS } = require('../models/Bed');
const Admission = require('../models/Admission');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { getUTCDayBounds, addUTCDays } = require('../utils/dateHelpers');

const isCleaningTooLong = (bed, now = new Date()) => {
  if (bed.status !== 'cleaning' || !bed.statusChangedAt) {
    return false;
  }
  return now.getTime() - new Date(bed.statusChangedAt).getTime() > CLEANING_TOO_LONG_MS;
};

const formatBed = (bedDoc, now = new Date()) => {
  const obj = typeof bedDoc.toObject === 'function' ? bedDoc.toObject() : { ...bedDoc };
  delete obj.__v;
  obj.cleaningTooLong = isCleaningTooLong(obj, now);

  if (obj.status === 'occupied' && obj.currentAdmission && obj.currentAdmission.patient) {
    obj.patientName = obj.currentAdmission.patient.name;
  } else {
    obj.patientName = null;
  }

  return obj;
};

/**
 * GET /api/beds
 * Return beds grouped by ward with status counts, cleaningTooLong flags, and occupied patient names.
 */
const getBeds = asyncHandler(async (_req, res) => {
  const now = new Date();
  const beds = await Bed.find({})
    .populate({
      path: 'currentAdmission',
      select: 'admitDate expectedDischargeDate diagnosis isHighRisk patient',
      populate: {
        path: 'patient',
        select: 'uhid name phone age gender',
      },
    })
    .sort({ ward: 1, bedNumber: 1 });

  const summary = { total: 0, available: 0, occupied: 0, cleaning: 0, reserved: 0 };
  const wardMap = new Map();

  for (const bedDoc of beds) {
    const bed = formatBed(bedDoc, now);
    summary.total += 1;
    if (BED_STATUSES.includes(bed.status)) {
      summary[bed.status] += 1;
    }

    if (!wardMap.has(bed.ward)) {
      wardMap.set(bed.ward, {
        ward: bed.ward,
        counts: { total: 0, available: 0, occupied: 0, cleaning: 0, reserved: 0 },
        beds: [],
      });
    }

    const wardEntry = wardMap.get(bed.ward);
    wardEntry.counts.total += 1;
    if (BED_STATUSES.includes(bed.status)) {
      wardEntry.counts[bed.status] += 1;
    }
    wardEntry.beds.push(bed);
  }

  res.status(200).json({
    success: true,
    summary,
    data: Array.from(wardMap.values()),
  });
});

/**
 * PATCH /api/beds/:id/status
 * Update a bed's status manually to available | cleaning | reserved (nurse, admin).
 */
const updateBedStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;

  if (status === 'occupied') {
    throw new AppError(
      "A bed cannot be set to 'occupied' manually; only patient admission can occupy a bed.",
      400
    );
  }

  const bed = await Bed.findById(req.params.id);
  if (!bed) {
    throw new AppError('Bed not found', 404);
  }

  if (bed.status === 'occupied' || bed.currentAdmission) {
    throw new AppError(
      'Cannot manually change status of an occupied bed. Discharge the admitted patient first.',
      409
    );
  }

  bed.status = status;
  bed.statusChangedAt = new Date();
  await bed.save();

  res.status(200).json({
    success: true,
    message: `Bed ${bed.bedNumber} status updated to '${status}'`,
    data: formatBed(bed),
  });
});

/**
 * GET /api/beds/forecast?days=3
 * Forecast expected free beds per day based on current available beds and expectedDischargeDate.
 */
const getBedForecast = asyncHandler(async (req, res) => {
  const days = Math.min(30, Math.max(1, parseInt(req.query.days, 10) || 3));
  const now = new Date();
  const { start: todayStart } = getUTCDayBounds(now);

  const [beds, activeAdmissions] = await Promise.all([
    Bed.find({}).select('status').lean(),
    Admission.find({
      dischargeDate: null,
      expectedDischargeDate: { $ne: null },
    })
      .select('expectedDischargeDate')
      .lean(),
  ]);

  const totalBeds = beds.length;
  const currentlyAvailable = beds.filter((b) => b.status === 'available').length;
  const currentlyOccupied = beds.filter((b) => b.status === 'occupied').length;
  const currentlyCleaning = beds.filter((b) => b.status === 'cleaning').length;
  const currentlyReserved = beds.filter((b) => b.status === 'reserved').length;

  const forecast = [];
  for (let i = 0; i < days; i += 1) {
    const targetDate = addUTCDays(todayStart, i);
    const { start: dayStart, end: dayEnd, dateKey } = getUTCDayBounds(targetDate);

    const cumulativeDischarges = activeAdmissions.filter(
      (adm) => new Date(adm.expectedDischargeDate) <= dayEnd
    ).length;

    const expectedDischargesOnDay = activeAdmissions.filter((adm) => {
      const exp = new Date(adm.expectedDischargeDate);
      return i === 0 ? exp <= dayEnd : exp >= dayStart && exp <= dayEnd;
    }).length;

    forecast.push({
      date: dateKey,
      expectedDischarges: expectedDischargesOnDay,
      cumulativeDischarges,
      expectedFreeBeds: Math.min(totalBeds, currentlyAvailable + cumulativeDischarges),
    });
  }

  res.status(200).json({
    success: true,
    days,
    current: {
      totalBeds,
      available: currentlyAvailable,
      occupied: currentlyOccupied,
      cleaning: currentlyCleaning,
      reserved: currentlyReserved,
    },
    data: forecast,
  });
});

module.exports = {
  getBeds,
  updateBedStatus,
  getBedForecast,
  isCleaningTooLong,
};
