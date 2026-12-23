const { GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
const { GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

function createPresigner({ s3, bucket, prefix, expiresIn }) {
  return {
    expiresIn,
    downloadUrl(name) {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: prefix + name,
        ResponseContentDisposition: `attachment; filename="${name}"`,
      });
      return getSignedUrl(s3, command, { expiresIn });
    },
    uploadUrl(name, contentType) {
      const command = new PutObjectCommand({ Bucket: bucket, Key: prefix + name, ContentType: contentType });
      return getSignedUrl(s3, command, { expiresIn, signableHeaders: new Set(['content-type']) });
    },
  };
}

function parseApiKey(secretString) {
  let apiKey;
  try {
    apiKey = JSON.parse(secretString).apiKey;
  } catch {
    throw new Error('API key secret must be JSON like {"apiKey": "..."}');
  }
  if (typeof apiKey !== 'string' || apiKey.length < 16) {
    throw new Error('apiKey in the secret must be at least 16 characters');
  }
  return apiKey;
}

function createApiKeyReader({ secretsManager, secretId, cacheMs, now = Date.now }) {
  let value;
  let expiresAt = 0;
  let inFlight;

  return async function getApiKey() {
    if (value && now() < expiresAt) {
      return value;
    }
    inFlight ??= secretsManager
      .send(new GetSecretValueCommand({ SecretId: secretId }))
      .then((res) => {
        value = parseApiKey(res.SecretString);
        expiresAt = now() + cacheMs;
        return value;
      })
      .finally(() => {
        inFlight = undefined;
      });
    return inFlight;
  };
}

module.exports = { createPresigner, createApiKeyReader };
