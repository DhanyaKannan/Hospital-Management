const mongoose = require('mongoose');

const FOLLOW_UP_PRIORITIES = ['low', 'medium', 'high', 'critical'];
const FOLLOW_UP_STATUSES = ['pending', 'called', 'reached', 'not_reachable', 'completed'];
const FOLLOW_UP_OUTCOMES = ['reached', 'no_answer', 'wrong_number', 'rescheduled'];

const followUpAttemptSchema = new mongoose.Schema(
  {
    calledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    calledAt: {
      type: Date,
      default: Date.now,
    },
    outcome: {
      type: String,
      enum: FOLLOW_UP_OUTCOMES,
      required: true,
      trim: true,
    },
    note: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: false }
);

const followUpSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'Patient is required'],
    },
    admission: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admission',
      required: [true, 'Admission is required'],
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required'],
    },
    isHighRisk: {
      type: Boolean,
      default: false,
    },
    priority: {
      type: String,
      enum: FOLLOW_UP_PRIORITIES,
      default: 'medium',
    },
    status: {
      type: String,
      enum: FOLLOW_UP_STATUSES,
      default: 'pending',
    },
    attempts: {
      type: [followUpAttemptSchema],
      default: [],
    },
    nextCallDate: {
      type: Date,
      default: null,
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

followUpSchema.index({ status: 1, dueDate: 1 });
followUpSchema.index({ status: 1, priority: 1, dueDate: 1 });
followUpSchema.index({ patient: 1, dueDate: -1 });

const FollowUp = mongoose.models.FollowUp || mongoose.model('FollowUp', followUpSchema);

module.exports = FollowUp;
module.exports.FOLLOW_UP_PRIORITIES = FOLLOW_UP_PRIORITIES;
module.exports.FOLLOW_UP_STATUSES = FOLLOW_UP_STATUSES;
module.exports.FOLLOW_UP_OUTCOMES = FOLLOW_UP_OUTCOMES;
