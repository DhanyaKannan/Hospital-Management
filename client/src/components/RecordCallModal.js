import React, { useEffect, useState } from 'react';
import Modal from './Modal';
import StatusBadge from './StatusBadge';
import { useToast } from './Toast';
import { extractApiError } from '../api/axios';
import { recordFollowUpAttempt } from '../api/endpoints';
import { formatDate, getTodayUTCInputDate } from '../utils/formatDate';

const OUTCOME_OPTIONS = [
  { value: 'reached', label: 'Reached — Spoke with patient/family' },
  { value: 'no_answer', label: 'No Answer — Ringing / Voicemail' },
  { value: 'wrong_number', label: 'Wrong Number / Disconnected' },
  { value: 'rescheduled', label: 'Rescheduled — Pick new callback date' },
];

const RecordCallModal = ({ isOpen, onClose, followUp, onSuccess }) => {
  const toast = useToast();
  const [outcome, setOutcome] = useState('reached');
  const [note, setNote] = useState('');
  const [newDueDate, setNewDueDate] = useState(getTodayUTCInputDate());
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setOutcome('reached');
      setNote('');
      setNewDueDate(getTodayUTCInputDate());
      setFieldErrors({});
    }
  }, [isOpen, followUp?._id]);

  if (!followUp) return null;

  const patientName = followUp.patientName || followUp.patient?.name || 'Patient';
  const patientPhone = followUp.patientPhone || followUp.patient?.phone || '—';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!outcome) {
      errors.outcome = 'Please select a call outcome';
    }
    if (outcome === 'rescheduled' && !newDueDate) {
      errors.newDueDate = 'Please choose a rescheduled date';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    try {
      const payload = {
        outcome,
        note: note.trim(),
      };
      if (outcome === 'rescheduled') {
        payload.newDueDate = new Date(`${newDueDate}T09:00:00.000Z`).toISOString();
      }
      const res = await recordFollowUpAttempt(followUp._id, payload);
      toast.success(`Call attempt logged for ${patientName}`);
      if (onSuccess) onSuccess(res.data?.data);
      onClose();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to record call attempt');
      setFieldErrors(parsed.fieldErrors);
      toast.error(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Record Follow-Up Call"
      subtitle={`${patientName} • ${patientPhone}`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="submit"
            form="record-call-form"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting ? 'Saving...' : 'Save Call Attempt'}
          </button>
        </>
      }
    >
      <div
        style={{
          padding: '10px 12px',
          borderRadius: '8px',
          background: 'var(--bg-surface-subtle)',
          border: '1px solid var(--border-color)',
          marginBottom: '16px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '10px',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <div style={{ fontWeight: 600 }}>{patientName}</div>
          <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
            Diagnosis: {followUp.admission?.diagnosis || 'Post-discharge follow-up'} • Due:{' '}
            {formatDate(followUp.dueDate)}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <StatusBadge status={followUp.label || followUp.priority} />
          {patientPhone !== '—' && (
            <a href={`tel:${patientPhone}`} className="btn btn-info btn-sm">
              📞 {patientPhone}
            </a>
          )}
        </div>
      </div>

      <form id="record-call-form" onSubmit={handleSubmit} className="form-grid">
        <div className="form-group full-width">
          <label className="form-label" htmlFor="call-outcome">
            Call Outcome <span className="required">*</span>
          </label>
          <select
            id="call-outcome"
            className={`form-select ${fieldErrors.outcome ? 'is-error' : ''}`}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          >
            {OUTCOME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {fieldErrors.outcome && <span className="form-error">{fieldErrors.outcome}</span>}
        </div>

        {outcome === 'rescheduled' && (
          <div className="form-group full-width">
            <label className="form-label" htmlFor="call-reschedule-date">
              New Follow-Up Date <span className="required">*</span>
            </label>
            <input
              id="call-reschedule-date"
              type="date"
              className={`form-input ${fieldErrors.newDueDate ? 'is-error' : ''}`}
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
            />
            {fieldErrors.newDueDate && (
              <span className="form-error">{fieldErrors.newDueDate}</span>
            )}
          </div>
        )}

        <div className="form-group full-width">
          <label className="form-label" htmlFor="call-note">
            Call Notes
          </label>
          <textarea
            id="call-note"
            rows={3}
            className={`form-textarea ${fieldErrors.note ? 'is-error' : ''}`}
            placeholder="Summarize patient condition, medication adherence, or call details..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
          />
          {fieldErrors.note && <span className="form-error">{fieldErrors.note}</span>}
        </div>
      </form>
    </Modal>
  );
};

export default RecordCallModal;
