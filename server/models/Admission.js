const mongoose = require('mongoose');

const admissionSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'Patient is required'],
    },
    bed: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bed',
      required: [true, 'Bed is required'],
    },
    admitDate: {
      type: Date,
      required: [true, 'Admit date is required'],
      default: Date.now,
    },
    expectedDischargeDate: {
      type: Date,
      default: null,
    },
    dischargeDate: {
      type: Date,
      default: null,
    },
    diagnosis: {
      type: String,
      trim: true,
      default: '',
    },
    isHighRisk: {
      type: Boolean,
      default: false,
    },
    dischargeNotes: {
      type: String,
      trim: true,
      default: '',
    },
    admittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    dischargedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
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

admissionSchema.index({ patient: 1, dischargeDate: 1 });
admissionSchema.index({ isHighRisk: 1, dischargeDate: 1 });
admissionSchema.index({ admitDate: 1 });
admissionSchema.index({ dischargeDate: 1 });

const Admission = mongoose.models.Admission || mongoose.model('Admission', admissionSchema);

module.exports = Admission;
