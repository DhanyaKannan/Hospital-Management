import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createAppointment,
  fetchAppointments,
  fetchPatients,
  fetchUsers,
  updateAppointmentStatus,
} from '../api/endpoints';
import { extractApiError } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useDebounce } from '../hooks/useDebounce';
import { useToast } from '../components/Toast';
import DataTable from '../components/DataTable';
import Modal, { ConfirmModal } from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { canBookAppointment, getAllowedAppointmentActions } from '../utils/roles';
import {
  formatDateTime,
  formatDurationMinutes,
  getTodayUTCInputDate,
} from '../utils/formatDate';
import './Appointments.css';

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'booked', label: 'Booked' },
  { value: 'checked_in', label: 'Checked In' },
  { value: 'in_consultation', label: 'In Consultation' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No Show' },
];

const ACTION_CONFIG = {
  checked_in: { label: 'Check-in', className: 'btn-info', needsConfirm: false },
  in_consultation: { label: 'Start consultation', className: 'btn-primary', needsConfirm: false },
  completed: { label: 'Complete', className: 'btn-success', needsConfirm: false },
  cancelled: { label: 'Cancel', className: 'btn-danger-outline', needsConfirm: true },
  no_show: { label: 'No-show', className: 'btn-secondary', needsConfirm: true },
};

