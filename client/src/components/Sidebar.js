import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { NAV_ITEMS, ROLE_LABELS, hasAnyRole } from '../utils/roles';
import './Sidebar.css';

const NAV_ICONS = {
  dashboard: '📊',
  patients: '🧑‍⚕️',
  appointments: '📅',
  beds: '🛏️',
  followups: '📞',
};

const Sidebar = ({ isOpen, onClose }) => {
  const { user, logout } = useAuth();

  const visibleItems = NAV_ITEMS.filter((item) => hasAnyRole(user, item.roles));

  return (
    <>
      <div
        className={`sidebar-overlay ${isOpen ? 'is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`sidebar ${isOpen ? 'is-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <div className="sidebar-logo">+</div>
          <div>
            <div className="sidebar-title">MedCore HMS</div>
            <div className="sidebar-subtitle">Clinical Operations</div>
          </div>
          <button
            type="button"
            className="sidebar-mobile-close"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            ×
          </button>
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Workspace</div>
          {visibleItems.map((item) => (
            <NavLink
              key={item.key}
              to={item.path}
              onClick={onClose}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`
              }
            >
              <span className="sidebar-link-icon" aria-hidden="true">
                {NAV_ICONS[item.key] || '•'}
              </span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-user-avatar">
              {(user?.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name">{user?.name || 'Staff Member'}</div>
              <div className="sidebar-user-role">
                {ROLE_LABELS[user?.role] || user?.role || 'Staff'}
              </div>
            </div>
          </div>
          <button type="button" className="sidebar-logout-btn" onClick={() => logout()}>
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
