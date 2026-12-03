import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchAppointmentFlow,
  fetchBeds,
  fetchDashboardSummary,
  fetchFollowUpAnalytics,
  fetchPriorityFollowUps,
  updateAppointmentStage,
} from '../api/endpoints';
import { extractApiError } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import RecordCallModal from '../components/RecordCallModal';
import {
  CLINICAL_OPERATIONS_ROLES,
  FLOW_STAGE_LABELS,
  FLOW_STAGE_ORDER,
  ROLE_LABELS,
  ROLES,
  canMoveFlowStage,
  canRecordFollowUp,
  hasAnyRole,
} from '../utils/roles';
import { formatDurationMinutes, formatTime } from '../utils/formatDate';
import './Dashboard.css';

const REFRESH_INTERVAL_MS = 30000;

const OUTCOME_CHART_COLORS = {
  pending: '#f59e0b',
  called: '#0284c7',
  reached: '#16a34a',
  not_reachable: '#dc2626',
  completed: '#0f766e',
};

const computeLiveMinutesInStage = (item, nowMs) => {
  const history = Array.isArray(item.stageHistory) ? item.stageHistory : [];
  const latest = history.length > 0 ? history[history.length - 1] : null;
  const refTime = (latest && latest.at) || item.checkedInAt;
  if (!refTime) {
    return item.minutesInStage || 0;
  }
  const diff = Math.floor((nowMs - new Date(refTime).getTime()) / 60000);
  return Math.max(0, diff);
};

const PlaceholderDashboard = ({ user }) => {
  const isPharmacist = user?.role === ROLES.PHARMACIST;
  return (
    <div className="dashboard-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {isPharmacist ? 'Pharmacy Workspace' : 'Laboratory Workspace'}
          </h1>
          <p className="page-subtitle">
            Signed in as {user?.name} ({ROLE_LABELS[user?.role] || user?.role})
          </p>
        </div>
      </div>

      <div className="hms-card placeholder-hero">
        <div className="placeholder-icon" aria-hidden="true">
          {isPharmacist ? '💊' : '🔬'}
        </div>
        <h2>
          {isPharmacist
            ? 'Pharmacy Dispensing Module — Coming in Next Phase'
            : 'Laboratory Diagnostics Module — Coming in Next Phase'}
        </h2>
        <p>
          {isPharmacist
            ? 'Outpatient e-prescriptions, pharmacy queue tracking, and inventory dispensing workflows will appear here once Phase 3 endpoints are activated.'
            : 'Lab test requisitions, sample collection status, and diagnostic report uploads will appear here once Phase 3 endpoints are activated.'}
        </p>
        <div className="placeholder-meta">
          <StatusBadge status="info" label={`Role: ${ROLE_LABELS[user?.role] || user?.role}`} />
          <StatusBadge status="success" label="Account Active" />
        </div>
      </div>
    </div>
  );
};

