module.exports = function wrapAsyncRoutes(router) {
  const methods = ['get', 'post', 'put', 'patch', 'delete'];
  const wrap = (handler) => {
    if (Array.isArray(handler)) return handler.map(wrap);
    if (typeof handler !== 'function') return handler;
    return function asyncRouteHandler(req, res, next) {
      return Promise.resolve(handler(req, res, next)).catch(next);
    };
  };
  for (const method of methods) {
    const original = router[method].bind(router);
    router[method] = (...args) => original(...args.map(wrap));
  }
  return router;
};
