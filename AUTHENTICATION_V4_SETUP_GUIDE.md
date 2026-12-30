> Archived version 4 instructions. Use [START-HERE.md](START-HERE.md) for this release.

# AssurIntellec Client Portal – Authentication v4 Setup Guide

**Scope:** client registration and sign-in for the existing `/desk/` portal. This is an incremental patch based on the uploaded AssurIntellec website ZIP. It does not replace the public website, enquiry form, Decap CMS, visitor counter, newsletter, SEO or existing deployment structure.

## 1. What this release implements

### Registration
1. Customer enters their name, organisation, email, mobile number (with country code), address and the existing location/consent fields.
2. Customer creates a password (minimum 12 characters).
3. Cloudflare Turnstile checks for automated abuse.
4. The existing mail service sends **one email containing both a single-use verification link and a six-digit email code**. They are two checks delivered to the same mailbox, not two independent authentication factors.
5. The customer opens WhatsApp from the page and sends `VERIFY <16-hex-character-code>` from the same WhatsApp number they entered on the form.
6. The Meta webhook verifies its HMAC signature, sender number, challenge hash, expiry and one-time state.
7. At first password login, the customer enrolls Google Authenticator (TOTP) and saves ten one-time recovery codes.

### Subsequent login
- Email address + password + current six-digit authenticator code.
- A single-use recovery code can replace TOTP when the customer loses the authenticator.
- The session cookie is `Secure`, `HttpOnly`, `SameSite=Strict`, and expires after four hours.
- Password reset is a separate single-use email link; the customer must still complete TOTP at the next login.

### Included security controls
- PBKDF2-HMAC-SHA256 password hashes with 600,000 iterations and a unique random salt per password.
- TOTP secret is encrypted in D1 using AES-GCM and `DESK_MASTER`.
- TOTP replay prevention, bounded verification windows and attempt limits.
- Hashed email, WhatsApp challenge, session, password-reset and recovery tokens in the database.
- WhatsApp sender-number comparison and signed Meta webhook verification.
- Turnstile checks and database-backed per-hour registration/login rate limits.
- Account enumeration is reduced by generic responses on registration and password reset.
- Five-attempt limits on email/TOTP/recovery challenges.

**Authenticator setup in this release:** the page displays the secret key for manual entry in Google Authenticator (`+` → `Enter a setup key` → Time based). A QR code / passkey flow is not included in this release.

## 2. Back up before changing files

1. Download or clone the current production GitHub repository and keep an untouched copy of it.
2. Export/backup the current Cloudflare D1 database using the Cloudflare dashboard or Wrangler. Save it outside the project folder.
3. Keep copies of the current Worker secrets and service bindings in a secure password manager. Never write secret values into Git, ZIP files or this guide.
4. Keep the current website assets/media and current Decap content unchanged.
5. Do not rotate `DESK_MASTER`, `DESK_FILE_KEY`, `EMAIL_WORKER_TOKEN` or existing account secrets during this update.

## 3. Apply the website update

The full updated website source ZIP includes the changes. If merging into a more recent working repository, copy/merge only these files and inspect the diff:

- `accounts.mjs`
- `desk-worker.mjs`
- `maintenance-router.js`
- `desk/index.html`
- `desk/forms.js`
- `desk/forms.css`
- `.assetsignore` (merge the entries; do not discard any site-specific exclusions)

The static portal now references `forms.css?v=4` and `forms.js?v=4` to avoid serving older cached files. The webhook route is `/api/desk/whatsapp` and is routed before the maintenance-mode response so Meta can deliver events while the public site is in maintenance mode.

No public images or media files are required for the authentication code. Keep the existing media files in the repository.

## 4. Check existing Cloudflare bindings

In Cloudflare Dashboard → Workers & Pages → the existing `assurintellec` Worker → Settings → Bindings, preserve the existing configuration:

