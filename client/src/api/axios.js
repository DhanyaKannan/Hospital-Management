import axios from 'axios';

const rawBase = (process.env.REACT_APP_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const baseURL = rawBase.endsWith('/api') ? rawBase : `${rawBase}/api`;

const TOKEN_STORAGE_KEY = 'hms_auth_token';

let inMemoryToken = null;
let onUnauthorizedCallback = null;

export const setAuthToken = (token) => {
  inMemoryToken = token || null;
  if (token) {
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } catch (_err) {
      // Ignore storage quota errors
    }
  } else {
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch (_err) {
      // Ignore storage errors
    }
  }
};

export const getAuthToken = () => {
  if (inMemoryToken) {
    return inMemoryToken;
  }
  try {
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (stored) {
      inMemoryToken = stored;
      return stored;
    }
  } catch (_err) {
    // Ignore storage errors
  }
  return null;
};

export const registerUnauthorizedHandler = (handler) => {
  onUnauthorizedCallback = typeof handler === 'function' ? handler : null;
};

const api = axios.create({
  baseURL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = getAuthToken();
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const requestUrl = error?.config?.url || '';
    const isLoginRequest = requestUrl.includes('/auth/login');

    if (status === 401 && !isLoginRequest) {
      setAuthToken(null);
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback('Your session has expired. Please sign in again.');
      }
    }
    return Promise.reject(error);
  }
);

export const extractApiError = (error, fallback = 'Something went wrong. Please try again.') => {
  const data = error?.response?.data;
  const fieldErrors = {};

  if (Array.isArray(data?.errors)) {
    data.errors.forEach((item) => {
      if (item?.field && item?.message && !fieldErrors[item.field]) {
        fieldErrors[item.field] = item.message;
      }
    });
  }

  const message =
    data?.message ||
    (error?.message === 'Network Error'
      ? 'Cannot reach the HMS server. Verify the backend is running.'
      : error?.message) ||
    fallback;

  return { message, fieldErrors, status: error?.response?.status };
};

export default api;
