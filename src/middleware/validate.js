'use strict';
// validate({ body: schema, query: schema, params: schema }) -> parsed values land in req.valid
function validate(schemas) {
  return (req, res, next) => {
    req.valid = {};
    if (schemas.params) req.valid.params = schemas.params.parse(req.params);
    if (schemas.query) req.valid.query = schemas.query.parse(req.query);
    if (schemas.body) req.valid.body = schemas.body.parse(req.body ?? {});
    next();
  };
}
module.exports = { validate };
