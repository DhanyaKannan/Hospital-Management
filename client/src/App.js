import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/Toast';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import PatientProfile from './pages/PatientProfile';
import Appointments from './pages/Appointments';
import BedBoard from './pages/BedBoard';
import FollowUps from './pages/FollowUps';
import Unauthorized from './pages/Unauthorized';
import { ROUTE_ACCESS } from './utils/roles';

function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/unauthorized" element={<Unauthorized />} />

              <Route
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={ROUTE_ACCESS.dashboard}>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/patients"
                  element={
                    <ProtectedRoute allowedRoles={ROUTE_ACCESS.patients}>
                      <Patients />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/patients/:id"
                  element={
                    <ProtectedRoute allowedRoles={ROUTE_ACCESS.patients}>
                      <PatientProfile />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/appointments"
                  element={
                    <ProtectedRoute allowedRoles={ROUTE_ACCESS.appointments}>
                      <Appointments />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/beds"
                  element={
                    <ProtectedRoute allowedRoles={ROUTE_ACCESS.beds}>
                      <BedBoard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/followups"
                  element={
                    <ProtectedRoute allowedRoles={ROUTE_ACCESS.followups}>
                      <FollowUps />
                    </ProtectedRoute>
                  }
                />
              </Route>

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
