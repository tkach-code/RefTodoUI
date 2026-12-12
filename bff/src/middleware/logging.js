export function requestLogging(logger) {
  return (req, res, next) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const backend = res.getHeader('X-Backend') ?? '-';
      const path = req.originalUrl.split('?')[0];
      logger.log(`${new Date().toISOString()} ${req.requestId} ${req.method} ${path} ${res.statusCode} backend=${backend} ${ms.toFixed(1)}ms`);
    });
    next();
  };
}
