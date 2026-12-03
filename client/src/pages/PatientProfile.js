import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  fetchAdmissions,
  fetchAppointments,
  fetchFollowUps,
  fetchPatientById,
} from '../api/endpoints';
import { extractApiError } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { canViewClinicalNotes } from '../utils/roles';
import { formatDate, formatDateTime } from '../utils/formatDate';
import './PatientProfile.css';

const PatientProfile = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const showClinicalNotes = canViewClinicalNotes(user?.role);

  const [patient, setPatient] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [admissions, setAdmissions] = useState([]);
  const [followUps, setFollowUps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [patientRes, apptRes, admRes, fuRes] = await Promise.all([
        fetchPatientById(id),
        fetchAppointments({ limit: 100 }),
        fetchAdmissions({ limit: 100 }),
        fetchFollowUps({ limit: 100 }),
      ]);

      setPatient(patientRes.data?.data || null);

      const matchesPatient = (record) => {
        const refId =
          typeof record?.patient === 'object' ? record.patient?._id : record?.patient;
        return refId === id;
      };

      setAppointments((apptRes.data?.data || []).filter(matchesPatient));
      setAdmissions((admRes.data?.data || []).filter(matchesPatient));
      setFollowUps((fuRes.data?.data || []).filter(matchesPatient));
    } catch (err) {
      const parsed = extractApiError(err, 'Unable to load patient profile');
      setError(parsed.message);
      toast.error(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const timelineEvents = useMemo(() => {
    const events = [];

    appointments.forEach((appt) => {
      events.push({
        id: `appt-${appt._id}`,
        type: 'appointment',
        date: appt.dateTime || appt.createdAt,
        title: `Appointment — Token #${appt.tokenNumber}`,
        status: appt.status,
        meta: `${appt.doctor?.name || 'Doctor'}${appt.department ? ` • ${appt.department}` : ''}`,
        detail: appt.reason || 'Outpatient consultation',
      });
    });

    admissions.forEach((adm) => {
      events.push({
        id: `adm-${adm._id}`,
        type: 'admission',
        date: adm.admitDate || adm.createdAt,
        title: `Inpatient Admission (${adm.bed?.ward || 'Ward'} • ${adm.bed?.bedNumber || 'Bed'})`,
        status: adm.dischargeDate ? 'discharged' : 'admitted',
        meta: adm.dischargeDate
          ? `Discharged ${formatDate(adm.dischargeDate)}`
          : `Expected discharge: ${formatDate(adm.expectedDischargeDate)}`,
        detail: adm.diagnosis || 'Admitted for inpatient care',
      });
    });

    followUps.forEach((fu) => {
      const attempts = Array.isArray(fu.attempts) ? fu.attempts : [];
      if (attempts.length > 0) {
        attempts.forEach((att, idx) => {
          events.push({
            id: `fu-att-${fu._id}-${idx}`,
            type: 'followup',
            date: att.calledAt || fu.dueDate,
            title: `Follow-up Call Attempt #${idx + 1}`,
            status: att.outcome,
            meta: `Follow-up status: ${fu.status} • Due ${formatDate(fu.dueDate)}`,
            detail: att.note || 'Callback attempt recorded',
          });
        });
      } else {
        events.push({
          id: `fu-${fu._id}`,
          type: 'followup',
          date: fu.dueDate || fu.createdAt,
          title: 'Post-Discharge Follow-up Scheduled',
          status: fu.status,
          meta: `Priority: ${fu.label || fu.priority}`,
          detail: fu.admission?.diagnosis || 'Pending callback',
        });
      }
    });

    return events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [appointments, admissions, followUps]);

  if (loading) {
    return <Loader text="Loading patient profile..." />;
  }

  if (error || !patient) {
    return (
      <div className="hms-card">
        <EmptyState
          icon="⚠️"
          title="Patient not available"
          description={error || 'The requested patient record could not be found.'}
          action={
            <Link to="/patients" className="btn btn-primary">
              ← Back to Patients
            </Link>
          }
        />
      </div>
    );
  }

  const ec = patient.emergencyContact || {};

  return (
    <div className="profile-page">
      <div className="profile-breadcrumb">
        <Link to="/patients" className="btn btn-secondary btn-sm">
          ← Back to Patients
        </Link>
      </div>

      {/* Patient Header Card */}
      <section className="hms-card profile-header-card">
        <div className="profile-header-top">
          <div className="profile-identity">
            <div className="profile-avatar">
              {(patient.name || 'P').charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="profile-title-row">
                <h1 className="profile-name">{patient.name}</h1>
                <span className="uhid-code">{patient.uhid}</span>
                <StatusBadge status="info" label={`Blood: ${patient.bloodGroup || 'Unknown'}`} />
              </div>
              <p className="profile-demographics">
                {patient.age} years •{' '}
                {patient.gender
                  ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1)
                  : '—'}{' '}
                • Phone: <strong>{patient.phone}</strong> • Registered{' '}
                {formatDate(patient.createdAt)}
              </p>
            </div>
          </div>
        </div>

        <div className="profile-meta-grid">
          <div className="profile-meta-box">
            <div className="profile-meta-label">Address</div>
            <div className="profile-meta-value">{patient.address || 'Not recorded'}</div>
          </div>
          <div className="profile-meta-box">
            <div className="profile-meta-label">Emergency Contact</div>
            <div className="profile-meta-value">
              {ec.name ? (
                <>
                  <strong>{ec.name}</strong>
                  {ec.relation ? ` (${ec.relation})` : ''}
                  {ec.phone ? ` — ${ec.phone}` : ''}
                </>
              ) : (
                'Not recorded'
              )}
            </div>
          </div>
          {showClinicalNotes && (
            <div className="profile-meta-box">
              <div className="profile-meta-label">Clinical Notes</div>
              <div className="profile-meta-value">
                {patient.clinicalNotes || 'No clinical notes recorded'}
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="profile-content-grid">
        {/* Vertical Timeline */}
        <section className="hms-card">
          <div className="hms-card-header">
            <div>
              <h2 className="hms-card-title">Clinical Timeline</h2>
              <p className="hms-card-subtitle">
                Chronological history of appointments, admissions, and follow-up calls
              </p>
            </div>
          </div>
          <div className="hms-card-body">
            {timelineEvents.length === 0 ? (
              <EmptyState
                icon="🗓️"
                title="No clinical events yet"
                description="Appointments, inpatient admissions, and follow-up calls for this patient will appear here."
              />
            ) : (
              <div className="vertical-timeline">
                {timelineEvents.map((ev) => (
                  <div key={ev.id} className={`timeline-item timeline-${ev.type}`}>
                    <div className="timeline-marker" />
                    <div className="timeline-card">
                      <div className="timeline-card-top">
                        <span className="timeline-date">{formatDateTime(ev.date)}</span>
                        <StatusBadge status={ev.status} />
                      </div>
                      <h4 className="timeline-title">{ev.title}</h4>
                      <div className="timeline-meta">{ev.meta}</div>
                      <p className="timeline-detail">{ev.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Future Phase Sections / Summary Side Column */}
        <div className="profile-side-col">
          <section className="hms-card">
            <div className="hms-card-header">
              <h3 className="hms-card-title">Prescriptions & Pharmacy</h3>
            </div>
            <EmptyState
              icon="💊"
              title="No prescriptions recorded"
              description="Outpatient prescriptions and dispensing history will appear here in Phase 3."
            />
          </section>

          <section className="hms-card">
            <div className="hms-card-header">
              <h3 className="hms-card-title">Lab Reports & Diagnostics</h3>
            </div>
            <EmptyState
              icon="🧪"
              title="No lab reports yet"
              description="Diagnostic orders and lab test results will appear here in Phase 3."
            />
          </section>
        </div>
      </div>
    </div>
  );
};

export default PatientProfile;
