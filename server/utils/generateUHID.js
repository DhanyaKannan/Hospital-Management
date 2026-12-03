const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

/**
 * Format a UHID string as HMS-YYYY-000001.
 * @param {number} year
 * @param {number} sequence
 * @returns {string}
 */
const formatUHID = (year, sequence) => {
  return `HMS-${year}-${String(sequence).padStart(6, '0')}`;
};

/**
 * Extract numeric sequence suffix from a UHID string.
 * @param {string} uhid
 * @returns {number}
 */
const parseUHIDSequence = (uhid) => {
  const match = typeof uhid === 'string' && uhid.match(/^HMS-\d{4}-(\d+)$/);
  return match ? parseInt(match[1], 10) : 0;
};

/**
 * Generate the next unique UHID for the given year using an atomic counter.
 * Falls back to syncing with existing Patient records if the counter starts fresh.
 * @param {number} [year]
 * @returns {Promise<string>}
 */
const generateUHID = async (year = new Date().getFullYear()) => {
  const counterKey = `patient_uhid_${year}`;

  let counter = await Counter.findOneAndUpdate(
    { _id: counterKey },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );

  // If counter was just created, ensure it stays ahead of any pre-existing UHIDs for this year.
  if (counter.seq === 1) {
    const Patient = mongoose.models.Patient;
    if (Patient) {
      const latestPatient = await Patient.findOne({
        uhid: new RegExp(`^HMS-${year}-`),
      })
        .sort({ uhid: -1 })
        .select('uhid')
        .lean();

      const maxExisting = latestPatient ? parseUHIDSequence(latestPatient.uhid) : 0;
      if (maxExisting >= counter.seq) {
        counter = await Counter.findOneAndUpdate(
          { _id: counterKey },
          { $set: { seq: maxExisting + 1 } },
          { returnDocument: 'after' }
        );
      }
    }
  }

  return formatUHID(year, counter.seq);
};

module.exports = {
  Counter,
  formatUHID,
  parseUHIDSequence,
  generateUHID,
};
