const { badRequest } = require('../exceptions/AppError');

/** Parses req.body / req.query with a zod schema. Non-string input cannot reach a query. */
const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    return next(badRequest(`${issue.path.join('.') || source}: ${issue.message}`, 'validation_error'));
  }
  req.valid = { ...req.valid, [source]: result.data };
  next();
};

module.exports = { validate };
