const express = require('express');
const {
  getDashboardSummary,
  getFollowUpAnalytics,
} = require('../controllers/dashboardController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');

const router = express.Router();

router.use(protect, authorize('admin', 'doctor', 'nurse', 'receptionist'));

router.get('/summary', getDashboardSummary);
router.get('/followup-analytics', getFollowUpAnalytics);

module.exports = router;
