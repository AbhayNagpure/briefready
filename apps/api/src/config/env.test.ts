import { describe, expect, it } from 'vitest';

import { parseServerEnvironment } from './env.js';

describe('parseServerEnvironment', () => {
  it('uses safe defaults and keeps the API key optional', () => {
    expect(parseServerEnvironment({})).toEqual({
      port: 3000,
      groqApiKey: undefined,
      groqModel: 'openai/gpt-oss-120b',
    });
  });

  it('accepts supplied configuration without rewriting it', () => {
    expect(
      parseServerEnvironment({
        PORT: '4242',
        GROQ_API_KEY: 'gsk_synthetic_test_key',
        GROQ_MODEL: 'custom/model-name',
      }),
    ).toEqual({
      port: 4242,
      groqApiKey: 'gsk_synthetic_test_key',
      groqModel: 'custom/model-name',
    });
  });

  it.each(['1', '65535'])('accepts the port boundary %s', (PORT) => {
    expect(parseServerEnvironment({ PORT }).port).toBe(Number(PORT));
  });

  it.each([
    '',
    '0',
    '65536',
    '-1',
    '+3000',
    '03000',
    '3000.0',
    '3e3',
    '0xBB8',
    ' 3000',
    '3000 ',
    '3000\n',
    '3000\t',
    '30 00',
  ])('rejects an invalid port value: %j', (PORT) => {
    expect(() => parseServerEnvironment({ PORT })).toThrow(
      'PORT must be a base-10 integer between 1 and 65535',
    );
  });

  it.each(['', ' ', ' key', 'key ', 'ke y', 'key\tvalue'])(
    'rejects an API key containing whitespace: %j',
    (GROQ_API_KEY) => {
      expect(() => parseServerEnvironment({ GROQ_API_KEY })).toThrow(
        'GROQ_API_KEY must not be empty or contain whitespace',
      );
    },
  );

  it.each(['', ' ', ' model', 'model ', 'model name', 'model\nname'])(
    'rejects a model containing whitespace: %j',
    (GROQ_MODEL) => {
      expect(() => parseServerEnvironment({ GROQ_MODEL })).toThrow(
        'GROQ_MODEL must not be empty or contain whitespace',
      );
    },
  );
});
