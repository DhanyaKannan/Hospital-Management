import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchCurrentUser, loginUser } from '../api/endpoints';
import {
  extractApiError,
  getAuthToken,
  registerUnauthorizedHandler,
  setAuthToken,
} from '../api/axios';

const AuthContext = createContext(null);

const decodeJwtPayload = (token) => {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    return JSON.parse(json);
  } catch (_err) {
    return null;
  }
};

const getTokenRemainingMs = (token) => {
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== 'number') {
    return null;
  }
  return payload.exp * 1000 - Date.now();
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => getAuthToken());
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getAuthToken()));
  const [sessionNotice, setSessionNotice] = useState('');
  const expiryTimerRef = useRef(null);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  }, []);

  const logout = useCallback(
    (notice = '') => {
      clearExpiryTimer();
      setAuthToken(null);
      setToken(null);
      setUser(null);
      setLoading(false);
      if (notice) {
        setSessionNotice(notice);
      }
    },
    [clearExpiryTimer]
  );

  const scheduleAutoLogout = useCallback(
    (jwtToken) => {
      clearExpiryTimer();
      if (!jwtToken) return;

      const remainingMs = getTokenRemainingMs(jwtToken);
      if (remainingMs === null) return;

      if (remainingMs <= 0) {
        logout('Your session has expired. Please sign in again.');
        return;
      }

      // Cap timeout to max 32-bit signed int (~24.8 days) to prevent immediate firing
      const safeDelay = Math.min(remainingMs, 2147483647);
      expiryTimerRef.current = setTimeout(() => {
        logout('Your session has expired. Please sign in again.');
      }, safeDelay);
    },
    [clearExpiryTimer, logout]
  );

  useEffect(() => {
    registerUnauthorizedHandler((msg) => {
      logout(msg);
    });
    return () => registerUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;

    const hydrateSession = async () => {
      const existingToken = getAuthToken();
      if (!existingToken) {
        if (active) {
          setLoading(false);
        }
        return;
      }

      const remaining = getTokenRemainingMs(existingToken);
      if (remaining !== null && remaining <= 0) {
        if (active) {
          logout('Your session has expired. Please sign in again.');
        }
        return;
      }

      setAuthToken(existingToken);
      scheduleAutoLogout(existingToken);

      try {
        const res = await fetchCurrentUser();
        if (active) {
          setUser(res.data?.user || null);
          setToken(existingToken);
        }
      } catch (_err) {
        if (active) {
          logout();
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    hydrateSession();

    return () => {
      active = false;
      clearExpiryTimer();
    };
  }, [clearExpiryTimer, logout, scheduleAutoLogout]);

  const login = useCallback(
    async (email, password) => {
      setSessionNotice('');
      try {
        const res = await loginUser({ email, password });
        const { token: newToken, user: loggedUser } = res.data || {};
        if (!newToken || !loggedUser) {
          throw new Error('Invalid login response from server');
        }
        setAuthToken(newToken);
        setToken(newToken);
        setUser(loggedUser);
        scheduleAutoLogout(newToken);
        return loggedUser;
      } catch (err) {
        const parsed = extractApiError(err, 'Unable to sign in');
        throw parsed;
      }
    },
    [scheduleAutoLogout]
  );

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('');
  }, []);

  const value = {
    user,
    token,
    loading,
    isAuthenticated: Boolean(token && user),
    sessionNotice,
    clearSessionNotice,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
