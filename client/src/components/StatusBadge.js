import React from 'react';
import { formatStatusLabel } from '../utils/formatDate';
import './StatusBadge.css';

const VARIANT_MAP = {
  // Appointment statuses
  booked: 'info',
  checked_in: 'warning',
  in_consultation: 'primary',
  completed: 'success',
  cancelled: 'danger',
  no_show: 'neutral',

  // Flow stages
  waiting: 'warning',
  consultation: 'primary',
  lab: 'info',
  pharmacy: 'info',
  billing: 'orange',
  done: 'success',

  // Bed statuses
  available: 'success',
  occupied: 'danger',
  cleaning: 'warning',
  reserved: 'info',

  // Follow-up statuses
  pending: 'warning',
  called: 'info',
  reached: 'success',
  not_reachable: 'danger',

  // Priority labels
  critical: 'danger',
  high: 'orange',
  medium: 'warning',
  low: 'neutral',

  // Outcomes
  no_answer: 'warning',
  wrong_number: 'danger',
  rescheduled: 'info',

  // Generic
  admitted: 'info',
  discharged: 'success',
  high_risk: 'danger',
};

const StatusBadge = ({ status, label, variant, className = '' }) => {
  const key = String(status || '').toLowerCase();
  const resolvedVariant = variant || VARIANT_MAP[key] || 'neutral';
  const text = label || formatStatusLabel(status);

  return <span className={`status-badge badge-${resolvedVariant} ${className}`}>{text}</span>;
};

export default StatusBadge;
