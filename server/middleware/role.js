const AppError = require('../utils/AppError');

/**
 * Restrict route access to users whose role is in the allowed list.
 * @param {...string} roles
 */
const authorize = (...roles) => {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401));
    }

    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied. Role '${req.user.role}' is not authorized to perform this action.`,
          403
        )
      );
    }

    return next();
  };
};

module.exports = { authorize };
