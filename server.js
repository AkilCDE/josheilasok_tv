/* ============================================================
   Josulasok TV — Hardened Zero-Exposure Backend Server
   Pure Node.js (zero external dependencies — Node 20+/24+)

   Security Architecture:
   - Secrets (.env) NEVER leave the server or appear in browser code
   - Supabase DB is locked down to service_role only (anon blocked)
   - HttpOnly + SameSite=Lax session cookies (invisible to JS/XSS)
   - CSRF header + Origin verification on all write endpoints
   - Sliding-window rate limiting on Auth, Upload & API routes
   - Strict static file allowlist (blocks .env, server.js, .sql, etc.)
   - Authenticated server-side proxy for Cloudinary video uploads
   ============================================================ */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const tls = require('tls');

// ==================== 1. LOAD .ENV (OPTIONAL — RENDER USES PROCESS.ENV) ====================
function loadEnvFile() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) {
    return; // On Render / cloud hosts, credentials come directly from Environment Variables
  }
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile();

const CONFIG = {
  PORT: Number(process.env.PORT) || 5179,
  SITE_URL: (process.env.SITE_URL || (process.env.NODE_ENV === 'production' ? 'https://joselasokkk.onrender.com' : '')).replace(/\/$/, ''),
  SUPABASE_URL: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
  SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY || '',
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || '',
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME || '',
  CLOUDINARY_UPLOAD_PRESET: process.env.CLOUDINARY_UPLOAD_PRESET || '',
  MAX_VIDEO_SIZE_MB: Number(process.env.MAX_VIDEO_SIZE_MB) || 100,
  // Optional Custom Branded Email Sender (completely replaces "Supabase Auth" emails)
  BREVO_API_KEY: process.env.BREVO_API_KEY || '',
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  MAIL_FROM_NAME: process.env.MAIL_FROM_NAME || 'Josulasok TV',
  MAIL_FROM_EMAIL: process.env.MAIL_FROM_EMAIL || process.env.SMTP_USER || '',
  SMTP_HOST: process.env.SMTP_HOST || 'smtp.gmail.com',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 465,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || ''
};

for (const reqKey of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_UPLOAD_PRESET']) {
  if (!CONFIG[reqKey]) {
    console.error(`[FATAL] Missing required env variable: ${reqKey}`);
    process.exit(1);
  }
}

// ==================== 2. CONSTANTS & ALLOWLISTS ====================
const STATIC_ALLOWLIST = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', type: 'application/javascript; charset=utf-8' }]
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_CATEGORIES = new Set([
  'General', 'Food', 'Travel', 'Tech', 'Gaming', 'Education', 'Music', 'DIY', 'Creator'
]);
const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/ogg', 'video/x-msvideo'
]);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// ==================== 3. RATE LIMITER ====================
const rateBuckets = new Map();

function checkRateLimit(ip, bucket, maxReq, windowMs) {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  let timestamps = rateBuckets.get(key) || [];
  timestamps = timestamps.filter((t) => now - t < windowMs);
  if (timestamps.length >= maxReq) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

// Periodic cleanup to avoid memory growth
setInterval(() => {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [k, list] of rateBuckets.entries()) {
    const filtered = list.filter((t) => t > cutoff);
    if (filtered.length === 0) rateBuckets.delete(k);
    else rateBuckets.set(k, filtered);
  }
}, 5 * 60 * 1000).unref();

// ==================== 4. HTTP HELPERS & SECURITY HEADERS ====================
function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function isSecureRequest(req) {
  return process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
}

function getPublicOrigin(req) {
  if (CONFIG.SITE_URL) return CONFIG.SITE_URL;
  const proto = isSecureRequest(req) ? 'https' : 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${CONFIG.PORT}`;
  return `${proto}://${host}`;
}

function redirect(res, location, extraCookies = null) {
  setSecurityHeaders(res, true);
  if (extraCookies) res.setHeader('Set-Cookie', extraCookies);
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.end();
}

function setSecurityHeaders(res, isApi = false) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');

  if (isApi) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
  } else {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' https: blob: data:",
        "media-src 'self' https: blob:",
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'"
      ].join('; ')
    );
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  setSecurityHeaders(res, true);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.statusCode = status;
  res.end(JSON.stringify(payload));
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie;
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch (_e) {
      out[k] = v;
    }
  }
  return out;
}

function buildAuthCookies(req, accessToken, refreshToken) {
  const secureFlag = isSecureRequest(req) ? '; Secure' : '';
  return [
    `jtv_at=${encodeURIComponent(accessToken)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600${secureFlag}`,
    `jtv_rt=${encodeURIComponent(refreshToken)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${secureFlag}`
  ];
}

