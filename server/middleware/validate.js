const { validationResult } = require('express-validator');
const AppError = require('../utils/AppError');

/**
 * Collect express-validator errors and forward a 400 AppError if validation fails.
 */
const validate = (req, _res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  const errors = result.array().map((err) => ({
    field: err.path || err.param,
    message: err.msg,
  }));

  return next(new AppError('Validation failed', 400, errors));
};

module.exports = { validate };
