import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  admitPatient,
  fetchBedForecast,
  fetchBeds,
  fetchPatients,
  updateBedStatus,
} from '../api/endpoints';
import { extractApiError } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useDebounce } from '../hooks/useDebounce';
import { useToast } from '../components/Toast';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import DischargeModal from '../components/DischargeModal';
import {
  canAdmitPatient,
  canDischargePatient,
  canUpdateBedStatus,
} from '../utils/roles';
import { formatDate, formatDurationMinutes } from '../utils/formatDate';
import './BedBoard.css';

const MANUAL_STATUS_BUTTONS = [
  { value: 'available', label: 'Mark Available', className: 'btn-success' },
  { value: 'cleaning', label: 'Mark Cleaning', className: 'btn-secondary' },
  { value: 'reserved', label: 'Mark Reserved', className: 'btn-info' },
];

const getDefaultExpectedDischarge = () => {
  const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
};

const BedBoard = () => {
  const { user } = useAuth();
  const toast = useToast();

  const allowBedStatus = canUpdateBedStatus(user?.role);
  const allowAdmit = canAdmitPatient(user?.role);
  const allowDischarge = canDischargePatient(user?.role);

  const [wards, setWards] = useState([]);
  const [summary, setSummary] = useState({});
  const [forecast, setForecast] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedBed, setSelectedBed] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Admit patient form inside bed modal
  const [showAdmitForm, setShowAdmitForm] = useState(false);
  const [patientSearch, setPatientSearch] = useState('');
  const debouncedPatientSearch = useDebounce(patientSearch, 300);
  const [patientOptions, setPatientOptions] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [expectedDischargeDate, setExpectedDischargeDate] = useState(getDefaultExpectedDischarge);
  const [diagnosis, setDiagnosis] = useState('');
  const [isHighRisk, setIsHighRisk] = useState(false);
  const [admitting, setAdmitting] = useState(false);

  // Discharge modal from occupied bed
  const [dischargeAdmission, setDischargeAdmission] = useState(null);

  const loadBedData = useCallback(async () => {
    setLoading(true);
    try {
      const [bedsRes, forecastRes] = await Promise.all([
        fetchBeds(),
        fetchBedForecast(3),
      ]);
      setWards(bedsRes.data?.data || []);
      setSummary(bedsRes.data?.summary || {});
      setForecast(forecastRes.data?.data || []);
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to load bed board');
      toast.error(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadBedData();
  }, [loadBedData]);

  useEffect(() => {
    if (!selectedBed || !showAdmitForm) return undefined;
    let active = true;
    const search = async () => {
      try {
        const res = await fetchPatients({
          search: debouncedPatientSearch.trim() || undefined,
          limit: 8,
        });
        if (active) setPatientOptions(res.data?.data || []);
      } catch (_err) {
        if (active) setPatientOptions([]);
      }
    };
    search();
    return () => {
      active = false;
    };
  }, [selectedBed, showAdmitForm, debouncedPatientSearch]);

  const openBedModal = (bed) => {
    setSelectedBed(bed);
    setShowAdmitForm(bed.status === 'available' && allowAdmit && !allowBedStatus);
    setSelectedPatient(null);
    setPatientSearch('');
    setExpectedDischargeDate(getDefaultExpectedDischarge());
    setDiagnosis('');
    setIsHighRisk(false);
  };

  const handleStatusChange = async (nextStatus) => {
    if (!selectedBed) return;
    setUpdatingStatus(true);
    try {
      await updateBedStatus(selectedBed._id, nextStatus);
      toast.success(`Bed ${selectedBed.bedNumber} set to ${nextStatus}`);
      setSelectedBed(null);
      await loadBedData();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to update bed status');
      toast.error(parsed.message);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAdmitSubmit = async (e) => {
    e.preventDefault();
    if (!selectedBed || !selectedPatient) {
      toast.error('Please select a patient to admit');
      return;
    }

    setAdmitting(true);
    try {
      await admitPatient({
        patient: selectedPatient._id,
        bed: selectedBed._id,
        expectedDischargeDate: expectedDischargeDate
          ? new Date(`${expectedDischargeDate}T11:00:00.000Z`).toISOString()
          : null,
        diagnosis: diagnosis.trim(),
        isHighRisk,
      });
      toast.success(`Admitted ${selectedPatient.name} to ${selectedBed.bedNumber}`);
      setSelectedBed(null);
      await loadBedData();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to admit patient');
      toast.error(parsed.message);
    } finally {
      setAdmitting(false);
    }
  };

  if (loading) {
    return <Loader text="Loading ward bed board and forecast..." />;
  }

  return (
    <div className="bedboard-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Ward Bed Board</h1>
          <p className="page-subtitle">
            Real-time bed status across wards, overdue cleaning alerts, and 3-day free-bed forecast.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadBedData}>
          ↻ Refresh
        </button>
      </div>

      {/* Summary & Legend Strip */}
      <div className="bed-summary-bar">
        <div className="bed-legend">
          <span className="legend-pill legend-available">
            <span className="legend-dot" /> Available ({summary.available || 0})
          </span>
          <span className="legend-pill legend-occupied">
            <span className="legend-dot" /> Occupied ({summary.occupied || 0})
          </span>
          <span className="legend-pill legend-cleaning">
            <span className="legend-dot" /> Cleaning ({summary.cleaning || 0})
          </span>
          <span className="legend-pill legend-reserved">
            <span className="legend-dot" /> Reserved ({summary.reserved || 0})
          </span>
        </div>
        <div className="bed-total-text">Total Beds: {summary.total || 0}</div>
      </div>

      {/* 3-Day Free-Bed Forecast */}
      <section className="hms-card forecast-card">
        <div className="hms-card-header">
          <div>
            <h2 className="hms-card-title">3-Day Free-Bed Forecast</h2>
            <p className="hms-card-subtitle">
              Projected available beds based on current free beds and scheduled expected discharges
            </p>
          </div>
        </div>
        <div className="forecast-grid">
          {forecast.length === 0 ? (
            <EmptyState title="No forecast data" />
          ) : (
            forecast.map((day, idx) => (
              <div key={day.date} className="forecast-day-tile">
                <div className="forecast-day-label">
                  {idx === 0 ? 'Today' : idx === 1 ? 'Tomorrow' : formatDate(day.date)}
                </div>
                <div className="forecast-day-date">{day.date}</div>
                <div className="forecast-free-count">{day.expectedFreeBeds} free beds</div>
                <div className="forecast-discharge-meta">
                  +{day.expectedDischarges} expected discharge
                  {day.expectedDischarges === 1 ? '' : 's'}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Wards & Bed Tiles */}
      {wards.length === 0 ? (
        <div className="hms-card">
          <EmptyState title="No beds found" description="No hospital wards are configured yet." />
        </div>
      ) : (
        <div className="wards-stack">
          {wards.map((wardGroup) => (
            <section key={wardGroup.ward} className="hms-card ward-section">
              <div className="hms-card-header">
                <div>
                  <h2 className="hms-card-title">{wardGroup.ward}</h2>
                  <p className="hms-card-subtitle">
                    {wardGroup.counts?.available || 0} available •{' '}
                    {wardGroup.counts?.occupied || 0} occupied •{' '}
                    {wardGroup.counts?.cleaning || 0} cleaning •{' '}
                    {wardGroup.counts?.reserved || 0} reserved
                  </p>
                </div>
              </div>

              <div className="beds-grid">
                {wardGroup.beds.map((bed) => {
                  const cleaningMins = bed.statusChangedAt
                    ? Math.floor((Date.now() - new Date(bed.statusChangedAt).getTime()) / 60000)
                    : 0;

                  return (
                    <button
                      key={bed._id}
                      type="button"
                      className={`bed-tile bed-${bed.status} ${
                        bed.cleaningTooLong ? 'pulse-warning bed-cleaning-alert' : ''
                      }`}
                      onClick={() => openBedModal(bed)}
                    >
                      <div className="bed-tile-top">
                        <span className="bed-number">{bed.bedNumber}</span>
                        <StatusBadge status={bed.status} />
                      </div>

                      <div className="bed-tile-body">
                        {bed.status === 'occupied' ? (
                          <>
                            <div className="bed-patient-name">
                              {bed.patientName || bed.currentAdmission?.patient?.name || 'Occupied'}
                            </div>
                            {bed.currentAdmission?.diagnosis && (
                              <div className="bed-sub-info">{bed.currentAdmission.diagnosis}</div>
                            )}
                          </>
                        ) : bed.status === 'cleaning' ? (
                          <div className="bed-sub-info">
                            {bed.cleaningTooLong ? (
                              <span className="cleaning-overdue-tag">
                                ⚠ Cleaning {formatDurationMinutes(cleaningMins)} (&gt;2h)
                              </span>
                            ) : (
                              `Cleaning for ${formatDurationMinutes(cleaningMins)}`
                            )}
                          </div>
                        ) : bed.status === 'reserved' ? (
                          <div className="bed-sub-info">Held / Reserved</div>
                        ) : (
                          <div className="bed-sub-info">Ready for admission</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Bed Action Modal */}
      <Modal
        isOpen={Boolean(selectedBed)}
        onClose={() => setSelectedBed(null)}
        title={selectedBed ? `Bed ${selectedBed.bedNumber} — ${selectedBed.ward}` : 'Bed Details'}
        size="md"
        footer={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setSelectedBed(null)}
          >
            Close
          </button>
        }
      >
        {selectedBed && (
          <div className="bed-modal-content">
            <div className="bed-modal-status-row">
              <span>Current Status:</span>
              <StatusBadge status={selectedBed.status} />
              {selectedBed.cleaningTooLong && (
                <StatusBadge status="critical" label="Cleaning > 2 hours!" />
              )}
            </div>

            {selectedBed.status === 'occupied' && selectedBed.currentAdmission && (
              <div className="bed-occupied-box">
                <div className="bed-occupied-title">
                  Patient:{' '}
                  {selectedBed.currentAdmission.patient?._id ? (
                    <Link to={`/patients/${selectedBed.currentAdmission.patient._id}`}>
                      {selectedBed.currentAdmission.patient.name}
                    </Link>
                  ) : (
                    selectedBed.patientName
                  )}
                </div>
                <div className="bed-occupied-meta">
                  <div>UHID: {selectedBed.currentAdmission.patient?.uhid || '—'}</div>
                  <div>Diagnosis: {selectedBed.currentAdmission.diagnosis || '—'}</div>
                  <div>Admitted: {formatDate(selectedBed.currentAdmission.admitDate)}</div>
                  <div>
                    Expected Discharge:{' '}
                    {formatDate(selectedBed.currentAdmission.expectedDischargeDate)}
                  </div>
                </div>
                {allowDischarge && (
                  <div style={{ marginTop: '12px' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        const adm = {
                          ...selectedBed.currentAdmission,
                          bed: { ward: selectedBed.ward, bedNumber: selectedBed.bedNumber },
                        };
                        setSelectedBed(null);
                        setDischargeAdmission(adm);
                      }}
                    >
                      Discharge Patient
                    </button>
                  </div>
                )}
              </div>
            )}

            {selectedBed.status !== 'occupied' && allowBedStatus && (
              <div className="bed-status-actions">
                <div className="bed-section-heading">Change Bed Status</div>
                <div className="bed-status-btns">
                  {MANUAL_STATUS_BUTTONS.filter((b) => b.value !== selectedBed.status).map(
                    (btn) => (
                      <button
                        key={btn.value}
                        type="button"
                        className={`btn btn-sm ${btn.className}`}
                        disabled={updatingStatus}
                        onClick={() => handleStatusChange(btn.value)}
                      >
                        {btn.label}
                      </button>
                    )
                  )}
                </div>
              </div>
            )}

            {selectedBed.status === 'available' && allowAdmit && (
              <div className="bed-admit-section">
                {!showAdmitForm ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowAdmitForm(true)}
                  >
                    + Admit Patient to {selectedBed.bedNumber}
                  </button>
                ) : (
                  <form onSubmit={handleAdmitSubmit} className="form-grid">
                    <div className="form-group full-width">
                      <div className="bed-section-heading">Admit Patient</div>
                      {selectedPatient ? (
                        <div className="selected-patient-pill">
                          <span>
                            <strong>{selectedPatient.name}</strong> ({selectedPatient.uhid})
                          </span>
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
                            type="search"
                            className="form-input"
                            placeholder="Search patient by name, phone, or UHID..."
                            value={patientSearch}
                            onChange={(e) => setPatientSearch(e.target.value)}
                          />
                          <div className="patient-picker-list">
                            {patientOptions.length === 0 ? (
                              <div className="patient-picker-empty">No matching patients</div>
                            ) : (
                              patientOptions.map((p) => (
                                <button
                                  key={p._id}
                                  type="button"
                                  className="patient-picker-option"
                                  onClick={() => setSelectedPatient(p)}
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
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="admit-exp-date">
                        Expected Discharge
                      </label>
                      <input
                        id="admit-exp-date"
                        type="date"
                        className="form-input"
                        value={expectedDischargeDate}
                        onChange={(e) => setExpectedDischargeDate(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ justifyContent: 'flex-end' }}>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={isHighRisk}
                          onChange={(e) => setIsHighRisk(e.target.checked)}
                        />
                        <span>High-risk admission</span>
                      </label>
                    </div>

                    <div className="form-group full-width">
                      <label className="form-label" htmlFor="admit-diagnosis">
                        Admission Diagnosis
                      </label>
                      <input
                        id="admit-diagnosis"
                        type="text"
                        className="form-input"
                        placeholder="e.g. Post-operative monitoring"
                        value={diagnosis}
                        onChange={(e) => setDiagnosis(e.target.value)}
                      />
                    </div>

                    <div className="form-group full-width">
                      <button type="submit" className="btn btn-primary" disabled={admitting}>
                        {admitting ? 'Admitting...' : 'Confirm Admission'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <DischargeModal
        isOpen={Boolean(dischargeAdmission)}
        onClose={() => setDischargeAdmission(null)}
        admission={dischargeAdmission}
        onSuccess={loadBedData}
      />
    </div>
  );
};

export default BedBoard;
