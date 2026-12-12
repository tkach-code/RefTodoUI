import express from 'express';
import { relayResponse } from '../relayResponse.js';

export function contractRoutes(gateway) {
  const router = express.Router();
  router.use(express.raw({ type: () => true, limit: '1mb' }));
  router.use(async (req, res) => {
    const response = await gateway.send({
      method: req.method,
      pathAndQuery: req.originalUrl,
      body: Buffer.isBuffer(req.body) ? req.body : undefined,
      context: {
        requestId: req.requestId,
        forwardedFor: req.forwardedFor,
        contentType: req.get('Content-Type'),
      },
    });
    relayResponse(res, response);
  });
  return router;
}
