const serverless = require('serverless-http');
const { S3Client } = require('@aws-sdk/client-s3');
const { SecretsManagerClient } = require('@aws-sdk/client-secrets-manager');
const { createApp } = require('./app');
const { createPresigner, createApiKeyReader } = require('./aws');

function buildApp(env = process.env) {
  const missing = ['AWS_REGION', 'FILES_BUCKET', 'API_KEY_SECRET_ID'].filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }

  const urlTtl = Number(env.PRESIGNED_URL_TTL_SECONDS || 300);
  if (!Number.isInteger(urlTtl) || urlTtl < 1 || urlTtl > 3600) {
    throw new Error('PRESIGNED_URL_TTL_SECONDS must be a whole number from 1 to 3600');
  }

  const s3 = new S3Client({ region: env.AWS_REGION, requestChecksumCalculation: 'WHEN_REQUIRED' });
  const secretsManager = new SecretsManagerClient({ region: env.AWS_REGION });

  return createApp({
    getApiKey: createApiKeyReader({ secretsManager, secretId: env.API_KEY_SECRET_ID, cacheMs: 5 * 60 * 1000 }),
    presigner: createPresigner({ s3, bucket: env.FILES_BUCKET, prefix: 'files/', expiresIn: urlTtl }),
  });
}

module.exports = { buildApp, handler: serverless(buildApp()) };
