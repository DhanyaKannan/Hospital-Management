const mongoose = require('mongoose');
const { Counter } = require('./generateUHID');
const { getUTCDayBounds } = require('./dateHelpers');

/**
 * Generate an auto-incrementing appointment tokenNumber per doctor per UTC calendar day.
 * Resets daily and stays ahead of any pre-existing appointments for that doctor/day.
 * @param {string|mongoose.Types.ObjectId} doctorId
 * @param {Date|string} dateTime
 * @returns {Promise<number>}
 */
const generateTokenNumber = async (doctorId, dateTime) => {
  const { start, end, dateKey } = getUTCDayBounds(dateTime);
  const counterKey = `appt_token_${String(doctorId)}_${dateKey}`;

  let counter = await Counter.findOneAndUpdate(
    { _id: counterKey },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );

  if (counter.seq === 1) {
    const Appointment = mongoose.models.Appointment;
    if (Appointment) {
      const latest = await Appointment.findOne({
        doctor: doctorId,
        dateTime: { $gte: start, $lte: end },
      })
        .sort({ tokenNumber: -1 })
        .select('tokenNumber')
        .lean();

      const maxExisting = latest && Number.isFinite(latest.tokenNumber) ? latest.tokenNumber : 0;
      if (maxExisting >= counter.seq) {
        counter = await Counter.findOneAndUpdate(
          { _id: counterKey },
          { $set: { seq: maxExisting + 1 } },
          { returnDocument: 'after' }
        );
      }
    }
  }

  return counter.seq;
};

module.exports = { generateTokenNumber };
