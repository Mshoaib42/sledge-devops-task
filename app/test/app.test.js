const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { createApp } = require('../src/app');

const API_KEY = crypto.randomBytes(16).toString('hex');

const presigner = {
  expiresIn: 300,
  calls: [],
  async downloadUrl(name) {
    this.calls.push(name);
    return `https://bucket.example/files/${name}?get`;
  },
  async uploadUrl(name, contentType) {
    this.calls.push(name);
    return `https://bucket.example/files/${name}?put=${contentType}`;
  },
};

async function start(getApiKey) {
  const logs = [];
  const server = http.createServer(createApp({ getApiKey, presigner, logger: { error: (line) => logs.push(line) } }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, logs, url: `http://127.0.0.1:${server.address().port}` };
}

function rawGet(base, path, headers) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    http
      .get({ hostname, port, path, headers }, (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
      })
      .on('error', reject);
  });
}

describe('files api', () => {
  let api;
  before(async () => {
    api = await start(async () => API_KEY);
  });
  after(() => api.server.close());

  it('health check needs no key', async () => {
    const res = await fetch(`${api.url}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });

  it('rejects a missing or wrong api key', async () => {
    const missing = await fetch(`${api.url}/files/report.pdf/download-url`);
    assert.equal(missing.status, 401);
    const wrong = await fetch(`${api.url}/files/report.pdf/download-url`, { headers: { 'x-api-key': `${API_KEY}x` } });
    assert.equal(wrong.status, 401);
  });

  it('returns a presigned download url', async () => {
    const res = await fetch(`${api.url}/files/report.pdf/download-url`, { headers: { 'x-api-key': API_KEY } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), { url: 'https://bucket.example/files/report.pdf?get', method: 'GET', expiresIn: 300 });
  });

  it('rejects file names that could leave the files/ prefix', async () => {
    const callsBefore = presigner.calls.length;
    for (const name of ['%2E%2E', '..%2Fother', 'a%2Fb', '.env', 'x'.repeat(201)]) {
      const res = await rawGet(api.url, `/files/${name}/download-url`, { 'x-api-key': API_KEY });
      assert.equal(res.status, 400, name);
      assert.deepEqual(res.body, { error: 'invalid_file_name' });
    }
    assert.equal(presigner.calls.length, callsBefore);
  });

  it('returns a presigned upload url for a valid content type', async () => {
    const res = await fetch(`${api.url}/files/photo.png/upload-url`, {
      method: 'POST',
      headers: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ contentType: 'image/png' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.method, 'PUT');
    assert.deepEqual(body.headers, { 'Content-Type': 'image/png' });
  });

  it('rejects uploads without a valid content type or with broken json', async () => {
    for (const [body, error] of [
      ['{}', 'invalid_content_type'],
      ['{"contentType":"not a type"}', 'invalid_content_type'],
      ['{"contentType":', 'entity.parse.failed'],
    ]) {
      const res = await fetch(`${api.url}/files/photo.png/upload-url`, {
        method: 'POST',
        headers: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
        body,
      });
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error });
    }
  });

  it('returns json 404 for unknown routes', async () => {
    const res = await fetch(`${api.url}/nope`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not_found' });
  });
});

describe('when secrets manager fails', () => {
  let api;
  before(async () => {
    api = await start(async () => {
      throw new Error('AccessDeniedException');
    });
  });
  after(() => api.server.close());

  it('returns a generic 500 and logs the reason', async () => {
    const res = await fetch(`${api.url}/files/report.pdf/download-url`, { headers: { 'x-api-key': API_KEY } });
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'internal_error' });
    assert.match(api.logs[0], /AccessDeniedException/);
  });
});

describe('lambda handler', () => {
  it('serves an API Gateway HTTP API v2 event', async () => {
    Object.assign(process.env, { AWS_REGION: 'eu-west-2', FILES_BUCKET: 'test-bucket', API_KEY_SECRET_ID: 'test/api-key' });
    const { handler } = require('../src/lambda');
    const event = {
      version: '2.0',
      routeKey: '$default',
      rawPath: '/health',
      rawQueryString: '',
      headers: { host: 'abc123.execute-api.eu-west-2.amazonaws.com' },
      requestContext: { http: { method: 'GET', path: '/health', sourceIp: '203.0.113.10' }, stage: '$default' },
      isBase64Encoded: false,
    };
    const res = await handler(event, {});
    assert.equal(res.statusCode, 200);
    assert.deepEqual(JSON.parse(res.body), { status: 'ok' });
  });
});
