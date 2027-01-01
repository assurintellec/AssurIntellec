import {expireDeskData,confirmMobile,notifyActivation} from './desk-identity.mjs';
import { handleDesk } from './desk-worker.mjs';
import { handleWhatsAppWebhook } from './accounts.mjs';
import { routeSeo } from './seo-router.mjs';
import { handleVisitorCounter } from './visitor-counter.js';
import { handleAnalyticsRequest } from './visitor-analytics.js';
import { handleNewsletterRequest } from './newsletter-proxy.js';
import { handleEmailFooterStatus } from './email-footer-status.js';
export { VisitorCounter } from './visitor-counter.js';
export { DeskPassword } from './cloudflare-worker/desk-password.mjs';

export default {
  async scheduled(controller,env){
    if(env.DESK_DB)await expireDeskData(env.DESK_DB);
  },
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    // Keep the desk on the origin used by cookies, OTP URLs and Turnstile.
    if (/^\/desk(?:\/|$)/.test(pathname) && ['GET','HEAD'].includes(request.method) && new URL(request.url).hostname === 'assurintellec.in') {
      const target=new URL(request.url);target.protocol='https:';target.host='www.assurintellec.in';
      return Response.redirect(target.toString(),302);
    }
    if (pathname === '/api/desk/engage') return handleEngageWebhook(request, env);
    if (pathname === '/api/desk/whatsapp') return handleWhatsAppWebhook(request, env);
    const enabled =
      String(env.MAINTENANCE_MODE || "OFF")
        .trim()
        .toUpperCase() === "ON";

    // Normal operation: serve the existing website files.
    if (!enabled) {
      if (new URL(request.url).pathname === '/api/desk/v1') return handleDesk(request, env);
      if (new URL(request.url).pathname === '/api/visitor-count') {
        return handleVisitorCounter(request, env);
      }
      if (new URL(request.url).pathname === '/api/newsletter') {
        return handleNewsletterRequest(request, env);
      }
      if (new URL(request.url).pathname === '/api/email-footer-status') {
        return handleEmailFooterStatus(request, env);
      }
      if (new URL(request.url).pathname === '/api/visitor-analytics') {
        return handleAnalyticsRequest(request, env);
      }
      if (pathname === '/apps' || pathname === '/apps/') {
        const target = new URL(request.url);
        target.pathname = '/apps/index.html';
        return Response.redirect(target, 302);
      }
      if (pathname.startsWith('/apps/')) {
        const response = await env.ASSETS.fetch(request);
        const headers = new Headers(response.headers);
        headers.set('X-Content-Type-Options', 'nosniff');
        headers.set('X-Frame-Options', 'DENY');
        headers.set('Referrer-Policy', 'no-referrer');
        headers.set('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
        headers.set('Cache-Control', 'no-cache');
        if (response.ok && pathname === '/apps/client.webmanifest') headers.set('Content-Type', 'application/manifest+json');
        return new Response(response.body, {status:response.status,headers});
      }
      if (pathname === '/desk' || pathname === '/desk/') {
        const target=new URL(request.url);target.pathname='/desk/index.html';
        return Response.redirect(target,302);
      }
      if (pathname==='/desk/index.html'||pathname==='/desk/desktop.html'){
        const response=await env.ASSETS.fetch(request);
        const headers=new Headers(response.headers);
        headers.set('Cache-Control','no-store');
        headers.set('X-Frame-Options','DENY');
        headers.set('Referrer-Policy','no-referrer');
        headers.set('Permissions-Policy','geolocation=(self), camera=(), microphone=()');
        headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com https://www.google.com https://www.openstreetmap.org; connect-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
        return new Response(response.body,{status:response.status,headers});
      }
      const seoResponse = await routeSeo(request, env);
      if (seoResponse) return seoResponse;
      return env.ASSETS.fetch(request);
    }

    const url = new URL(request.url);

    if (url.pathname === "/favicon.ico") {
      return new Response(null, { status: 204 });
    }

    // Use the maintenance.html file already in your repository.
    const page = await env.ASSETS.fetch(
      new URL("/maintenance.html", request.url)
    );

    const headers = new Headers(page.headers);
    headers.set("content-type", "text/html; charset=utf-8");
    headers.set(
      "cache-control",
      "no-store, no-cache, must-revalidate, max-age=0"
    );
    headers.set("retry-after", "3600");
    headers.set("x-robots-tag", "noindex, nofollow");

    return new Response(page.body, {
      status: 503,
      headers
    });
  }
};

// Desk 4.1 • Incoming WhatsApp verification via Engage.
// Uses the existing D1 tables, five-minute challenge and account-security event.
// No outbound WhatsApp access, message archive or new browser authentication route.
const engageEncoder = new TextEncoder();
const engageLimit = 256 * 1024;
const engageId = /^[a-zA-Z0-9_-]{8,100}$/;
function engageReply(text, status = 200) {
  return new Response(text, {status, headers:{
    'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff', 'X-Robots-Tag':'noindex'
  }});
}

async function engageDigest(input) {
  const bytes = await crypto.subtle.digest('SHA-256', engageEncoder.encode(input));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,'0')).join('');
}

async function readEngageBody(request) {
  if (!request.body || Number(request.headers.get('content-length') || 0) > engageLimit) return null;
  const reader = request.body.getReader();
  let total = 0;
  const chunks = [];
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > engageLimit) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const raw = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { raw.set(chunk,offset); offset += chunk.byteLength; }
  return raw;
}

