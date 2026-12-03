import React from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ROLE_LABELS } from '../utils/roles';
import './Navbar.css';

const Navbar = ({ onMenuToggle }) => {
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  return (
    <header className="navbar">
      <div className="navbar-left">
        <button
          type="button"
          className="navbar-menu-btn"
          onClick={onMenuToggle}
          aria-label="Open navigation menu"
        >
          ☰
        </button>
        <div className="navbar-hospital-tag">
          <span className="navbar-status-dot" />
          <span>Hospital Operations Portal</span>
        </div>
      </div>

      <div className="navbar-right">
        <button
          type="button"
          className="theme-toggle-btn"
          onClick={toggleTheme}
          title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
          aria-label={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
        >
          <span>{isDark ? '☀️' : '🌙'}</span>
          <span className="theme-toggle-label">{isDark ? 'Light' : 'Dark'}</span>
        </button>

        <div className="navbar-user-pill">
          <span className="navbar-user-name">{user?.name}</span>
          <span className="navbar-role-tag">{ROLE_LABELS[user?.role] || user?.role}</span>
        </div>

        <button type="button" className="btn btn-secondary btn-sm navbar-logout" onClick={() => logout()}>
          Logout
        </button>
      </div>
    </header>
  );
};

export default Navbar;
