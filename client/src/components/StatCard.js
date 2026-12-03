import React from 'react';
import './StatCard.css';

const StatCard = ({ title, value, subtitle, accent = 'primary', icon = null, alert = false }) => {
  return (
    <div className={`stat-card stat-accent-${accent} ${alert ? 'stat-card-alert' : ''}`}>
      <div className="stat-card-top">
        <span className="stat-card-title">{title}</span>
        {icon && (
          <span className="stat-card-icon" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      <div className="stat-card-value">{value}</div>
      {subtitle && <div className="stat-card-subtitle">{subtitle}</div>}
    </div>
  );
};

export default StatCard;
