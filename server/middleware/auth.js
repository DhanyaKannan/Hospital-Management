const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Verify Bearer JWT token and attach active user document to req.user.
 */
const protect = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Authentication required. Please provide a valid Bearer token.', 401);
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    throw new AppError('Authentication required. Token is missing.', 401);
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError('Server JWT configuration error.', 500);
  }

  const decoded = jwt.verify(token, secret);
  const user = await User.findById(decoded.id).select('-passwordHash');

  if (!user || !user.isActive) {
    throw new AppError('User account not found or inactive.', 401);
  }

  req.user = user;
  next();
});

module.exports = { protect };