function buildClearAuthCookies(req) {
  const secureFlag = isSecureRequest(req) ? '; Secure' : '';
  return [
    `jtv_at=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`,
    `jtv_rt=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`
  ];
}

function verifyCsrf(req) {
  if (req.headers['x-requested-with'] !== 'JosulasokTV') return false;
  const host = req.headers.host;
  const origin = req.headers.origin;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) return false;
    } catch (_e) {
      return false;
    }
  }
  return true;
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Request payload too large.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_e) {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

// ==================== 5. PRIVATE SUPABASE HELPERS ====================
async function sbRest(endpoint, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: CONFIG.SUPABASE_SECRET_KEY,
    Authorization: `Bearer ${CONFIG.SUPABASE_SECRET_KEY}`,
    'Content-Type': 'application/json'
  };
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_e) {
    data = text;
  }

  if (!res.ok) {
    const msg = (data && (data.message || data.error_description || data.error)) || `Database error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function sbAuth(endpoint, { method = 'POST', body, bearer, useSecret = false } = {}) {
  const headers = {
    apikey: useSecret ? CONFIG.SUPABASE_SECRET_KEY : CONFIG.SUPABASE_PUBLISHABLE_KEY,
    'Content-Type': 'application/json'
  };
  if (useSecret) headers.Authorization = `Bearer ${CONFIG.SUPABASE_SECRET_KEY}`;
  else if (bearer) headers.Authorization = `Bearer ${bearer}`;

  const res = await fetch(`${CONFIG.SUPABASE_URL}/auth/v1/${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_e) {
    data = text;
  }

  if (!res.ok) {
    const msg = (data && (data.msg || data.error_description || data.message || data.error)) || `Auth error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ==================== 5B. BRANDED JOSULASOK TV MAILER (NO SUPABASE AUTH) ====================
function hasCustomMailer() {
  return Boolean(
    (CONFIG.BREVO_API_KEY && CONFIG.MAIL_FROM_EMAIL) ||
    (CONFIG.RESEND_API_KEY && CONFIG.MAIL_FROM_EMAIL) ||
    (CONFIG.SMTP_USER && CONFIG.SMTP_PASS)
  );
}

function renderBrandedConfirmHtml(siteUrl, tokenHash) {
  const tplPath = path.join(__dirname, 'email-confirm-template.html');
  let html = fs.readFileSync(tplPath, 'utf8');
  html = html
    .replace(/https:\/\/joselasokkk\.onrender\.com/g, siteUrl)
    .replace(/\{\{\s*\.SiteURL\s*\}\}/g, siteUrl)
    .replace(/\{\{\s*\.TokenHash\s*\}\}/g, encodeURIComponent(tokenHash));
  return html;
}

function sendViaSmtpTls({ toEmail, subject, html }) {
  return new Promise((resolve, reject) => {
    const sock = tls.connect(
      { host: CONFIG.SMTP_HOST, port: CONFIG.SMTP_PORT, servername: CONFIG.SMTP_HOST },
      () => {}
    );
    sock.setTimeout(15000, () => {
      sock.destroy();
      reject(new Error('SMTP connection timed out.'));
    });

    let buffer = '';
    const waitReply = () =>
      new Promise((res, rej) => {
        const onData = (chunk) => {
          buffer += chunk.toString('utf8');
          const lines = buffer.split('\r\n');
          for (let i = 0; i < lines.length - 1; i++) {
            if (/^\d{3} /.test(lines[i])) {
              const reply = lines.slice(0, i + 1).join('\r\n');
              buffer = lines.slice(i + 1).join('\r\n');
              sock.off('data', onData);
              sock.off('error', onErr);
              res(reply);
              return;
            }
          }
        };
        const onErr = (e) => {
          sock.off('data', onData);
          rej(e);
        };
        sock.on('data', onData);
        sock.once('error', onErr);
      });

    const cmd = async (line, expectedPrefix) => {
      sock.write(line + '\r\n');
      const rep = await waitReply();
      if (expectedPrefix && !rep.startsWith(expectedPrefix)) {
        throw new Error(`SMTP error: ${rep}`);
      }
      return rep;
    };

    (async () => {
      await waitReply();
      await cmd('EHLO josulasoktv.local', '250');
      await cmd('AUTH LOGIN', '334');
      await cmd(Buffer.from(CONFIG.SMTP_USER).toString('base64'), '334');
      await cmd(Buffer.from(CONFIG.SMTP_PASS).toString('base64'), '235');
      await cmd(`MAIL FROM:<${CONFIG.MAIL_FROM_EMAIL}>`, '250');
      await cmd(`RCPT TO:<${toEmail}>`, '250');
      await cmd('DATA', '354');

      const mime = [
        `From: "${CONFIG.MAIL_FROM_NAME}" <${CONFIG.MAIL_FROM_EMAIL}>`,
        `To: <${toEmail}>`,
        `Subject: ${subject}`,
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
        '',
        Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
        '.'
      ].join('\r\n');

      await cmd(mime, '250');
      await cmd('QUIT', '221').catch(() => {});
      sock.end();
      resolve();
    })().catch((err) => {
      sock.destroy();
      reject(err);
    });
  });
}

async function sendJosulasokConfirmEmail({ toEmail, siteUrl, tokenHash }) {
  const subject = 'Confirm your Josulasok TV account';
  const html = renderBrandedConfirmHtml(siteUrl, tokenHash);

  // 1. Brevo HTTP API (recommended for Render Free Tier — works on port 443 + any Gmail)
  if (CONFIG.BREVO_API_KEY && CONFIG.MAIL_FROM_EMAIL) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': CONFIG.BREVO_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: CONFIG.MAIL_FROM_NAME, email: CONFIG.MAIL_FROM_EMAIL },
        to: [{ email: toEmail }],
        subject,
        htmlContent: html
      })
    });
    if (!r.ok) {
      const errText = await r.text();
      throw new Error(`Brevo email failed (${r.status}): ${errText}`);
    }
    return;
  }

  // 2. Resend HTTP API
  if (CONFIG.RESEND_API_KEY && CONFIG.MAIL_FROM_EMAIL) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${CONFIG.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: `${CONFIG.MAIL_FROM_NAME} <${CONFIG.MAIL_FROM_EMAIL}>`,
        to: [toEmail],
        subject,
        html
      })
    });
    if (!r.ok) {
      const errText = await r.text();
      throw new Error(`Resend email failed (${r.status}): ${errText}`);
    }
    return;
  }

  // 3. Direct TLS SMTP (e.g. Gmail App Password)
  if (CONFIG.SMTP_USER && CONFIG.SMTP_PASS) {
    await sendViaSmtpTls({ toEmail, subject, html });
  }
}

async function resolveSessionUser(req, res) {
  const cookies = parseCookies(req);
  const accessToken = cookies.jtv_at;
  const refreshToken = cookies.jtv_rt;

  if (accessToken) {
    try {
      const user = await sbAuth('user', { method: 'GET', bearer: accessToken });
      if (user && user.id) return { user, accessToken };
    } catch (_e) {
      // Token may be expired; try refresh below
    }
  }

  if (refreshToken) {
    try {
      const refreshed = await sbAuth('token?grant_type=refresh_token', {
        method: 'POST',
        body: { refresh_token: refreshToken }
      });
      if (refreshed?.access_token && refreshed?.user?.id) {
        res.setHeader(
          'Set-Cookie',
          buildAuthCookies(req, refreshed.access_token, refreshed.refresh_token || refreshToken)
        );
        return { user: refreshed.user, accessToken: refreshed.access_token };
      }
    } catch (_e) {
      res.setHeader('Set-Cookie', buildClearAuthCookies(req));
    }
  }

  return null;
}

async function getOrCreateProfile(user) {
  const rows = await sbRest(`profiles?id=eq.${encodeURIComponent(user.id)}&select=id,username,display_name,bio,created_at`);
  if (Array.isArray(rows) && rows[0]) return rows[0];

  const displayName = (
    user.user_metadata?.display_name ||
    (user.email ? user.email.split('@')[0] : 'Josulasok Creator')
  ).slice(0, 60);
  const username =
    displayName.toLowerCase().replace(/[^a-z0-9_]/g, '') + '_' + user.id.slice(0, 6);

  const created = await sbRest('profiles', {
    method: 'POST',
    prefer: 'return=representation,resolution=merge-duplicates',
    body: { id: user.id, display_name: displayName, username }
  });
  return Array.isArray(created) ? created[0] : { id: user.id, display_name: displayName, username, bio: '' };
}

// Strip sensitive/internal DB columns before sending to browser
function toPublicVideo(v, currentUserId = null) {
  return {
    id: v.id,
    channel_name: v.channel_name || 'Josulasok TV',
    title: v.title,
    description: v.description || '',
    video_url: v.video_url,
    thumbnail_url: v.thumbnail_url,
    is_short: Boolean(v.is_short),
    duration_seconds: Number(v.duration_seconds) || 0,
    category: v.category || 'General',
    views_count: Number(v.views_count) || 0,
    likes_count: Number(v.likes_count) || 0,
    created_at: v.created_at,
    is_owner: Boolean(currentUserId && v.user_id === currentUserId)
  };
}

function toPublicComment(c, currentUserId = null) {
  return {
    id: c.id,
    video_id: c.video_id,
    author_name: c.author_name,
    content: c.content,
    created_at: c.created_at,
    is_owner: Boolean(currentUserId && c.user_id === currentUserId)
  };
}

function deriveCloudinaryThumbnail(videoUrl) {
  if (videoUrl && videoUrl.includes('res.cloudinary.com') && videoUrl.includes('/video/upload/')) {
    return videoUrl
      .replace('/video/upload/', '/video/upload/so_1,f_jpg,q_auto,w_800/')
      .replace(/\.(mp4|webm|mov|mkv|avi)(\?.*)?$/i, '.jpg');
  }
  return 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=800&q=80';
}

async function uploadToCloudinaryServerSide(fileBlob, fileName, resourceType) {
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    CONFIG.CLOUDINARY_CLOUD_NAME
  )}/${resourceType}/upload`;

  const fd = new FormData();
  fd.append('file', fileBlob, fileName);
  fd.append('upload_preset', CONFIG.CLOUDINARY_UPLOAD_PRESET);
  fd.append('folder', resourceType === 'video' ? 'josulasok_tv/videos' : 'josulasok_tv/thumbnails');

  const res = await fetch(endpoint, { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    throw new Error(data?.error?.message || `Media storage upload failed (${res.status}).`);
  }
  return data;
}

// ==================== 6. API ROUTE HANDLER ====================
async function handleApi(req, res, pathname) {
  const ip = getClientIp(req);
  const method = req.method.toUpperCase();

  // Global API rate limit
  if (!checkRateLimit(ip, 'api', 150, 60 * 1000)) {
    return sendJson(res, 429, { error: 'Too many requests. Please slow down.' });
  }

  // CSRF check on all state-changing requests
  if (method !== 'GET' && method !== 'HEAD') {
    if (!verifyCsrf(req)) {
      return sendJson(res, 403, { error: 'Blocked by CSRF protection.' });
    }
  }

  try {
    // ---------- AUTH ROUTES ----------
    if (pathname === '/api/auth/me' && method === 'GET') {
      const session = await resolveSessionUser(req, res);
      if (!session) {
        return sendJson(res, 200, {
          user: null,
          profile: null,
          likedVideoIds: [],
          subscribedChannels: []
        });
      }

      const [profile, likes, subs] = await Promise.all([
        getOrCreateProfile(session.user),
        sbRest(`video_likes?user_id=eq.${encodeURIComponent(session.user.id)}&select=video_id`),
        sbRest(`subscriptions?subscriber_id=eq.${encodeURIComponent(session.user.id)}&select=channel_name`)
      ]);

      return sendJson(res, 200, {
        user: { email: session.user.email },
        profile: {
          username: profile.username,
          display_name: profile.display_name,
          bio: profile.bio || ''
        },
        likedVideoIds: (likes || []).map((r) => r.video_id),
        subscribedChannels: (subs || []).map((r) => r.channel_name)
      });
    }

    if (pathname === '/api/auth/signup' && method === 'POST') {
      if (!checkRateLimit(ip, 'auth', 15, 5 * 60 * 1000)) {
        return sendJson(res, 429, { error: 'Too many auth attempts. Try again in a few minutes.' });
      }
      const { email, password, display_name } = await readJsonBody(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPass = String(password || '');
      const cleanName = String(display_name || cleanEmail.split('@')[0] || 'Creator').trim().slice(0, 60);

      if (!cleanEmail.includes('@') || cleanPass.length < 6) {
        return sendJson(res, 400, { error: 'Enter a valid email and a password of at least 6 characters.' });
      }

      const publicOrigin = getPublicOrigin(req);

      // If custom Josulasok TV mailer is configured, bypass Supabase's default email completely
      if (hasCustomMailer()) {
        const linkData = await sbAuth('admin/generate_link', {
          method: 'POST',
          useSecret: true,
          body: {
            type: 'signup',
            email: cleanEmail,
            password: cleanPass,
            data: { display_name: cleanName },
            redirect_to: publicOrigin
          }
        });

        const tokenHash = linkData?.hashed_token || linkData?.properties?.hashed_token;
        if (!tokenHash) {
          throw new Error('Could not generate confirmation link. Please try again.');
        }

        await sendJosulasokConfirmEmail({
          toEmail: cleanEmail,
          siteUrl: publicOrigin,
          tokenHash
        });

        return sendJson(res, 200, {
          signedIn: false,
          requiresEmailConfirmation: true,
          message: 'Account created! Check your inbox for your Josulasok TV confirmation email.'
        });
      }

      const data = await sbAuth(`signup?redirect_to=${encodeURIComponent(publicOrigin)}`, {
        method: 'POST',
        body: {
          email: cleanEmail,
          password: cleanPass,
          data: { display_name: cleanName }
        }
      });

      if (data?.access_token && data?.refresh_token) {
        res.setHeader('Set-Cookie', buildAuthCookies(req, data.access_token, data.refresh_token));
        return sendJson(res, 200, { signedIn: true, requiresEmailConfirmation: false });
      }

      return sendJson(res, 200, {
        signedIn: false,
        requiresEmailConfirmation: true,
        message: 'Account created! Please check your email inbox to confirm your address, then sign in.'
      });
    }

    if (pathname === '/api/auth/signin' && method === 'POST') {
      if (!checkRateLimit(ip, 'auth', 15, 5 * 60 * 1000)) {
        return sendJson(res, 429, { error: 'Too many sign-in attempts. Try again in a few minutes.' });
      }
      const { email, password } = await readJsonBody(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPass = String(password || '');

      if (!cleanEmail || !cleanPass) {
        return sendJson(res, 400, { error: 'Email and password are required.' });
      }

      const data = await sbAuth('token?grant_type=password', {
        method: 'POST',
        body: { email: cleanEmail, password: cleanPass }
      });

      if (!data?.access_token || !data?.refresh_token) {
        return sendJson(res, 401, { error: 'Invalid credentials.' });
      }

      res.setHeader('Set-Cookie', buildAuthCookies(req, data.access_token, data.refresh_token));
      return sendJson(res, 200, { signedIn: true });
    }

    if (pathname === '/api/auth/signout' && method === 'POST') {
      const cookies = parseCookies(req);
      if (cookies.jtv_at) {
        sbAuth('logout', { method: 'POST', bearer: cookies.jtv_at }).catch(() => {});
      }
      res.setHeader('Set-Cookie', buildClearAuthCookies(req));
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/auth/callback' && method === 'POST') {
      const { access_token, refresh_token } = await readJsonBody(req);
      const cleanAt = String(access_token || '').trim();
      const cleanRt = String(refresh_token || '').trim();
      if (!cleanAt || !cleanRt) {
        return sendJson(res, 400, { error: 'Invalid confirmation session.' });
      }
      // Verify the access token server-side with Supabase Auth before trusting it
      const user = await sbAuth('user', { method: 'GET', bearer: cleanAt });
      if (!user || !user.id) {
        return sendJson(res, 401, { error: 'Email confirmation token is invalid or expired.' });
      }
      res.setHeader('Set-Cookie', buildAuthCookies(req, cleanAt, cleanRt));
      return sendJson(res, 200, { ok: true });
    }

    // ---------- VIDEOS ROUTES ----------
    if (pathname === '/api/videos' && method === 'GET') {
      const session = await resolveSessionUser(req, res);
      const rows = await sbRest('videos?select=*&order=created_at.desc');
      const videos = (rows || []).map((v) => toPublicVideo(v, session?.user?.id));
      return sendJson(res, 200, { videos });
    }

    const singleVideoMatch = pathname.match(/^\/api\/videos\/([^/]+)$/);
    if (singleVideoMatch) {
      const videoId = singleVideoMatch[1];
      if (!UUID_REGEX.test(videoId)) return sendJson(res, 400, { error: 'Invalid video ID.' });

      if (method === 'GET') {
        const session = await resolveSessionUser(req, res);
        const rows = await sbRest(`videos?id=eq.${videoId}&select=*`);
        if (!rows || !rows[0]) return sendJson(res, 404, { error: 'Video not found.' });
        return sendJson(res, 200, { video: toPublicVideo(rows[0], session?.user?.id) });
      }

      if (method === 'DELETE') {
        const session = await resolveSessionUser(req, res);
        if (!session) return sendJson(res, 401, { error: 'Sign in required.' });

        const rows = await sbRest(`videos?id=eq.${videoId}&select=id,user_id`);
        if (!rows || !rows[0]) return sendJson(res, 404, { error: 'Video not found.' });
        if (rows[0].user_id !== session.user.id) {
          return sendJson(res, 403, { error: 'You can only delete your own videos.' });
        }

        await sbRest(`videos?id=eq.${videoId}&user_id=eq.${encodeURIComponent(session.user.id)}`, {
          method: 'DELETE'
        });
        return sendJson(res, 200, { ok: true });
      }
    }

    const viewMatch = pathname.match(/^\/api\/videos\/([^/]+)\/view$/);
    if (viewMatch && method === 'POST') {
      const videoId = viewMatch[1];
      if (!UUID_REGEX.test(videoId)) return sendJson(res, 400, { error: 'Invalid video ID.' });
      const viewsCount = await sbRest('rpc/increment_video_views', {
        method: 'POST',
        body: { p_video_id: videoId }
      });
      return sendJson(res, 200, { views_count: Number(viewsCount) || 0 });
    }

    const likeMatch = pathname.match(/^\/api\/videos\/([^/]+)\/like$/);
    if (likeMatch && method === 'POST') {
      const videoId = likeMatch[1];
      if (!UUID_REGEX.test(videoId)) return sendJson(res, 400, { error: 'Invalid video ID.' });

      const session = await resolveSessionUser(req, res);
      if (!session) return sendJson(res, 401, { error: 'Sign in to like videos.' });

      const existing = await sbRest(
        `video_likes?video_id=eq.${videoId}&user_id=eq.${encodeURIComponent(session.user.id)}&select=id`
      );

      let liked;
      if (Array.isArray(existing) && existing.length > 0) {
        await sbRest(
          `video_likes?video_id=eq.${videoId}&user_id=eq.${encodeURIComponent(session.user.id)}`,
          { method: 'DELETE' }
        );
        liked = false;
      } else {
        await sbRest('video_likes', {
          method: 'POST',
          body: { video_id: videoId, user_id: session.user.id }
        });
        liked = true;
      }

      const updated = await sbRest(`videos?id=eq.${videoId}&select=likes_count`);
      return sendJson(res, 200, {
        liked,
        likes_count: Number(updated?.[0]?.likes_count) || 0
      });
    }

    // ---------- COMMENTS ROUTES ----------
    const commentsMatch = pathname.match(/^\/api\/videos\/([^/]+)\/comments$/);
    if (commentsMatch) {
      const videoId = commentsMatch[1];
      if (!UUID_REGEX.test(videoId)) return sendJson(res, 400, { error: 'Invalid video ID.' });

      if (method === 'GET') {
        const session = await resolveSessionUser(req, res);
        const rows = await sbRest(`comments?video_id=eq.${videoId}&select=*&order=created_at.desc`);
        return sendJson(res, 200, {
          comments: (rows || []).map((c) => toPublicComment(c, session?.user?.id))
        });
      }

      if (method === 'POST') {
        const session = await resolveSessionUser(req, res);
        if (!session) return sendJson(res, 401, { error: 'Sign in to post comments.' });

        const { content } = await readJsonBody(req);
        const cleanText = String(content || '').trim();
        if (!cleanText || cleanText.length > 500) {
          return sendJson(res, 400, { error: 'Comment must be between 1 and 500 characters.' });
        }

        const profile = await getOrCreateProfile(session.user);
        const created = await sbRest('comments', {
          method: 'POST',
          prefer: 'return=representation',
          body: {
            video_id: videoId,
            user_id: session.user.id,
            author_name: profile.display_name || 'Josulasok User',
            content: cleanText
          }
        });

        return sendJson(res, 201, {
          comment: toPublicComment(created[0], session.user.id)
        });
      }
    }

    const delCommentMatch = pathname.match(/^\/api\/comments\/([^/]+)$/);
    if (delCommentMatch && method === 'DELETE') {
      const commentId = delCommentMatch[1];
      if (!UUID_REGEX.test(commentId)) return sendJson(res, 400, { error: 'Invalid comment ID.' });

      const session = await resolveSessionUser(req, res);
      if (!session) return sendJson(res, 401, { error: 'Sign in required.' });

      const rows = await sbRest(`comments?id=eq.${commentId}&select=id,user_id`);
      if (!rows || !rows[0]) return sendJson(res, 404, { error: 'Comment not found.' });
      if (rows[0].user_id !== session.user.id) {
        return sendJson(res, 403, { error: 'You can only delete your own comments.' });
      }

      await sbRest(`comments?id=eq.${commentId}&user_id=eq.${encodeURIComponent(session.user.id)}`, {
        method: 'DELETE'
      });
      return sendJson(res, 200, { ok: true });
    }

    // ---------- SUBSCRIPTIONS ----------
    if (pathname === '/api/subscriptions' && method === 'POST') {
      const session = await resolveSessionUser(req, res);
      if (!session) return sendJson(res, 401, { error: 'Sign in to subscribe.' });

      const { channel_name } = await readJsonBody(req);
      const cleanChannel = String(channel_name || '').trim().slice(0, 80);
      if (!cleanChannel) return sendJson(res, 400, { error: 'Channel name required.' });

      const existing = await sbRest(
        `subscriptions?subscriber_id=eq.${encodeURIComponent(session.user.id)}&channel_name=eq.${encodeURIComponent(cleanChannel)}&select=id`
      );

      if (Array.isArray(existing) && existing.length > 0) {
        await sbRest(
          `subscriptions?subscriber_id=eq.${encodeURIComponent(session.user.id)}&channel_name=eq.${encodeURIComponent(cleanChannel)}`,
          { method: 'DELETE' }
        );
        return sendJson(res, 200, { subscribed: false });
      }

      await sbRest('subscriptions', {
        method: 'POST',
        body: { subscriber_id: session.user.id, channel_name: cleanChannel }
      });
      return sendJson(res, 200, { subscribed: true });
    }

    // ---------- PROFILE & CHANNEL ----------
    if (pathname === '/api/profile' && method === 'PATCH') {
      const session = await resolveSessionUser(req, res);
      if (!session) return sendJson(res, 401, { error: 'Sign in required.' });

      const { display_name, bio } = await readJsonBody(req);
      const cleanName = String(display_name || '').trim().slice(0, 60);
      const cleanBio = String(bio || '').trim().slice(0, 300);
      if (!cleanName) return sendJson(res, 400, { error: 'Channel name is required.' });

      const updated = await sbRest(`profiles?id=eq.${encodeURIComponent(session.user.id)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { display_name: cleanName, bio: cleanBio }
      });

      await sbRest(`videos?user_id=eq.${encodeURIComponent(session.user.id)}`, {
        method: 'PATCH',
        body: { channel_name: cleanName }
      });

      const p = updated?.[0] || { display_name: cleanName, bio: cleanBio };
      return sendJson(res, 200, {
        profile: { username: p.username, display_name: p.display_name, bio: p.bio || '' }
      });
    }

    // ---------- AUTHENTICATED UPLOAD PROXY (HIDES CLOUDINARY & SUPABASE) ----------
    if (pathname === '/api/upload' && method === 'POST') {
      if (!checkRateLimit(ip, 'upload', 10, 15 * 60 * 1000)) {
        return sendJson(res, 429, { error: 'Upload rate limit reached. Please wait a bit.' });
      }

      const session = await resolveSessionUser(req, res);
      if (!session) return sendJson(res, 401, { error: 'Please sign in to upload videos.' });

      const maxBytes = (CONFIG.MAX_VIDEO_SIZE_MB + 10) * 1024 * 1024;
      const contentLen = Number(req.headers['content-length'] || 0);
      if (contentLen > maxBytes) {
        return sendJson(res, 413, { error: `File too large. Maximum allowed is ${CONFIG.MAX_VIDEO_SIZE_MB}MB.` });
      }

      const webReq = new Request(`http://localhost${pathname}`, {
        method: 'POST',
        headers: req.headers,
        body: req,
        duplex: 'half'
      });

      const formData = await webReq.formData();
      const videoFile = formData.get('video');
      const thumbFile = formData.get('thumbnail');
      const title = String(formData.get('title') || '').trim().slice(0, 120);
      const description = String(formData.get('description') || '').trim().slice(0, 5000);
      const rawCategory = String(formData.get('category') || 'General').trim();
      const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : 'General';
      const isShort = String(formData.get('is_short')) === 'true';
      const clientDuration = Math.max(0, Math.round(Number(formData.get('duration_seconds')) || 0));

      if (!title) return sendJson(res, 400, { error: 'Video title is required.' });
      if (!videoFile || typeof videoFile === 'string') {
        return sendJson(res, 400, { error: 'Video file is required.' });
      }
      if (!ALLOWED_VIDEO_MIMES.has(videoFile.type) && !videoFile.type.startsWith('video/')) {
        return sendJson(res, 400, { error: 'Unsupported video format. Please upload MP4, WebM, or MOV.' });
      }
      if (videoFile.size > CONFIG.MAX_VIDEO_SIZE_MB * 1024 * 1024) {
        return sendJson(res, 413, { error: `Video exceeds ${CONFIG.MAX_VIDEO_SIZE_MB}MB limit.` });
      }

      // 1. Forward video securely from server -> Cloudinary
      const videoUpload = await uploadToCloudinaryServerSide(
        videoFile,
        videoFile.name || 'upload.mp4',
        'video'
      );

      // 2. Forward custom thumbnail OR auto-generate from Cloudinary frame
      let thumbnailUrl = deriveCloudinaryThumbnail(videoUpload.secure_url);
      if (thumbFile && typeof thumbFile !== 'string' && thumbFile.size > 0) {
        if (!ALLOWED_IMAGE_MIMES.has(thumbFile.type)) {
          return sendJson(res, 400, { error: 'Thumbnail must be JPG, PNG, or WebP.' });
        }
        if (thumbFile.size > 8 * 1024 * 1024) {
          return sendJson(res, 413, { error: 'Thumbnail must be under 8MB.' });
        }
        const thumbUpload = await uploadToCloudinaryServerSide(
          thumbFile,
          thumbFile.name || 'thumb.jpg',
          'image'
        );
        thumbnailUrl = thumbUpload.secure_url;
      }

      // 3. Save video record privately in Supabase
      const profile = await getOrCreateProfile(session.user);
      const durationSeconds = Math.round(Number(videoUpload.duration) || clientDuration || 0);

      const created = await sbRest('videos', {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          user_id: session.user.id,
          channel_name: profile.display_name || 'Josulasok Creator',
          title,
          description,
          video_url: videoUpload.secure_url,
          cloudinary_public_id: videoUpload.public_id,
          thumbnail_url: thumbnailUrl,
          is_short: isShort,
          duration_seconds: durationSeconds,
          category
        }
      });

      return sendJson(res, 201, {
        video: toPublicVideo(created[0], session.user.id)
      });
    }

    return sendJson(res, 404, { error: 'API route not found.' });
  } catch (err) {
    console.error(`[API Error] ${method} ${pathname}:`, err.message);
    const status = err.status >= 400 && err.status < 600 ? err.status : 500;
    // Never leak internal database URLs or credentials in error messages
    const safeMsg =
      status === 500 ? 'Internal server error. Please try again.' : err.message;
    return sendJson(res, status, { error: safeMsg });
  }
}

// ==================== 7. STATIC ALLOWLIST SERVER ====================
function serveStatic(res, pathname) {
  const entry = STATIC_ALLOWLIST.get(pathname);
  if (!entry) {
    setSecurityHeaders(res, true);
    res.statusCode = 404;
    res.end('Not found');
    return;
  }

  const fullPath = path.join(__dirname, entry.file);
  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.statusCode = 500;
      res.end('Server error');
      return;
    }
    setSecurityHeaders(res, false);
    res.setHeader('Content-Type', entry.type);
    res.setHeader('Cache-Control', 'no-cache');
    res.statusCode = 200;
    res.end(content);
  });
}

