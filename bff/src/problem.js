const TYPE_BASE = 'https://todo.example/problems/';

export const PROBLEMS = {
  badRequest: { status: 400, type: 'bad-request', title: 'Bad Request', detail: 'The request is malformed.' },
  notFound: { status: 404, type: 'not-found', title: 'Not Found', detail: 'The requested resource was not found.' },
  methodNotAllowed: { status: 405, type: 'method-not-allowed', title: 'Method Not Allowed', detail: 'The method is not allowed for this resource.' },
  internal: { status: 500, type: 'internal', title: 'Internal Server Error', detail: 'An unexpected error occurred.' },
  serviceUnavailable: { status: 502, type: 'service-unavailable', title: 'Service Unavailable', detail: 'No backend is available to handle the request.' },
};

export function sendProblem(req, res, problem, errors) {
  const body = {
    type: TYPE_BASE + problem.type,
    title: problem.title,
    status: problem.status,
    detail: problem.detail,
    instance: req.originalUrl.split('?')[0],
  };
  if (errors !== undefined) body.errors = errors;
  res.status(problem.status);
  res.setHeader('Content-Type', 'application/problem+json');
  res.end(JSON.stringify(body));
}
