import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config.js';

let config;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

const server = createApp(config).listen(config.port, () => {
  const origins = config.corsAllowedOrigins.length > 0 ? config.corsAllowedOrigins.join(', ') : '(none)';
  console.log(`BFF listening on http://localhost:${server.address().port}`);
  console.log(`  gateway: ${config.gatewayUrl} (timeout ${config.gatewayTimeoutMs} ms)`);
  console.log(`  CORS origins: ${origins}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`${signal} received, closing`);
    server.close(() => process.exit(0));
  });
}
