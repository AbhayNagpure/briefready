import { config as loadEnvironment } from 'dotenv';
import { fileURLToPath } from 'node:url';

const environmentPath = fileURLToPath(
  new URL('../../../../.env', import.meta.url),
);

loadEnvironment({ path: environmentPath, quiet: true });

const DEFAULT_PORT = 3000;
const rawPort = process.env.PORT;
const port = rawPort === undefined ? DEFAULT_PORT : Number(rawPort);

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

export const env = Object.freeze({ port });
