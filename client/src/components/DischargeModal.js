import React, { useEffect, useState } from 'react';
import Modal from './Modal';
import StatusBadge from './StatusBadge';
import { useToast } from './Toast';
import { extractApiError } from '../api/axios';
import { dischargePatient } from '../api/endpoints';
import { formatDate } from '../utils/formatDate';

const getDefaultFollowUpDate = () => {
  const d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
};

const DischargeModal = ({ isOpen, onClose, admission, onSuccess }) => {
  const toast = useToast();
  const [diagnosis, setDiagnosis] = useState('');
  const [isHighRisk, setIsHighRisk] = useState(false);
  const [followUpDueDate, setFollowUpDueDate] = useState(getDefaultFollowUpDate);
  const [dischargeNotes, setDischargeNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen && admission) {
      setDiagnosis(admission.diagnosis || '');
      setIsHighRisk(Boolean(admission.isHighRisk));
      setFollowUpDueDate(getDefaultFollowUpDate());
      setDischargeNotes(admission.dischargeNotes || '');
      setFieldErrors({});
    }
  }, [isOpen, admission]);

  if (!admission) return null;

  const patientName = admission.patient?.name || 'Patient';
  const bedLabel = admission.bed
    ? `${admission.bed.ward || ''} • ${admission.bed.bedNumber || ''}`
    : 'Inpatient Bed';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFieldErrors({});

    try {
      const payload = {
        diagnosis: diagnosis.trim(),
        isHighRisk,
        dischargeNotes: dischargeNotes.trim(),
      };
      if (followUpDueDate) {
        payload.followUpDueDate = new Date(`${followUpDueDate}T09:00:00.000Z`).toISOString();
      }
      const res = await dischargePatient(admission._id, payload);
      toast.success(`Discharged ${patientName}. Bed set to cleaning & follow-up created.`);
      if (onSuccess) onSuccess(res.data?.data);
      onClose();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to discharge patient');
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
      title="Discharge Patient"
      subtitle={`${patientName} • ${bedLabel}`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="submit"
            form="discharge-form"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting ? 'Discharging...' : 'Confirm Discharge'}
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
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontWeight: 600 }}>{patientName}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {admission.patient?.uhid || ''} • Admitted {formatDate(admission.admitDate)}
          </div>
        </div>
        <StatusBadge status="info" label={bedLabel} />
      </div>

      <form id="discharge-form" onSubmit={handleSubmit} className="form-grid">
        <div className="form-group full-width">
          <label className="form-label" htmlFor="dc-diagnosis">
            Final Diagnosis
          </label>
          <input
            id="dc-diagnosis"
            type="text"
            className={`form-input ${fieldErrors.diagnosis ? 'is-error' : ''}`}
            value={diagnosis}
            onChange={(e) => setDiagnosis(e.target.value)}
            placeholder="Primary discharge diagnosis"
            maxLength={500}
          />
          {fieldErrors.diagnosis && <span className="form-error">{fieldErrors.diagnosis}</span>}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="dc-followup-date">
            Follow-up Due Date
          </label>
          <input
            id="dc-followup-date"
            type="date"
            className={`form-input ${fieldErrors.followUpDueDate ? 'is-error' : ''}`}
            value={followUpDueDate}
            onChange={(e) => setFollowUpDueDate(e.target.value)}
          />
          {fieldErrors.followUpDueDate && (
            <span className="form-error">{fieldErrors.followUpDueDate}</span>
          )}
        </div>

        <div className="form-group" style={{ justifyContent: 'flex-end' }}>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={isHighRisk}
              onChange={(e) => setIsHighRisk(e.target.checked)}
            />
            <span>High-Risk Patient (+25 priority score)</span>
          </label>
        </div>

        <div className="form-group full-width">
          <label className="form-label" htmlFor="dc-notes">
            Discharge Notes
          </label>
          <textarea
            id="dc-notes"
            rows={3}
            className={`form-textarea ${fieldErrors.dischargeNotes ? 'is-error' : ''}`}
            value={dischargeNotes}
            onChange={(e) => setDischargeNotes(e.target.value)}
            placeholder="Post-discharge care instructions, medications, warning signs..."
            maxLength={2000}
          />
          {fieldErrors.dischargeNotes && (
            <span className="form-error">{fieldErrors.dischargeNotes}</span>
          )}
        </div>
      </form>
    </Modal>
  );
};

export default DischargeModal;
