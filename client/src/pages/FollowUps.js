import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  completeFollowUp,
  fetchAdmissions,
  fetchFollowUps,
  fetchPriorityFollowUps,
} from '../api/endpoints';
import { extractApiError } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { ConfirmModal } from '../components/Modal';
import RecordCallModal from '../components/RecordCallModal';
import DischargeModal from '../components/DischargeModal';
import { canDischargePatient, canRecordFollowUp } from '../utils/roles';
import { formatDate, formatDateTime } from '../utils/formatDate';
import './FollowUps.css';

const STATUS_FILTERS = [
  { value: '', label: 'Priority Queue (Active)' },
  { value: 'all', label: 'All Follow-ups' },
  { value: 'pending', label: 'Pending' },
  { value: 'called', label: 'Called' },
  { value: 'reached', label: 'Reached' },
  { value: 'not_reachable', label: 'Not Reachable' },
  { value: 'completed', label: 'Completed' },
];

const FollowUps = () => {
  const { user } = useAuth();
  const toast = useToast();

  const allowCall = canRecordFollowUp(user?.role);
  const allowDischarge = canDischargePatient(user?.role);

  const [activeTab, setActiveTab] = useState('followups'); // 'followups' | 'admitted'
  const [statusFilter, setStatusFilter] = useState('');
  const [followUps, setFollowUps] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, pages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [expandedIds, setExpandedIds] = useState({});
  const [callTarget, setCallTarget] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [completing, setCompleting] = useState(false);

  // Admitted patients list for Discharge workflow
  const [admittedList, setAdmittedList] = useState([]);
  const [loadingAdmitted, setLoadingAdmitted] = useState(false);
  const [dischargeTarget, setDischargeTarget] = useState(null);

  useEffect(() => {
    setPage(1);
  }, [statusFilter]);

  const loadFollowUps = useCallback(async () => {
    setLoading(true);
    try {
      if (statusFilter === '') {
        const res = await fetchPriorityFollowUps();
        const items = res.data?.data || [];
        setFollowUps(items);
        setPagination({ total: items.length, page: 1, limit: items.length || 20, pages: 1 });
      } else {
        const res = await fetchFollowUps({
          status: statusFilter === 'all' ? undefined : statusFilter,
          page,
          limit: 20,
        });
        const items = (res.data?.data || []).sort((a, b) => (b.score || 0) - (a.score || 0));
        setFollowUps(items);
        setPagination(res.data?.pagination || { total: items.length, page: 1, limit: 20, pages: 1 });
      }
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to load follow-ups');
      toast.error(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page, toast]);

  const loadAdmitted = useCallback(async () => {
    setLoadingAdmitted(true);
    try {
      const res = await fetchAdmissions({ status: 'admitted', limit: 100 });
      setAdmittedList(res.data?.data || []);
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to load admitted patients');
      toast.error(parsed.message);
    } finally {
      setLoadingAdmitted(false);
    }
  }, [toast]);

  useEffect(() => {
    if (activeTab === 'followups') {
      loadFollowUps();
    } else {
      loadAdmitted();
    }
  }, [activeTab, loadFollowUps, loadAdmitted]);

  const toggleHistory = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleConfirmComplete = async () => {
    if (!completeTarget) return;
    setCompleting(true);
    try {
      await completeFollowUp(completeTarget._id);
      toast.success(
        `Follow-up for ${completeTarget.patientName || completeTarget.patient?.name} marked complete`
      );
      setCompleteTarget(null);
      await loadFollowUps();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to complete follow-up');
      toast.error(parsed.message);
    } finally {
      setCompleting(false);
    }
  };

  const scoreCounts = useMemo(() => {
    const counts = { critical: 0, high: 0, medium: 0, low: 0 };
    followUps.forEach((f) => {
      const lbl = f.label || f.priority || 'low';
      if (counts[lbl] !== undefined) counts[lbl] += 1;
    });
    return counts;
  }, [followUps]);

  return (
    <div className="followups-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Follow-Up Tracker &amp; Discharges</h1>
          <p className="page-subtitle">
            Risk-scored post-discharge callback queue, call logs, and inpatient discharge workflow.
          </p>
        </div>

        <div className="fu-tabs">
          <button
            type="button"
            className={`fu-tab-btn ${activeTab === 'followups' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('followups')}
          >
            📞 Callback Queue
          </button>
          <button
            type="button"
            className={`fu-tab-btn ${activeTab === 'admitted' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('admitted')}
          >
            🏥 Admitted Patients ({admittedList.length || '…'})
          </button>
        </div>
      </div>

      {activeTab === 'followups' ? (
        <>
          <div className="hms-card">
            <div className="fu-toolbar">
              <div className="fu-status-pills">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.value || 'priority'}
                    type="button"
                    className={`fu-filter-pill ${statusFilter === f.value ? 'is-active' : ''}`}
                    onClick={() => setStatusFilter(f.value)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="fu-summary-chips">
                <StatusBadge status="critical" label={`Critical: ${scoreCounts.critical}`} />
                <StatusBadge status="high" label={`High: ${scoreCounts.high}`} />
                <StatusBadge status="medium" label={`Medium: ${scoreCounts.medium}`} />
              </div>
            </div>

            {loading ? (
              <div style={{ padding: '20px' }}>
                <Loader variant="skeleton" rows={5} />
              </div>
            ) : followUps.length === 0 ? (
              <EmptyState
                icon="📞"
                title="No follow-ups in this view"
                description="Try switching the status filter or discharge an admitted patient to generate a new follow-up."
              />
            ) : (
              <div className="fu-list">
                {followUps.map((fu) => {
                  const patientName = fu.patientName || fu.patient?.name || 'Unknown Patient';
                  const patientPhone = fu.patientPhone || fu.patient?.phone || '—';
                  const attempts = Array.isArray(fu.attempts) ? fu.attempts : [];
                  const isExpanded = Boolean(expandedIds[fu._id]);
                  const isCompleted = fu.status === 'completed';

                  return (
                    <div key={fu._id} className="fu-card">
                      <div className="fu-card-main">
                        <div className="fu-score-box">
                          <span className="fu-score-num">{fu.score ?? 0}</span>
                          <span className="fu-score-lbl">Score</span>
                        </div>

                        <div className="fu-details">
                          <div className="fu-badges-row">
                            <StatusBadge status={fu.label || fu.priority} />
                            <StatusBadge status={fu.status} />
                            {fu.isHighRisk && (
                              <StatusBadge status="high_risk" label="High Risk" />
                            )}
                            {fu.daysOverdue > 0 && (
                              <span className="fu-overdue-text">
                                {fu.daysOverdue} day{fu.daysOverdue === 1 ? '' : 's'} overdue
                              </span>
                            )}
                          </div>

                          <div className="fu-patient-row">
                            {fu.patient?._id ? (
                              <Link to={`/patients/${fu.patient._id}`} className="fu-patient-name">
                                {patientName}
                              </Link>
                            ) : (
                              <span className="fu-patient-name">{patientName}</span>
                            )}
                            {fu.patient?.uhid && (
                              <span className="uhid-code">{fu.patient.uhid}</span>
                            )}
                            <span className="fu-phone">📞 {patientPhone}</span>
                          </div>

                          <div className="fu-meta-row">
                            <span>
                              Diagnosis:{' '}
                              <strong>{fu.admission?.diagnosis || 'Post-discharge care'}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Due: <strong>{formatDate(fu.dueDate)}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Attempts: <strong>{fu.attemptCount ?? attempts.length}</strong>
                            </span>
                            {fu.nextCallDate && (
                              <>
                                <span>•</span>
                                <span>Next call: {formatDate(fu.nextCallDate)}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="fu-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => toggleHistory(fu._id)}
                          >
                            {isExpanded ? 'Hide' : 'History'} ({attempts.length})
                          </button>

                          {allowCall && !isCompleted && (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => setCallTarget(fu)}
                              >
                                Record call
                              </button>
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() => setCompleteTarget(fu)}
                              >
                                Mark complete
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="fu-history-panel">
                          <div className="fu-history-heading">Call Attempt History</div>
                          {attempts.length === 0 ? (
                            <div className="fu-history-empty">
                              No callback attempts recorded yet.
                            </div>
                          ) : (
                            <div className="fu-history-list">
                              {attempts
                                .slice()
                                .reverse()
                                .map((att, idx) => (
                                  <div key={idx} className="fu-history-item">
                                    <div className="fu-history-top">
                                      <StatusBadge status={att.outcome} />
                                      <span className="fu-history-date">
                                        {formatDateTime(att.calledAt)}
                                      </span>
                                      {typeof att.calledBy === 'object' && att.calledBy?.name && (
                                        <span className="fu-history-caller">
                                          by {att.calledBy.name}
                                        </span>
                                      )}
                                    </div>
                                    <div className="fu-history-note">
                                      {att.note || 'No notes provided.'}
                                    </div>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {statusFilter !== '' && pagination.pages > 1 && (
              <div className="datatable-pagination">
                <span className="datatable-page-info">
                  Page <strong>{pagination.page}</strong> of <strong>{pagination.pages}</strong> (
                  {pagination.total} total)
                </span>
                <div className="datatable-page-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= pagination.pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <section className="hms-card">
          <div className="hms-card-header">
            <div>
              <h2 className="hms-card-title">Currently Admitted Patients</h2>
              <p className="hms-card-subtitle">
                {allowDischarge
                  ? 'Discharging a patient frees their bed (sets to cleaning) and automatically creates a follow-up task.'
                  : 'View active inpatient admissions. Doctors and administrators can initiate discharge.'}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadAdmitted}
            >
              ↻ Refresh
            </button>
          </div>

          {loadingAdmitted ? (
            <div style={{ padding: '20px' }}>
              <Loader variant="skeleton" rows={4} />
            </div>
          ) : admittedList.length === 0 ? (
            <EmptyState
              icon="🏥"
              title="No active admissions"
              description="Admit a patient from the Bed Board to see them here."
            />
          ) : (
            <div className="admitted-grid">
              {admittedList.map((adm) => (
                <div key={adm._id} className="admitted-card">
                  <div className="admitted-card-top">
                    <div>
                      {adm.patient?._id ? (
                        <Link to={`/patients/${adm.patient._id}`} className="fu-patient-name">
                          {adm.patient.name}
                        </Link>
                      ) : (
                        <span className="fu-patient-name">Patient</span>
                      )}
                      <div className="admitted-sub">
                        {adm.patient?.uhid || '—'} • {adm.patient?.phone || '—'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <StatusBadge
                        status="info"
                        label={`${adm.bed?.ward || 'Ward'} • ${adm.bed?.bedNumber || 'Bed'}`}
                      />
                      {adm.isHighRisk && <StatusBadge status="high_risk" label="High Risk" />}
                    </div>
                  </div>

                  <div className="admitted-meta">
                    <div>
                      <strong>Diagnosis:</strong> {adm.diagnosis || '—'}
                    </div>
                    <div>
                      <strong>Admitted:</strong> {formatDate(adm.admitDate)} •{' '}
                      <strong>Expected Discharge:</strong>{' '}
                      {formatDate(adm.expectedDischargeDate)}
                    </div>
                  </div>

                  {allowDischarge && (
                    <div className="admitted-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setDischargeTarget(adm)}
                      >
                        Discharge &amp; Schedule Follow-up
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <RecordCallModal
        isOpen={Boolean(callTarget)}
        onClose={() => setCallTarget(null)}
        followUp={callTarget}
        onSuccess={loadFollowUps}
      />

      <ConfirmModal
        isOpen={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        onConfirm={handleConfirmComplete}
        title="Complete Follow-Up"
        message={`Mark follow-up for ${
          completeTarget?.patientName || completeTarget?.patient?.name || 'this patient'
        } as completed?`}
        confirmText="Mark Complete"
        confirmVariant="success"
        loading={completing}
      />

      <DischargeModal
        isOpen={Boolean(dischargeTarget)}
        onClose={() => setDischargeTarget(null)}
        admission={dischargeTarget}
        onSuccess={() => {
          loadAdmitted();
          loadFollowUps();
        }}
      />
    </div>
  );
};

export default FollowUps;
