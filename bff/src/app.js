import cors from 'cors';
import express from 'express';
import { createGatewayClient } from './gatewayClient.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { requestLogging } from './middleware/logging.js';
import { requestContext } from './middleware/requestContext.js';
import { bffRoutes } from './routes/bff.js';
import { contractRoutes } from './routes/contract.js';

const EXPOSED_HEADERS = [
  'X-Backend', 'X-Request-Id', 'Location', 'Retry-After',
  'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'RateLimit-Policy',
];

export function createApp(config, { fetch: fetchFn, logger = console } = {}) {
  const gateway = createGatewayClient({ ...config, fetch: fetchFn });
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);

  app.use(requestContext());
  app.use(requestLogging(logger));
  app.use(cors({
    origin: config.corsAllowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-Request-Id'],
    exposedHeaders: EXPOSED_HEADERS,
    maxAge: 600,
  }));

  app.use('/api/v1', contractRoutes(gateway));
  app.use('/bff', bffRoutes(gateway));
  app.use(notFound());
  app.use(errorHandler(logger));
  return app;
}
