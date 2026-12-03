import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../components/Toast';
import './AuthPages.css';

const DEMO_ACCOUNTS = [
  { label: 'Admin', email: 'admin@hms.demo' },
  { label: 'Doctor', email: 'doctor@hms.demo' },
  { label: 'Nurse', email: 'nurse@hms.demo' },
  { label: 'Receptionist', email: 'receptionist@hms.demo' },
  { label: 'Pharmacist', email: 'pharmacist@hms.demo' },
  { label: 'Lab Tech', email: 'lab@hms.demo' },
];

const Login = () => {
  const { login, isAuthenticated, sessionNotice, clearSessionNotice } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const from = location.state?.from?.pathname || '/dashboard';

  useEffect(() => {
    if (isAuthenticated) {
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, from]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setFieldErrors({});
    clearSessionNotice();

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      toast.success(`Welcome back, ${user.name}`);
      navigate(from, { replace: true });
    } catch (err) {
      setErrorMsg(err.message || 'Invalid email or password');
      setFieldErrors(err.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoAccount = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('Demo@1234');
    setErrorMsg('');
    setFieldErrors({});
  };

  return (
    <div className="login-page">
      <button
        type="button"
        className="login-theme-btn"
        onClick={toggleTheme}
        aria-label="Toggle color theme"
      >
        {isDark ? '☀️ Light' : '🌙 Dark'}
      </button>

      <div className="login-container">
        <div className="login-brand-panel">
          <div className="login-brand-badge">
            <span className="login-logo">+</span>
            <span>MedCore HMS</span>
          </div>
          <h1>Hospital Operations & Patient Flow Command Center</h1>
          <p>
            Coordinate outpatient queues, bed capacity, inpatient admissions, and post-discharge
            follow-up calls from a single role-aware clinical workspace.
          </p>
          <div className="login-feature-list">
            <div className="login-feature-item">✓ Real-time Patient Flow Kanban Board</div>
            <div className="login-feature-item">✓ Ward Bed Availability & 3-Day Forecast</div>
            <div className="login-feature-item">✓ Risk-Scored Post-Discharge Callback Queue</div>
          </div>
        </div>

        <div className="login-form-panel">
          <div className="login-form-header">
            <h2>Staff Sign In</h2>
            <p>Sign in with your hospital staff credentials</p>
          </div>

          {(sessionNotice || errorMsg) && (
            <div className="login-alert" role="alert">
              {sessionNotice || errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="login-form">
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                className={`form-input ${fieldErrors.email ? 'is-error' : ''}`}
                placeholder="name@hms.demo"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
              />
              {fieldErrors.email && <span className="form-error">{fieldErrors.email}</span>}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="login-password">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                className={`form-input ${fieldErrors.password ? 'is-error' : ''}`}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              {fieldErrors.password && <span className="form-error">{fieldErrors.password}</span>}
            </div>

            <button
              type="submit"
              className="btn btn-primary login-submit-btn"
              disabled={submitting}
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="login-demo-box">
            <div className="login-demo-title">Quick Demo Login (Password: Demo@1234)</div>
            <div className="login-demo-chips">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="demo-chip"
                  onClick={() => fillDemoAccount(acc.email)}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