| Binding / variable | Purpose | Action |
|---|---|---|
| `DESK_DB` | Existing D1 database | Keep the same database |
| `DESK_MASTER` | Existing 64-character hex master key; hashes challenges and encrypts TOTP secrets | Keep unchanged |
| `DESK_SITE_KEY` | Turnstile public site key | Keep current key |
| `DESK_TURNSTILE_SECRET` | Turnstile server secret | Keep current secret |
| `DESK_MAIL` | Existing internal mail Worker service binding | Keep the same service binding |
| `EMAIL_WORKER_TOKEN` | Existing mail Worker authentication secret | Keep unchanged |
| `DESK_FILES` | Existing private R2 bucket binding, if configured | Keep unchanged |
| `DESK_FILE_KEY` | Existing 64-character hex file encryption key | Keep unchanged |

**Email provider note:** this code continues to send through the existing `DESK_MAIL` service binding at `https://mail.internal/send`. It does not directly call Sender.net. If Sender.net is your chosen mail provider, configure your existing mail Worker to send through Sender.net, or deliberately update that mail Worker separately and test it. Do not replace the enquiry/mail service binding as part of this patch.

## 5. Add WhatsApp Cloud API configuration

The customer initiates the WhatsApp message. This implementation does not send an automatic WhatsApp reply.

### 5.1 Add Worker settings

Add these values to the **same production Worker** environment:

| Setting | Type | Value |
|---|---|---|
| `WA_BUSINESS_PHONE` | Secret or variable | AssurIntellec's WhatsApp Cloud API receiving number in digits only, including country code (e.g. `91` + the 10-digit number). Do not include `+`, spaces or dashes. |
| `WA_APP_SECRET` | Secret | App Secret from the Meta Developers app that owns the WhatsApp product. |
| `WA_WEBHOOK_VERIFY_TOKEN` | Secret | A new random secret string, at least 32 characters. Choose your own value and store it securely. |

For Wrangler, secrets can be set with:

```powershell
npx wrangler secret put WA_BUSINESS_PHONE
npx wrangler secret put WA_APP_SECRET
npx wrangler secret put WA_WEBHOOK_VERIFY_TOKEN
```

Paste each value only when Wrangler prompts. Do not put the secret values in `wrangler.toml` or commit them to Git.

### 5.2 Configure Meta webhook

