import app from '../../app.js';

const syntheticClientRequest =
  'I need a modern portfolio website to showcase my video editing work.';

const server = app.listen(0, '127.0.0.1');

try {
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();

  if (address === null || typeof address === 'string') {
    throw new Error('Smoke-test server did not bind to a TCP port');
  }

  const response = await fetch(
    `http://127.0.0.1:${address.port}/api/briefs/analyze`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request: syntheticClientRequest }),
    },
  );
  const body: unknown = await response.json();

  if (!response.ok) {
    throw new Error(`Analysis smoke test failed with HTTP ${response.status}`);
  }

  console.log(JSON.stringify(body, null, 2));
} finally {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}
