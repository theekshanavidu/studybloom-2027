'use strict';
/**
 * Optional Zero-Dependency Proxy for Google Cloud Vertex AI Tuned Endpoints
 * Deploy to Cloud Run (or run locally) so the StudyBloom Web App & Android App
 * can call your custom fine-tuned Vertex AI Gemini model WITHOUT manually
 * pasting a 1-hour OAuth access token.
 *
 * Required Env Vars:
 *   PROJECT_ID, REGION (default us-central1), ENDPOINT_ID,
 *   SERVICE_ACCOUNT_JSON (raw JSON string of service account key with Vertex AI User role)
 * Optional Env Vars:
 *   PROXY_API_SECRET (shared secret header x-proxy-key), PORT (default 8080)
 */
const http = require('http');
const https = require('https');
const crypto = require('crypto');

const PROJECT_ID = process.env.PROJECT_ID || '';
const REGION = process.env.REGION || 'us-central1';
const ENDPOINT_ID = process.env.ENDPOINT_ID || '';
const PROXY_API_SECRET = process.env.PROXY_API_SECRET || '';
const PORT = Number(process.env.PORT || 8080);

let cachedToken = { token: '', exp: 0 };

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function httpsPost(url, headers, bodyStr) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method: 'POST',
        headers: { ...headers, 'Content-Length': Buffer.byteLength(bodyStr) }
      },
      res => {
        let data = '';
        res.on('data', chunk => (data += chunk));
        res.on('end', () => resolve({ status: res.statusCode || 500, body: data }));
      }
    );
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken.token && cachedToken.exp - 60 > now) return cachedToken.token;

  const saRaw = process.env.SERVICE_ACCOUNT_JSON;
  if (!saRaw) throw new Error('Missing SERVICE_ACCOUNT_JSON environment variable.');
  const sa = JSON.parse(saRaw);

  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now
    })
  );
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  const sig = signer
    .sign(sa.private_key, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const assertion = `${header}.${payload}.${sig}`;
  const body = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(assertion)}`;
  const res = await httpsPost(
    sa.token_uri || 'https://oauth2.googleapis.com/token',
    { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  );
  const parsed = JSON.parse(res.body);
  if (!parsed.access_token) throw new Error('OAuth token error: ' + res.body);
  cachedToken = { token: parsed.access_token, exp: now + Number(parsed.expires_in || 3500) };
  return cachedToken.token;
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-proxy-key');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Use POST' }));
    return;
  }
  if (PROXY_API_SECRET && req.headers['x-proxy-key'] !== PROXY_API_SECRET) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Unauthorized' }));
    return;
  }

  let body = '';
  req.on('data', chunk => {
    body += chunk;
    if (body.length > 2_000_000) req.destroy();
  });
  req.on('end', async () => {
    try {
      const token = await getAccessToken();
      const targetUrl = `https://${REGION}-aiplatform.googleapis.com/v1beta1/projects/${PROJECT_ID}/locations/${REGION}/endpoints/${ENDPOINT_ID}:generateContent`;
      const upstream = await httpsPost(
        targetUrl,
        {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body
      );
      res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
      res.end(upstream.body);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: String(err.message || err) }));
    }
  });
});

server.listen(PORT, () => {
  console.log(`StudyBloom Vertex AI Proxy listening on :${PORT}`);
});
