import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../utils/roles';
import './AuthPages.css';

const Unauthorized = () => {
  const { user, logout } = useAuth();

  return (
    <div className="unauth-page">
      <div className="hms-card unauth-card">
        <div className="unauth-code">403</div>
        <h2>Access Restricted</h2>
        <p>
          Your current role (<strong>{ROLE_LABELS[user?.role] || user?.role || 'Unknown'}</strong>)
          does not have permission to view this screen.
        </p>
        <div className="unauth-actions">
          <Link to="/dashboard" className="btn btn-primary">
            Go to Dashboard
          </Link>
          <button type="button" className="btn btn-secondary" onClick={() => logout()}>
            Switch Account
          </button>
        </div>
      </div>
    </div>
  );
};

export default Unauthorized;