// ==================== 7B. EMAIL CONFIRMATION HANDLER (/auth/confirm) ====================
const ALLOWED_VERIFY_TYPES = new Set(['signup', 'email', 'magiclink', 'recovery', 'invite', 'email_change']);

async function handleEmailConfirm(req, res, urlObj) {
  const tokenHash = (urlObj.searchParams.get('token_hash') || '').trim();
  const rawType = (urlObj.searchParams.get('type') || 'signup').trim().toLowerCase();
  const verifyType = ALLOWED_VERIFY_TYPES.has(rawType) ? rawType : 'signup';

  if (!tokenHash) {
    return redirect(res, '/?confirm_error=invalid');
  }

  try {
    const data = await sbAuth('verify', {
      method: 'POST',
      body: { token_hash: tokenHash, type: verifyType }
    });

    if (data?.access_token && data?.refresh_token) {
      return redirect(res, '/?confirmed=1', buildAuthCookies(req, data.access_token, data.refresh_token));
    }
    return redirect(res, '/?confirmed=1');
  } catch (err) {
    console.error('[Email Confirm Error]:', err.message);
    return redirect(res, '/?confirm_error=expired');
  }
}

// ==================== 8. START SERVER ====================
const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  if (pathname === '/auth/confirm' && req.method.toUpperCase() === 'GET') {
    handleEmailConfirm(req, res, urlObj);
  } else if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname);
  } else {
    serveStatic(res, pathname);
  }
});

server.listen(CONFIG.PORT, '0.0.0.0', () => {
  console.log(`Josulasok TV Secure Server running on http://0.0.0.0:${CONFIG.PORT}`);
  console.log('Database & Cloudinary credentials are isolated server-side.');
});