1. Open [Meta for Developers](https://developers.facebook.com/) and select the Meta app linked to the AssurIntellec WhatsApp Business Platform number.
2. Confirm the WhatsApp product and receiving phone number are approved and able to receive customer messages.
3. Open WhatsApp → Configuration → Webhooks (Meta labels may vary).
4. Set Callback URL to:
   `https://www.assurintellec.in/api/desk/whatsapp`
5. Set Verify Token to the exact value stored in `WA_WEBHOOK_VERIFY_TOKEN`.
6. Verify/Save the callback.
7. Subscribe the WhatsApp webhook to the `messages` field.
8. Keep the Meta App Secret in `WA_APP_SECRET`; the code validates `X-Hub-Signature-256` against the raw request body.

The Worker endpoint supports Meta's GET subscription challenge and signed POST message webhook. Do not disable signature verification or accept unsigned webhooks.

### 5.3 What the WhatsApp check proves

The check proves that the sender can send a message from a WhatsApp account whose number matches the number entered during registration. It does **not** independently prove legal identity or current SIM/carrier ownership. For strict SIM ownership proof, use a supported paid carrier/SMS verification service or another regulated identity-verification method.

## 6. Create the new D1 tables

After deploying the code:

1. Open the existing AssurIntellec Consulting Desk administrator software.
2. Unlock the existing master workspace.
3. Open Settings.
4. Save the existing Website & notifications settings (review the owner email, reply-to, privacy notice and registration settings first). The existing settings endpoint runs the version-4 D1 schema statements, including the new credentials, phone challenge, authenticator, recovery and password-reset tables.
5. Use **Check connection** and **Send test to owner** as applicable.
6. Keep public registration paused until the tests below pass.

Do not delete, recreate or rename the existing D1 database. The new tables are created with `CREATE TABLE IF NOT EXISTS`.

## 7. Deploy

From the updated website repository folder, use the normal project deployment workflow:

```powershell
npx wrangler deploy
```

Check Cloudflare build/deploy output. Confirm the deployed Worker is the `assurintellec` Worker and its production bindings still point at the existing D1 database and mail/file services.

The code has a production host check for `www.assurintellec.in` and the `desk` Turnstile action. A preview hostname will not pass that check until its host/site-key configuration is deliberately added and tested.

## 8. Test before opening registration

Use your own controlled test email and WhatsApp number. Do not use real client information during commissioning.

1. With registration paused, confirm the signup button is unavailable.
2. Enable registration for a short controlled test window.
3. Create a test account with a strong unique password and a phone number in international format.
4. Confirm one verification email arrives through the existing mail Worker. It contains one link and one six-digit code; both expire after ten minutes and are single-use together.
5. Open the link and enter the six-digit code.
6. Confirm the page presents a WhatsApp verification code and prefilled `wa.me` message.
7. Send the message from the exact mobile/WhatsApp number entered in the form.
8. Confirm the page reports mobile verification and that a different sender number does not verify the account.
9. Sign in with email/password and enroll Google Authenticator using the manual setup key.
10. Save the ten recovery codes. Finish setup and confirm the customer dashboard opens.
11. Sign out. Sign in again with password + a fresh TOTP code.
12. Test one recovery code, sign out and confirm that same recovery code cannot be used again.
13. Test expired email links, reused email links, wrong TOTP, expired WhatsApp challenge, wrong WhatsApp sender, five-failure limits and password reset.
14. Confirm customer A cannot read customer B's requests or files.
15. Check Cloudflare Worker CPU time/errors, D1 errors, email delivery and Meta webhook logs.
16. Keep public registration paused until all tests and privacy-notice updates are accepted.

The offline connector test `node tests/cloud.mjs` (from the Consulting Desk source package, Node.js 22+ with `node:sqlite`) simulates the D1/mail/Turnstile/WhatsApp webhook flow. It does not contact Meta, Sender.net or your live D1 account.

## 9. Cost and free-plan limitations

- No SMS is sent by this implementation.
- No outbound WhatsApp reply is sent by this implementation; the website displays success itself. This avoids outbound WhatsApp charges for the verification response. Meta account/number eligibility and business requirements still apply.
- Incoming WhatsApp message pricing is governed by Meta's current policy. Confirm the latest conditions in the [WhatsApp Business Platform pricing documentation](https://developers.facebook.com/docs/whatsapp/pricing/) before launch.
- Cloudflare Turnstile Free is advertised with unlimited challenges, subject to widget/hostname rules: [Turnstile plans](https://www.cloudflare.com/application-services/products/turnstile/).
- Cloudflare Workers Free has a request quota and a 10 ms CPU limit per request. This code uses PBKDF2-HMAC-SHA256 with 600,000 iterations. Password hashing is intentionally kept at a strong work factor; test real production Worker CPU time. If requests exceed the Free CPU budget, use a paid Worker plan or a managed authentication service—do not reduce password hashing strength just to fit the free plan.
- D1, email delivery and any R2 storage also have plan-specific quotas. “Free integration” does not mean unlimited hosting, email or business messaging.

## 10. Important release boundaries

- Passkeys/WebAuthn are not implemented in this release. TOTP is included.
- Authenticator setup currently uses a manual setup key, not a QR code.
- The email verification link and six-digit code are sent in the same email to the same mailbox. They are not independent factors.
- WhatsApp sender match is not a SIM ownership or KYC check.
- This patch is not a third-party penetration test or legal/privacy compliance certification.
- Review and update the privacy notice to explain collection and processing of email, mobile/WhatsApp verification, address/location fields, security logs and account recovery.

## 11. Rollback

1. Pause new client registrations in Consulting Desk Settings.
2. Restore the previous website source files from the backup/branch.
3. Deploy the prior Worker version using the normal Cloudflare rollback procedure.
4. Keep the new D1 tables in place; do not drop them during rollback. Existing v3 portal users may need the older Worker/client files to sign in again.
5. If any credentials were exposed, rotate the affected Meta App Secret / webhook token and investigate before reopening.

Keep a written record of the deployed commit, Worker version, D1 backup timestamp and Meta webhook configuration.
