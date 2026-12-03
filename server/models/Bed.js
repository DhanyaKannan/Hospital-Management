const mongoose = require('mongoose');

const BED_STATUSES = ['available', 'occupied', 'cleaning', 'reserved'];
const MANUAL_BED_STATUSES = ['available', 'cleaning', 'reserved'];
const CLEANING_TOO_LONG_MS = 2 * 60 * 60 * 1000;

const bedSchema = new mongoose.Schema(
  {
    ward: {
      type: String,
      required: [true, 'Ward name is required'],
      trim: true,
    },
    bedNumber: {
      type: String,
      required: [true, 'Bed number is required'],
      trim: true,
    },
    status: {
      type: String,
      enum: BED_STATUSES,
      default: 'available',
    },
    currentAdmission: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admission',
      default: null,
    },
    statusChangedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

bedSchema.pre('save', function updateStatusChangedAt() {
  if (this.isModified('status') && !this.isModified('statusChangedAt')) {
    this.statusChangedAt = new Date();
  }
});

bedSchema.index({ ward: 1, bedNumber: 1 }, { unique: true });
bedSchema.index({ status: 1 });

const Bed = mongoose.models.Bed || mongoose.model('Bed', bedSchema);

module.exports = Bed;
module.exports.BED_STATUSES = BED_STATUSES;
module.exports.MANUAL_BED_STATUSES = MANUAL_BED_STATUSES;
module.exports.CLEANING_TOO_LONG_MS = CLEANING_TOO_LONG_MS;