const getDefaultDateTimeLocal = () => {
  const now = new Date();
  now.setMinutes(now.getMinutes() + 30 - (now.getMinutes() % 15), 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
};

const Appointments = () => {
  const { user } = useAuth();
  const toast = useToast();

  const allowBook = canBookAppointment(user?.role);

  const [appointments, setAppointments] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, pages: 1 });
  const [loading, setLoading] = useState(true);

  const [dateFilter, setDateFilter] = useState(getTodayUTCInputDate);
  const [doctorFilter, setDoctorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [doctors, setDoctors] = useState([]);
  const [busyApptId, setBusyApptId] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  // Book modal state
  const [bookOpen, setBookOpen] = useState(false);
  const [patientQuery, setPatientQuery] = useState('');
  const debouncedPatientQuery = useDebounce(patientQuery, 300);
  const [patientResults, setPatientResults] = useState([]);
  const [loadingPatients, setLoadingPatients] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [bookDoctor, setBookDoctor] = useState('');
  const [bookDateTime, setBookDateTime] = useState(getDefaultDateTimeLocal);
  const [bookDepartment, setBookDepartment] = useState('');
  const [bookReason, setBookReason] = useState('');
  const [bookNotes, setBookNotes] = useState('');
  const [bookErrors, setBookErrors] = useState({});
  const [booking, setBooking] = useState(false);

  const loadDoctors = useCallback(async () => {
    try {
      if (user?.role === 'admin') {
        const res = await fetchUsers({ role: 'doctor', limit: 100 });
        setDoctors(res.data?.data || []);
        return;
      }

      // Non-admin roles cannot access /api/users; derive active doctors from recent appointments
      const res = await fetchAppointments({ limit: 100 });
      const map = new Map();
      (res.data?.data || []).forEach((appt) => {
        if (appt.doctor && appt.doctor._id) {
          map.set(appt.doctor._id, appt.doctor);
        }
      });
      if (user?.role === 'doctor' && user._id && !map.has(user._id)) {
        map.set(user._id, { _id: user._id, name: user.name, email: user.email });
      }
      setDoctors(Array.from(map.values()));
    } catch (_err) {
      // Non-fatal: doctor list remains optional filter
    }
  }, [user]);

  useEffect(() => {
    loadDoctors();
  }, [loadDoctors]);

  useEffect(() => {
    setPage(1);
  }, [dateFilter, doctorFilter, statusFilter]);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAppointments({
        date: dateFilter || undefined,
        doctor: doctorFilter || undefined,
        status: statusFilter || undefined,
        page,
        limit: 20,
      });
      setAppointments(res.data?.data || []);
      setPagination(res.data?.pagination || { total: 0, page: 1, limit: 20, pages: 1 });
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to load appointments');
      toast.error(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [dateFilter, doctorFilter, statusFilter, page, toast]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  // Search patients for booking modal
  useEffect(() => {
    if (!bookOpen) return;
    let active = true;
    const search = async () => {
      setLoadingPatients(true);
      try {
        const res = await fetchPatients({
          search: debouncedPatientQuery.trim() || undefined,
          limit: 8,
        });
        if (active) {
          setPatientResults(res.data?.data || []);
        }
      } catch (_err) {
        if (active) setPatientResults([]);
      } finally {
        if (active) setLoadingPatients(false);
      }
    };
    search();
    return () => {
      active = false;
    };
  }, [bookOpen, debouncedPatientQuery]);

  const openBookModal = () => {
    setSelectedPatient(null);
    setPatientQuery('');
    setBookDoctor(doctors[0]?._id || '');
    setBookDateTime(getDefaultDateTimeLocal());
    setBookDepartment('');
    setBookReason('');
    setBookNotes('');
    setBookErrors({});
    setBookOpen(true);
  };

  const handleStatusTransition = async (appointment, nextStatus) => {
    setBusyApptId(appointment._id);
    try {
      await updateAppointmentStatus(appointment._id, nextStatus);
      toast.success(
        `Appointment #${appointment.tokenNumber} updated to ${nextStatus.replace(/_/g, ' ')}`
      );
      setConfirmAction(null);
      await loadAppointments();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to update appointment status');
      toast.error(parsed.message);
    } finally {
      setBusyApptId(null);
    }
  };

  const handleBookSubmit = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!selectedPatient) errors.patient = 'Please select a patient';
    if (!bookDoctor) errors.doctor = 'Please select a doctor';
    if (!bookDateTime) errors.dateTime = 'Please select date and time';

    if (Object.keys(errors).length > 0) {
      setBookErrors(errors);
      return;
    }

    setBooking(true);
    setBookErrors({});
    try {
      await createAppointment({
        patient: selectedPatient._id,
        doctor: bookDoctor,
        dateTime: new Date(bookDateTime).toISOString(),
        department: bookDepartment.trim(),
        reason: bookReason.trim(),
        notes: bookNotes.trim(),
      });
      toast.success(`Appointment booked for ${selectedPatient.name}`);
      setBookOpen(false);
      await loadAppointments();
      await loadDoctors();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to book appointment');
      setBookErrors(parsed.fieldErrors);
      toast.error(parsed.message);
    } finally {
      setBooking(false);
    }
  };

  const columns = [
    {
      key: 'tokenNumber',
      header: 'Token',
      render: (row) => <span className="token-pill">#{row.tokenNumber}</span>,
    },
    {
      key: 'patient',
      header: 'Patient',
      render: (row) => (
        <div>
          {row.patient?._id ? (
            <Link to={`/patients/${row.patient._id}`} className="appt-patient-link">
              {row.patient.name}
            </Link>
          ) : (
            <span>{row.patient?.name || 'Unknown'}</span>
          )}
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {row.patient?.uhid || ''} {row.patient?.phone ? `• ${row.patient.phone}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'doctor',
      header: 'Doctor & Dept',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 500 }}>{row.doctor?.name || '—'}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {row.department || row.reason || 'General'}
          </div>
        </div>
      ),
    },
    {
      key: 'dateTime',
      header: 'Schedule',
      render: (row) => (
        <div>
          <div>{formatDateTime(row.dateTime)}</div>
          {row.flowStage && row.status !== 'booked' && row.status !== 'cancelled' && row.status !== 'no_show' && (
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
              Stage: <strong>{row.flowStage}</strong> ({formatDurationMinutes(row.minutesInStage)})
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => {
        const actions = getAllowedAppointmentActions(row.status, user?.role);
        if (actions.length === 0) {
          return <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>No actions</span>;
        }
        return (
          <div className="appt-actions-cell">
            {actions.map((targetStatus) => {
              const cfg = ACTION_CONFIG[targetStatus];
              const isBusy = busyApptId === row._id;
              return (
                <button
                  key={targetStatus}
                  type="button"
                  className={`btn btn-sm ${cfg.className}`}
                  disabled={isBusy}
                  onClick={() => {
                    if (cfg.needsConfirm) {
                      setConfirmAction({ appointment: row, nextStatus: targetStatus, label: cfg.label });
                    } else {
                      handleStatusTransition(row, targetStatus);
                    }
                  }}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>
        );
      },
    },
  ];

  return (
    <div className="appointments-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Appointments</h1>
          <p className="page-subtitle">
            Schedule visits, manage check-ins, and track valid clinical status transitions.
          </p>
        </div>
        {allowBook && (
          <button type="button" className="btn btn-primary" onClick={openBookModal}>
            + Book Appointment
          </button>
        )}
      </div>

      <div className="hms-card">
        <div className="appt-filters-bar">
          <div className="filter-group">
            <div className="filter-field">
              <label className="filter-label" htmlFor="appt-date-filter">
                Date
              </label>
              <div className="date-filter-wrap">
                <input
                  id="appt-date-filter"
                  type="date"
                  className="form-input"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                />
                {dateFilter && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDateFilter('')}
                  >
                    All Dates
                  </button>
                )}
              </div>
            </div>

            <div className="filter-field">
              <label className="filter-label" htmlFor="appt-doctor-filter">
                Doctor
              </label>
              <select
                id="appt-doctor-filter"
                className="form-select"
                value={doctorFilter}
                onChange={(e) => setDoctorFilter(e.target.value)}
              >
                <option value="">All Doctors</option>
                {doctors.map((doc) => (
                  <option key={doc._id} value={doc._id}>
                    {doc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-field">
              <label className="filter-label" htmlFor="appt-status-filter">
                Status
              </label>
              <select
                id="appt-status-filter"
                className="form-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setDateFilter(getTodayUTCInputDate());
              setDoctorFilter('');
              setStatusFilter('');
            }}
          >
            Reset to Today
          </button>
        </div>

        <DataTable
          columns={columns}
          data={appointments}
          loading={loading}
          emptyTitle="No appointments match filters"
          emptyDescription="Adjust the date, doctor, or status filter, or book a new appointment."
          pagination={pagination}
          onPageChange={setPage}
        />
      </div>

      {/* Book Appointment Modal */}
      <Modal
        isOpen={bookOpen}
        onClose={() => setBookOpen(false)}
        title="Book Appointment"
        subtitle="Token numbers are automatically generated per doctor per day"
        size="lg"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setBookOpen(false)}
              disabled={booking}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="book-appt-form"
              className="btn btn-primary"
              disabled={booking}
            >
              {booking ? 'Booking...' : 'Confirm Booking'}
            </button>
          </>
        }
      >
        <form id="book-appt-form" onSubmit={handleBookSubmit} className="form-grid">
          <div className="form-group full-width">
            <label className="form-label" htmlFor="book-patient-search">
              Patient Search Select <span className="required">*</span>
            </label>
            {selectedPatient ? (
              <div className="selected-patient-pill">
                <div>
                  <strong>{selectedPatient.name}</strong> ({selectedPatient.uhid}) •{' '}
                  {selectedPatient.phone}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedPatient(null)}
                >
                  Change
                </button>
              </div>
            ) : (
              <>
                <input
                  id="book-patient-search"
                  type="search"
                  className={`form-input ${bookErrors.patient ? 'is-error' : ''}`}
                  placeholder="Type patient name, phone, or UHID..."
                  value={patientQuery}
                  onChange={(e) => setPatientQuery(e.target.value)}
                />
                <div className="patient-picker-list">
                  {loadingPatients ? (
                    <div className="patient-picker-empty">Searching patients...</div>
                  ) : patientResults.length === 0 ? (
                    <div className="patient-picker-empty">No patients found</div>
                  ) : (
                    patientResults.map((p) => (
                      <button
                        key={p._id}
                        type="button"
                        className="patient-picker-option"
                        onClick={() => {
                          setSelectedPatient(p);
                          setBookErrors((prev) => ({ ...prev, patient: '' }));
                        }}
                      >
                        <span className="patient-picker-name">{p.name}</span>
                        <span className="patient-picker-meta">
                          {p.uhid} • {p.phone}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
            {bookErrors.patient && <span className="form-error">{bookErrors.patient}</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="book-doctor">
              Doctor <span className="required">*</span>
            </label>
            <select
              id="book-doctor"
              className={`form-select ${bookErrors.doctor ? 'is-error' : ''}`}
              value={bookDoctor}
              onChange={(e) => setBookDoctor(e.target.value)}
            >
              <option value="">Select Doctor</option>
              {doctors.map((doc) => (
                <option key={doc._id} value={doc._id}>
                  {doc.name}
                </option>
              ))}
            </select>
            {bookErrors.doctor && <span className="form-error">{bookErrors.doctor}</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="book-datetime">
              Date &amp; Time <span className="required">*</span>
            </label>
            <input
              id="book-datetime"
              type="datetime-local"
              className={`form-input ${bookErrors.dateTime ? 'is-error' : ''}`}
              value={bookDateTime}
              onChange={(e) => setBookDateTime(e.target.value)}
            />
            {bookErrors.dateTime && <span className="form-error">{bookErrors.dateTime}</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="book-dept">
              Department
            </label>
            <input
              id="book-dept"
              type="text"
              className="form-input"
              placeholder="e.g. General Medicine, Cardiology"
              value={bookDepartment}
              onChange={(e) => setBookDepartment(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="book-reason">
              Reason for Visit
            </label>
            <input
              id="book-reason"
              type="text"
              className="form-input"
              placeholder="e.g. Routine checkup"
              value={bookReason}
              onChange={(e) => setBookReason(e.target.value)}
            />
          </div>

          <div className="form-group full-width">
            <label className="form-label" htmlFor="book-notes">
              Notes
            </label>
            <textarea
              id="book-notes"
              rows={2}
              className="form-textarea"
              placeholder="Optional scheduling notes..."
              value={bookNotes}
              onChange={(e) => setBookNotes(e.target.value)}
            />
          </div>
        </form>
      </Modal>

      {/* Confirm Cancel / No-Show */}
      <ConfirmModal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() =>
          confirmAction &&
          handleStatusTransition(confirmAction.appointment, confirmAction.nextStatus)
        }
        title={`Confirm ${confirmAction?.label || 'Action'}`}
        message={`Mark Token #${confirmAction?.appointment?.tokenNumber} (${
          confirmAction?.appointment?.patient?.name || 'Patient'
        }) as ${confirmAction?.label}? This cannot be undone.`}
        confirmText={confirmAction?.label || 'Confirm'}
        confirmVariant={confirmAction?.nextStatus === 'cancelled' ? 'danger' : 'primary'}
        loading={Boolean(busyApptId)}
      />
    </div>
  );
};

export default Appointments;
