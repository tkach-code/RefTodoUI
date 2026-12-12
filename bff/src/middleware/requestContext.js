import { randomUUID } from 'node:crypto';

export function requestContext() {
  return (req, res, next) => {
    const incoming = req.get('X-Request-Id');
    req.requestId = incoming && incoming.trim() !== '' ? incoming : randomUUID();
    res.setHeader('X-Request-Id', req.requestId);

    const remote = req.socket.remoteAddress;
    const previous = req.get('X-Forwarded-For');
    req.forwardedFor = previous && remote ? `${previous}, ${remote}` : previous || remote || undefined;
    next();
  };
}
