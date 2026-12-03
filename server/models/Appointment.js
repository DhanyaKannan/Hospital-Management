const mongoose = require('mongoose');

const APPOINTMENT_STATUSES = [
  'booked',
  'checked_in',
  'in_consultation',
  'completed',
  'cancelled',
  'no_show',
];

const FLOW_STAGES = [
  'waiting',
  'consultation',
  'lab',
  'pharmacy',
  'billing',
  'done',
];

const ALLOWED_STATUS_TRANSITIONS = {
  booked: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['in_consultation', 'cancelled'],
  in_consultation: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

const stageHistoryEntrySchema = new mongoose.Schema(
  {
    stage: {
      type: String,
      enum: FLOW_STAGES,
      required: true,
    },
    at: {
      type: Date,
      default: Date.now,
    },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { _id: false }
);

const appointmentSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'Patient is required'],
    },
    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Doctor is required'],
    },
    dateTime: {
      type: Date,
      required: [true, 'Appointment date and time are required'],
    },
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    tokenNumber: {
      type: Number,
      required: [true, 'Token number is required'],
      min: 1,
    },
    status: {
      type: String,
      enum: APPOINTMENT_STATUSES,
      default: 'booked',
    },
    flowStage: {
      type: String,
      enum: FLOW_STAGES,
      default: 'waiting',
    },
    stageHistory: {
      type: [stageHistoryEntrySchema],
      default: [],
    },
    checkedInAt: {
      type: Date,
      default: null,
    },
    department: {
      type: String,
      trim: true,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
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

appointmentSchema.index({ doctor: 1, dateTime: 1 });
appointmentSchema.index({ status: 1 });
appointmentSchema.index({ status: 1, dateTime: 1 });
appointmentSchema.index({ patient: 1, dateTime: -1 });
appointmentSchema.index({ flowStage: 1, dateTime: 1 });

const Appointment = mongoose.models.Appointment || mongoose.model('Appointment', appointmentSchema);

module.exports = Appointment;
module.exports.APPOINTMENT_STATUSES = APPOINTMENT_STATUSES;
module.exports.FLOW_STAGES = FLOW_STAGES;
module.exports.ALLOWED_STATUS_TRANSITIONS = ALLOWED_STATUS_TRANSITIONS;