// Verify the exact bytes before trusting any event or message metadata.
async function signedEngageRequest(header, secret, raw) {
  const fields = header.split(',').map(part => part.trim());
  if (fields.length !== 2) return false;
  const time = fields.find(x => /^t=[0-9]{10}$/.test(x))?.slice(2);
  const mac = fields.find(x => /^v1=[0-9a-f]{64}$/.test(x))?.slice(3);
  if (!mac || !time || Math.abs(Date.now()/1000 - Number(time)) > 300) return false;
  const prefix = engageEncoder.encode(time + '.');
  const bytes = new Uint8Array(prefix.length + raw.length);
  bytes.set(prefix);
  bytes.set(raw,prefix.length);
  const key = await crypto.subtle.importKey('raw',engageEncoder.encode(secret),
    {name:'HMAC',hash:'SHA-256'},false,['verify']);
  const signature = Uint8Array.from(mac.match(/../g), pair => parseInt(pair,16));
  return crypto.subtle.verify('HMAC',key,signature,bytes);
}

async function handleEngageWebhook(request,env) {
  const url = new URL(request.url);
  if (url.origin !== 'https://www.assurintellec.in') return engageReply('Not found',404);
  if (request.method === 'GET') return engageReply('ASSURINTELLEC_ENGAGE_V1');
  if (request.method !== 'POST') return engageReply('POST required',405);
  const key = env.ENGAGE_WEBHOOK_SECRET;
  if (typeof key !== 'string' || !/^whsec_\S{16,}$/.test(key))
    return engageReply('Signing key unavailable',503);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))
    return engageReply('JSON required',415);
  const sig = request.headers.get('Engage-Signature');
  if (!sig || sig.length > 200) return engageReply('Invalid signature',401);
  try {
    const raw = await readEngageBody(request);
    if (raw === null) return engageReply('Payload too large',413);
    if (!(await signedEngageRequest(sig,key,raw))) return engageReply('Invalid signature',401);
    let event;
    try { event = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)); }
    catch { return engageReply('Invalid JSON',400); }
    if (!event || typeof event.type !== 'string') return engageReply('Invalid envelope',400);
    for (const [name,expected] of [['Engage-Event-Id',event.id],['Engage-Event-Type',event.type]]) {
      if (request.headers.has(name) && request.headers.get(name) !== expected)
        return engageReply('Event header mismatch',400);
    }
    if (event.type === 'webhook.test') return engageReply('ENGAGE_TEST_OK');
    if (event.type !== 'message.received') return engageReply('OK');
    const d = event.data;
    if (!d || d.type !== 'text' || (d.direction != null && d.direction !== 'in') ||
        (d.status != null && d.status !== 'received') ||
        d.content?.type !== 'text' || typeof d.content?.text?.body !== 'string')
      return engageReply('OK');
    const body = d.content.text.body.trim();
    const check = body === 'ASSURINTELLEC CHECK';
    const match = /^VERIFY\s+([0-9a-f]{16})$/i.exec(body);
    if (!match && !check) return engageReply('OK');
    if (typeof event.id !== 'string' || !engageId.test(event.id) ||
        typeof d.phone_number_id !== 'string' || !engageId.test(d.phone_number_id))
      return engageReply('Event or receiving ID missing',422);
    const target = String(env.ENGAGE_PHONE_NUMBER_ID || '').trim();
    // Only an authenticated inbound diagnostic returns the receiving asset ID.
    // The operator confirms it in Engage Deliveries and pins it in Cloudflare.
    // There is no automatic pairing, no sender or message disclosure, and no reply to WhatsApp.
    if (check) {
      if (!target) return engageReply('ENGAGE_PHONE_NUMBER_ID=' + d.phone_number_id);
      if (target !== d.phone_number_id) return engageReply('Receiving ID mismatch');
      return engageReply(engageConfigured(env) ? 'ENGAGE_NUMBER_OK' : 'Check Desk configuration');
    }
    if (!target || !engageConfigured(env)) return engageReply('Check Desk configuration',503);
    if (d.phone_number_id !== target) return engageReply('OK');
    if (typeof d.from !== 'string' || !/^\+?[1-9][0-9]{9,14}$/.test(d.from))
      return engageReply('No usable sender phone');
    const from = d.from.replace(/^\+/,'');
    if (from === '917600666436') return engageReply('OK');
    const created = Date.parse(event.created_at);
    const now = Date.now();
    if (!Number.isFinite(created) || Math.abs(now - created) > 300000) return engageReply('OK');
    await acceptEngageChallenge(env,from,match[1].toUpperCase(),event.id,created);
    return engageReply('OK');
  } catch {
    // The provider retries failures. Never put request bodies or database details in logs.
    return engageReply('Temporary processing failure',503);
  }
}

function engageConfigured(env) {
  return Boolean(env.DESK_DB && /^[a-f0-9]{64}$/i.test(env.DESK_MASTER || '') &&
    String(env.WA_BUSINESS_PHONE || '').replace(/\D/g,'') === '917600666436');
}

async function acceptEngageChallenge(env,from,code,eventId,created) {
  const db = env.DESK_DB;
  const q = (statement,...values) => db.prepare(statement).bind(...values);
  const now = Date.now();
  const [eventKey, senderKey, proof] = await Promise.all([
    engageDigest('ENGAGE-EVENT:' + eventId),
    engageDigest('WA-SENDER:' + from + Math.floor(now/60000)),
    engageDigest('WA:' + code + env.DESK_MASTER)
  ]);
  const rate=await q('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',senderKey,now+120000).first();
  if(!rate||rate.count>30)return;
  const activated=await confirmMobile(env,from,proof,{eventKey,created});
  await notifyActivation(env,activated);
}
