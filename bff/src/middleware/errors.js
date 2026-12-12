import { GatewayUnavailableError } from '../gatewayClient.js';
import { PROBLEMS, sendProblem } from '../problem.js';

export function notFound() {
  return (req, res) => sendProblem(req, res, PROBLEMS.notFound);
}

export function methodNotAllowed(allow) {
  return (req, res) => {
    res.setHeader('Allow', allow);
    sendProblem(req, res, PROBLEMS.methodNotAllowed);
  };
}

export function errorHandler(logger) {

  // eslint-disable-next-line no-unused-vars
  return (error, req, res, next) => {
    if (res.headersSent) {
      logger.error(`${req.requestId} error after response started:`, error);
      res.destroy();
      return;
    }
    if (error instanceof GatewayUnavailableError) {
      logger.error(`${req.requestId} ${error.message}`);
      sendProblem(req, res, PROBLEMS.serviceUnavailable);
      return;
    }
    if (typeof error?.status === 'number' && error.status >= 400 && error.status < 500) {

      sendProblem(req, res, PROBLEMS.badRequest);
      return;
    }
    logger.error(`${req.requestId} unexpected error:`, error);
    sendProblem(req, res, PROBLEMS.internal);
  };
}
