const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { S3Client } = require('@aws-sdk/client-s3');
const { createPresigner, createApiKeyReader } = require('../src/aws');

const s3 = new S3Client({
  region: 'eu-west-2',
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  requestChecksumCalculation: 'WHEN_REQUIRED',
});
const presigner = createPresigner({ s3, bucket: 'test-bucket', prefix: 'files/', expiresIn: 300 });

describe('presigned urls', () => {
  it('signs a 5 minute GET for an object under files/', async () => {
    const url = new URL(await presigner.downloadUrl('report.pdf'));
    assert.equal(url.host, 'test-bucket.s3.eu-west-2.amazonaws.com');
    assert.equal(url.pathname, '/files/report.pdf');
    assert.equal(url.searchParams.get('X-Amz-Expires'), '300');
    assert.ok(url.searchParams.get('X-Amz-Signature'));
  });

  it('signs a PUT that pins Content-Type and has no fixed checksum', async () => {
    const url = new URL(await presigner.uploadUrl('photo.png', 'image/png'));
    assert.equal(url.pathname, '/files/photo.png');
    assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'content-type;host');
    assert.ok(![...url.searchParams.keys()].some((key) => key.toLowerCase().includes('checksum')));
  });
});

describe('api key from secrets manager', () => {
  const apiKey = crypto.randomBytes(16).toString('hex');

  function fakeSecretsManager(secretString = JSON.stringify({ apiKey })) {
    return {
      calls: 0,
      async send(command) {
        this.calls += 1;
        assert.deepEqual(command.input, { SecretId: 'test/api-key' });
        return { SecretString: typeof secretString === 'function' ? secretString() : secretString };
      },
    };
  }

  it('reads the key once and caches it until the cache expires', async () => {
    let clock = 0;
    const secretsManager = fakeSecretsManager();
    const getApiKey = createApiKeyReader({ secretsManager, secretId: 'test/api-key', cacheMs: 1000, now: () => clock });
    assert.deepEqual(await Promise.all([getApiKey(), getApiKey()]), [apiKey, apiKey]);
    clock = 999;
    await getApiKey();
    assert.equal(secretsManager.calls, 1);
    clock = 1000;
    await getApiKey();
    assert.equal(secretsManager.calls, 2);
  });

  it('rejects a bad secret and retries on the next call', async () => {
    let secret = 'not json';
    const secretsManager = fakeSecretsManager(() => secret);
    const getApiKey = createApiKeyReader({ secretsManager, secretId: 'test/api-key', cacheMs: 1000 });
    await assert.rejects(getApiKey(), /must be JSON/);
    secret = JSON.stringify({ apiKey: 'short' });
    await assert.rejects(getApiKey(), /at least 16 characters/);
    secret = JSON.stringify({ apiKey });
    assert.equal(await getApiKey(), apiKey);
  });
});
