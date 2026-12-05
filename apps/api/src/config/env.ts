import { config as loadEnvironment } from 'dotenv';
import { fileURLToPath } from 'node:url';

const environmentPath = fileURLToPath(
  new URL('../../../../.env', import.meta.url),
);

loadEnvironment({ path: environmentPath, quiet: true });

const DEFAULT_PORT = 3000;
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const PORT_PATTERN = /^[1-9]\d{0,4}$/;
const WHITESPACE_PATTERN = /\s/;

interface ServerEnvironmentSource {
  readonly PORT?: string | undefined;
  readonly GROQ_API_KEY?: string | undefined;
  readonly GROQ_MODEL?: string | undefined;
}

export const parseServerEnvironment = (source: ServerEnvironmentSource) => {
  const rawPort = source.PORT;

  if (
    rawPort !== undefined &&
    (rawPort !== rawPort.trim() || !PORT_PATTERN.test(rawPort))
  ) {
    throw new Error('PORT must be a base-10 integer between 1 and 65535');
  }

  const port = rawPort === undefined ? DEFAULT_PORT : Number(rawPort);

  if (port > 65_535) {
    throw new Error('PORT must be a base-10 integer between 1 and 65535');
  }

  const groqApiKey = source.GROQ_API_KEY;

  if (
    groqApiKey !== undefined &&
    (groqApiKey.length === 0 || WHITESPACE_PATTERN.test(groqApiKey))
  ) {
    throw new Error('GROQ_API_KEY must not be empty or contain whitespace');
  }

  const groqModel = source.GROQ_MODEL ?? DEFAULT_GROQ_MODEL;

  if (groqModel.length === 0 || WHITESPACE_PATTERN.test(groqModel)) {
    throw new Error('GROQ_MODEL must not be empty or contain whitespace');
  }

  return Object.freeze({ port, groqApiKey, groqModel });
};

export const env = parseServerEnvironment(process.env);
