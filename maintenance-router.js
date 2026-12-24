import { handleDesk } from './desk-worker.mjs';
import { handleWhatsAppWebhook } from './accounts.mjs';
import { routeSeo } from './seo-router.mjs';
import { handleVisitorCounter } from './visitor-counter.js';
import { handleAnalyticsRequest } from './visitor-analytics.js';
import { handleNewsletterRequest } from './newsletter-proxy.js';
import { handleEmailFooterStatus } from './email-footer-status.js';
export { VisitorCounter } from './visitor-counter.js';

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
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
