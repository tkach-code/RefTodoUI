import express from 'express';
import { methodNotAllowed } from '../middleware/errors.js';
import { PROBLEMS, sendProblem } from '../problem.js';
import { relayResponse } from '../relayResponse.js';
import { buildViewPage, parseViewQuery } from '../views.js';

export function bffRoutes(gateway) {
  const router = express.Router();

  router.route('/todos')
    .get(async (req, res) => {
      const parsed = parseViewQuery(req.query);
      if (!parsed.ok) {
        sendProblem(req, res, PROBLEMS.badRequest, parsed.errors);
        return;
      }
      const result = await gateway.readAllItems({ requestId: req.requestId, forwardedFor: req.forwardedFor });
      if (!result.ok) {
        relayResponse(res, result.response);
        return;
      }
      if (result.backends.length > 0) res.setHeader('X-Backend', result.backends.join(', '));
      res.json(buildViewPage(result.items, parsed.value));
    })
    .all(methodNotAllowed('GET'));

  router.route('/health')
    .get((req, res) => res.json({ status: 'ok' }))
    .all(methodNotAllowed('GET'));

  return router;
}
