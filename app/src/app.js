const crypto = require('node:crypto');
const express = require('express');

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
const CONTENT_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i;

const sha256 = (value) => crypto.createHash('sha256').update(value).digest();

function createApp({ getApiKey, presigner, logger = console }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/files', async (req, res, next) => {
    const provided = req.get('x-api-key');
    if (!provided) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    const expected = await getApiKey();
    if (!crypto.timingSafeEqual(sha256(provided), sha256(expected))) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    res.set('Cache-Control', 'no-store');
    return next();
  });

  app.get('/files/:name/download-url', async (req, res) => {
    const { name } = req.params;
    if (!FILE_NAME.test(name)) {
      return res.status(400).json({ error: 'invalid_file_name' });
    }
    const url = await presigner.downloadUrl(name);
    return res.json({ url, method: 'GET', expiresIn: presigner.expiresIn });
  });

  app.post('/files/:name/upload-url', async (req, res) => {
    const { name } = req.params;
    if (!FILE_NAME.test(name)) {
      return res.status(400).json({ error: 'invalid_file_name' });
    }
    const contentType = req.body?.contentType;
    if (typeof contentType !== 'string' || !CONTENT_TYPE.test(contentType)) {
      return res.status(400).json({ error: 'invalid_content_type' });
    }
    const url = await presigner.uploadUrl(name, contentType);
    return res.json({ url, method: 'PUT', headers: { 'Content-Type': contentType }, expiresIn: presigner.expiresIn });
  });

  app.use((req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  app.use((err, req, res, next) => {
    if (err.expose && err.status < 500) {
      return res.status(err.status).json({ error: err.type || 'bad_request' });
    }
    logger.error(JSON.stringify({ message: err.message, method: req.method, path: req.path }));
    return res.status(500).json({ error: 'internal_error' });
  });

  return app;
}

module.exports = { createApp };
