import api from './axios';

// Auth
export const loginUser = (credentials) => api.post('/auth/login', credentials);
export const fetchCurrentUser = () => api.get('/auth/me');

// Staff Users (admin)
export const fetchUsers = (params) => api.get('/users', { params });

// Patients
export const fetchPatients = (params) => api.get('/patients', { params });
export const fetchPatientById = (id) => api.get(`/patients/${id}`);
export const createPatient = (payload) => api.post('/patients', payload);
export const updatePatient = (id, payload) => api.put(`/patients/${id}`, payload);
export const deletePatient = (id) => api.delete(`/patients/${id}`);

// Appointments & Live Flow
export const fetchAppointments = (params) => api.get('/appointments', { params });
export const createAppointment = (payload) => api.post('/appointments', payload);
export const updateAppointmentStatus = (id, status) =>
  api.patch(`/appointments/${id}/status`, { status });
export const updateAppointmentStage = (id, flowStage) =>
  api.patch(`/appointments/${id}/stage`, { flowStage });
export const fetchAppointmentFlow = () => api.get('/appointments/flow');

// Beds & Admissions
export const fetchBeds = () => api.get('/beds');
export const updateBedStatus = (id, status) => api.patch(`/beds/${id}/status`, { status });
export const fetchBedForecast = (days = 3) => api.get('/beds/forecast', { params: { days } });
export const fetchAdmissions = (params) => api.get('/admissions', { params });
export const admitPatient = (payload) => api.post('/admissions', payload);
export const dischargePatient = (id, payload) => api.post(`/admissions/${id}/discharge`, payload);

// Follow-ups
export const fetchPriorityFollowUps = () => api.get('/followups/priority');
export const fetchFollowUps = (params) => api.get('/followups', { params });
export const recordFollowUpAttempt = (id, payload) =>
  api.post(`/followups/${id}/attempts`, payload);
export const completeFollowUp = (id) => api.patch(`/followups/${id}/complete`);

// Dashboard
export const fetchDashboardSummary = () => api.get('/dashboard/summary');
export const fetchFollowUpAnalytics = () => api.get('/dashboard/followup-analytics');