const Dashboard = () => {
  const { user } = useAuth();
  const toast = useToast();

  const canAccessOpsDashboard = hasAnyRole(user, CLINICAL_OPERATIONS_ROLES);
  const allowStageMove = canMoveFlowStage(user?.role);
  const allowFollowUpCall = canRecordFollowUp(user?.role);

  const [summary, setSummary] = useState(null);
  const [flowData, setFlowData] = useState({});
  const [priorityFollowUps, setPriorityFollowUps] = useState([]);
  const [wardBeds, setWardBeds] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [movingId, setMovingId] = useState(null);
  const [selectedFollowUp, setSelectedFollowUp] = useState(null);

  const loadDashboardData = useCallback(
    async (silent = false) => {
      if (!canAccessOpsDashboard) {
        setLoading(false);
        return;
      }

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const [summaryRes, flowRes, priorityRes, bedsRes, analyticsRes] = await Promise.all([
          fetchDashboardSummary(),
          fetchAppointmentFlow(),
          fetchPriorityFollowUps(),
          fetchBeds(),
          fetchFollowUpAnalytics(),
        ]);

        setSummary(summaryRes.data?.data || null);
        setFlowData(flowRes.data?.data || {});
        setPriorityFollowUps((priorityRes.data?.data || []).slice(0, 5));
        setWardBeds(bedsRes.data?.data || []);
        setAnalytics(analyticsRes.data?.data || null);
        setNowMs(Date.now());
        setLastUpdated(new Date());
      } catch (err) {
        const parsed = extractApiError(err, 'Failed to load dashboard data');
        toast.error(parsed.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [canAccessOpsDashboard, toast]
  );

  useEffect(() => {
    loadDashboardData(false);
  }, [loadDashboardData]);

  // Auto-refresh live flow & metrics every 30 seconds
  useEffect(() => {
    if (!canAccessOpsDashboard) return undefined;
    const apiTimer = setInterval(() => {
      loadDashboardData(true);
    }, REFRESH_INTERVAL_MS);

    // Tick live stage timer every 15 seconds between API refreshes
    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 15000);

    return () => {
      clearInterval(apiTimer);
      clearInterval(clockTimer);
    };
  }, [canAccessOpsDashboard, loadDashboardData]);

  const handleMoveStage = async (appointmentId, nextStage) => {
    setMovingId(appointmentId);
    try {
      await updateAppointmentStage(appointmentId, nextStage);
      toast.success(`Patient moved to ${FLOW_STAGE_LABELS[nextStage] || nextStage}`);
      await loadDashboardData(true);
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to move patient stage');
      toast.error(parsed.message);
    } finally {
      setMovingId(null);
    }
  };

  const bedChartData = useMemo(() => {
    return wardBeds.map((w) => ({
      ward: w.ward.replace(' Ward', ''),
      Occupied: w.counts?.occupied || 0,
      Available: w.counts?.available || 0,
      Cleaning: w.counts?.cleaning || 0,
      Reserved: w.counts?.reserved || 0,
    }));
  }, [wardBeds]);

  const followUpChartData = useMemo(() => {
    const counts = analytics?.counts || {};
    return [
      { key: 'pending', name: 'Pending', value: counts.pending || 0 },
      { key: 'called', name: 'Called', value: counts.called || 0 },
      { key: 'reached', name: 'Reached', value: counts.reached || 0 },
      { key: 'not_reachable', name: 'Not Reachable', value: counts.not_reachable || 0 },
      { key: 'completed', name: 'Completed', value: counts.completed || 0 },
    ].filter((item) => item.value > 0);
  }, [analytics]);

  if (!canAccessOpsDashboard) {
    return <PlaceholderDashboard user={user} />;
  }

  if (loading) {
    return <Loader text="Loading hospital operations dashboard..." />;
  }

  const todayAppointments = summary?.todayAppointments || {};
  const waitingOver30Min = summary?.patientFlow?.waitingOver30Min || 0;
  const bedsSummary = summary?.beds || {};
  const followUpSummary = summary?.followUps || {};
  const admissionsToday = summary?.admissionsToday || 0;
  const dischargesToday = summary?.dischargesToday || 0;

  return (
    <div className="dashboard-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Hospital Operations Dashboard</h1>
          <p className="page-subtitle">
            Live outpatient queue, bed capacity, and priority follow-up calls
            {lastUpdated && ` • Updated ${formatTime(lastUpdated)}`}
          </p>
        </div>
        <div className="dashboard-header-actions">
          <span className="auto-refresh-pill">
            <span className="pulse-dot" /> Auto-refresh 30s
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => loadDashboardData(true)}
            disabled={refreshing}
          >
            {refreshing ? 'Refreshing...' : '↻ Refresh'}
          </button>
        </div>
      </div>

      {/* Top Row StatCards */}
      <div className="dashboard-stats-grid">
        <StatCard
          title="Today's Appointments"
          value={todayAppointments.total ?? 0}
          subtitle={`${todayAppointments.checked_in || 0} waiting • ${todayAppointments.in_consultation || 0} in consult • ${todayAppointments.completed || 0} done`}
          accent="info"
          icon="📅"
        />
        <StatCard
          title="Waiting > 30 Min"
          value={waitingOver30Min}
          subtitle={waitingOver30Min > 0 ? 'Immediate queue attention needed' : 'Queue wait times healthy'}
          accent="danger"
          alert={waitingOver30Min > 0}
          icon="⏱️"
        />
        <StatCard
          title="Bed Occupancy"
          value={`${bedsSummary.occupancyPercentage ?? 0}%`}
          subtitle={`${bedsSummary.occupied || 0} occupied of ${bedsSummary.total || 0} beds (${bedsSummary.available || 0} free)`}
          accent="primary"
          icon="🛏️"
        />
        <StatCard
          title="Overdue Follow-ups"
          value={followUpSummary.overdueCount ?? 0}
          subtitle={`${followUpSummary.dueTodayCount || 0} due today • ${followUpSummary.criticalCount || 0} critical`}
          accent="warning"
          icon="📞"
        />
        <StatCard
          title="Admissions / Discharges"
          value={`${admissionsToday} / ${dischargesToday}`}
          subtitle="Today's inpatient movement"
          accent="success"
          icon="🏥"
        />
      </div>

      {/* Live Patient Flow Kanban Board */}
      <section className="hms-card flow-board-card" aria-label="Live Patient Flow Board">
        <div className="hms-card-header">
          <div>
            <h2 className="hms-card-title">Live Patient Flow Board</h2>
            <p className="hms-card-subtitle">
              Today&apos;s checked-in patients across stages. Cards waiting over 30 minutes are
              highlighted in red.
            </p>
          </div>
          <Link to="/appointments" className="btn btn-secondary btn-sm">
            Manage Appointments →
          </Link>
        </div>

        <div className="flow-kanban-scroll">
          <div className="flow-kanban-grid">
            {FLOW_STAGE_ORDER.map((stage, stageIndex) => {
              const items = Array.isArray(flowData[stage]) ? flowData[stage] : [];
              const nextStage =
                stageIndex < FLOW_STAGE_ORDER.length - 1
                  ? FLOW_STAGE_ORDER[stageIndex + 1]
                  : null;

              return (
                <div key={stage} className="flow-column">
                  <div className="flow-column-header">
                    <span className="flow-column-title">{FLOW_STAGE_LABELS[stage]}</span>
                    <span className="flow-column-count">{items.length}</span>
                  </div>

                  <div className="flow-column-body">
                    {items.length === 0 ? (
                      <div className="flow-empty-col">No patients</div>
                    ) : (
                      items.map((appt) => {
                        const liveMins = computeLiveMinutesInStage(appt, nowMs);
                        const isOverdueWait = stage === 'waiting' && liveMins > 30;
                        const isMoving = movingId === appt._id;

                        return (
                          <div
                            key={appt._id}
                            className={`flow-card ${isOverdueWait ? 'flow-card-alert' : ''}`}
                          >
                            <div className="flow-card-top">
                              <span className="flow-token-badge">Token #{appt.tokenNumber}</span>
                              <span
                                className={`flow-timer ${isOverdueWait ? 'flow-timer-alert' : ''}`}
                                title="Time in current stage"
                              >
                                ⏱ {formatDurationMinutes(liveMins)}
                              </span>
                            </div>

                            <div className="flow-patient-name">
                              {appt.patient?.name || 'Unknown Patient'}
                            </div>
                            <div className="flow-doctor-name">
                              {appt.doctor?.name || 'Assigned Doctor'}
                            </div>
                            {appt.department && (
                              <div className="flow-dept-tag">{appt.department}</div>
                            )}

                            {isOverdueWait && (
                              <div className="flow-overdue-pill">Waiting over 30 min</div>
                            )}

                            {allowStageMove && nextStage && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm flow-next-btn"
                                disabled={isMoving}
                                onClick={() => handleMoveStage(appt._id, nextStage)}
                              >
                                {isMoving
                                  ? 'Moving...'
                                  : `Move to ${FLOW_STAGE_LABELS[nextStage]} →`}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom Grid: Priority Follow-ups + Charts */}
      <div className="dashboard-lower-grid">
        {/* Priority Follow-ups Top 5 */}
        <section className="hms-card priority-panel">
          <div className="hms-card-header">
            <div>
              <h2 className="hms-card-title">Priority Follow-ups (Top 5)</h2>
              <p className="hms-card-subtitle">
                Ranked by overdue days, high-risk status, and failed attempts
              </p>
            </div>
            {user?.role !== ROLES.RECEPTIONIST && (
              <Link to="/followups" className="btn btn-secondary btn-sm">
                View All →
              </Link>
            )}
          </div>

          <div className="priority-list">
            {priorityFollowUps.length === 0 ? (
              <EmptyState
                icon="✅"
                title="No urgent follow-ups"
                description="All overdue and upcoming 3-day callbacks are complete."
              />
            ) : (
              priorityFollowUps.map((fu) => (
                <div key={fu._id} className="priority-item">
                  <div className="priority-item-main">
                    <div className="priority-item-top">
                      <StatusBadge status={fu.label || fu.priority} />
                      <span className="priority-score">Score {fu.score}</span>
                      {fu.isHighRisk && <StatusBadge status="high_risk" label="High Risk" />}
                    </div>
                    <div className="priority-patient-name">
                      {fu.patientName || fu.patient?.name || 'Patient'}
                    </div>
                    <div className="priority-meta">
                      <span>
                        {fu.daysOverdue > 0
                          ? `${fu.daysOverdue} day${fu.daysOverdue === 1 ? '' : 's'} overdue`
                          : 'Due today / upcoming'}
                      </span>
                      <span>•</span>
                      <span>{fu.patientPhone || fu.patient?.phone || 'No phone'}</span>
                      <span>•</span>
                      <span>{fu.attemptCount || 0} attempts</span>
                    </div>
                  </div>
                  {allowFollowUpCall && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setSelectedFollowUp(fu)}
                    >
                      📞 Call now
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Charts Column */}
        <div className="dashboard-charts-col">
          {/* Bed Occupancy Chart */}
          <section className="hms-card chart-card">
            <div className="hms-card-header">
              <div>
                <h2 className="hms-card-title">Bed Occupancy by Ward</h2>
                <p className="hms-card-subtitle">
                  Overall occupancy: {bedsSummary.occupancyPercentage ?? 0}% ({bedsSummary.occupied || 0}/
                  {bedsSummary.total || 0})
                </p>
              </div>
              {user?.role !== ROLES.RECEPTIONIST && (
                <Link to="/beds" className="btn btn-secondary btn-sm">
                  Bed Board →
                </Link>
              )}
            </div>
            <div className="chart-body">
              {bedChartData.length === 0 ? (
                <EmptyState title="No bed data" description="No wards configured yet." />
              ) : (
                <ResponsiveContainer width="100%" height={235}>
                  <BarChart data={bedChartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="ward" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                        borderRadius: '8px',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Occupied" stackId="a" fill="#dc2626" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Available" stackId="a" fill="#16a34a" />
                    <Bar dataKey="Cleaning" stackId="a" fill="#f59e0b" />
                    <Bar dataKey="Reserved" stackId="a" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>

          {/* Follow-up Outcome Chart */}
          <section className="hms-card chart-card">
            <div className="hms-card-header">
              <div>
                <h2 className="hms-card-title">Follow-up Outcomes</h2>
                <p className="hms-card-subtitle">
                  Reached: {analytics?.reachedPercentage ?? 0}% • Avg attempts to reach:{' '}
                  {analytics?.averageAttemptsBeforeReached ?? 0}
                </p>
              </div>
            </div>
            <div className="chart-body">
              {followUpChartData.length === 0 ? (
                <EmptyState title="No follow-up analytics yet" />
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={followUpChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={3}
                    >
                      {followUpChartData.map((entry) => (
                        <Cell
                          key={entry.key}
                          fill={OUTCOME_CHART_COLORS[entry.key] || '#64748b'}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                        borderRadius: '8px',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
        </div>
      </div>

      <RecordCallModal
        isOpen={Boolean(selectedFollowUp)}
        onClose={() => setSelectedFollowUp(null)}
        followUp={selectedFollowUp}
        onSuccess={() => loadDashboardData(true)}
      />
    </div>
  );
};

export default Dashboard;
