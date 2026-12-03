const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');

/**
 * Audit middleware to record authentication and patient record events.
 * Writes asynchronously after the HTTP response finishes so request latency is unaffected.
 * @param {string} action - Event name (e.g. LOGIN, CREATE_PATIENT, VIEW_PATIENT, UPDATE_PATIENT)
 * @param {string} resource - Target resource category (e.g. auth, patient)
 */
const audit = (action, resource) => {
  return (req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode >= 400 && action !== 'LOGIN') {
        return;
      }

      const finalAction = action === 'LOGIN' && res.statusCode >= 400 ? 'LOGIN_FAILED' : action;
      const userId = req.auditUserId || (req.user ? req.user._id : null);
      const rawPatientId =
        req.auditPatientId || (resource === 'patient' && req.params && req.params.id ? req.params.id : null);
      const patientId =
        rawPatientId && mongoose.Types.ObjectId.isValid(String(rawPatientId)) ? rawPatientId : null;

      const forwarded = req.headers['x-forwarded-for'];
      const ip =
        (forwarded && String(forwarded).split(',')[0].trim()) ||
        req.ip ||
        (req.socket && req.socket.remoteAddress) ||
        '';

      AuditLog.create({
        user: userId || null,
        action: finalAction,
        resource,
        patient: patientId,
        ip,
        timestamp: new Date(),
      }).catch((err) => {
        if (process.env.NODE_ENV !== 'test') {
          console.error('Audit log error:', err.message);
        }
      });
    });

    next();
  };
};

module.exports = { audit };
