# AssurIntellec website and Owner Desk · version 6

Deploy this complete upgrade to your existing Cloudflare Worker and asset directory together. Back up D1, compare the configuration and review the setup below first. Keep the Windows executable, mobile projects and test APK private. This package includes the v5.2 registration storage fix and the v6 owner and mobile updates. It has not been deployed to your live site.

## New in this version

1. Under your Worker’s Settings → Variables and Secrets, add DESK_OWNER_EMAIL with your private inbox and DESK_OWNER_KEY with a new random 64-character hexadecimal secret. Keep both private. Use a password manager to generate the key. Keep DESK_MASTER, private file keys and provider secrets unchanged. Do not set DESK_LEGACY_DIRECTORY. The former shared staff key is disabled by default.
2. Upload the contents of AssurIntellec-main at the project root, including .assetsignore and all Worker modules. The existing Worker imports office.mjs. It must remain excluded from public assets. Your app signs in only at https://www.assurintellec.in/api/desk/v1. The first valid owner sign-in creates office_access, office_notes and office_audit in the existing D1 service. Review audit and private note retention with your team.
3. Verify the updated homepage and https://www.assurintellec.in/apps/index.html. Scan the QR on Android and iPhone. The code opens the service catalogue with an option to install the home-screen edition. Search for a service and confirm its request opens the existing portal. Account operations use the system browser. The app service worker only caches public catalogue assets.
4. When store listings are approved, set your real public URLs in apps/stores.js. Use the standard Google Play details URL ending in the application ID and an App Store product page under apps.apple.com. Update the cache name in apps/sw.js. Redeploy and test the new links. The QR image can remain unchanged.
5. New service content requires regenerating apps/catalogue.js and the two device bundles using the developer package. Keep the mobile catalogue and the active desk services aligned. Three advisory transaction entries use short intake descriptions supplementing the website content.


## Fix for “Registration storage is unavailable” on a v5 site

The v5 Worker previously tried to clear expired entries before checking that the database upgrade had run. A missing table stopped registration before email delivery. Other database errors could display the same message. Version 6 includes the fix.

1. Confirm the Worker uses the existing production D1 database. The supplied configuration calls it `assurintellec-consulting` and binds it as `DESK_DB`. Keep a backup. Use `scripts/desk-storage-check.sql` in the D1 console for a read-only list of expected objects. The query reports names and status only. For a large site, check for conflicts privately and schedule the indexes in advance using section 2.
2. Use the full v6 deployment described above. The earlier single-file fix is already included in accounts.mjs.
3. Deploy through your existing Cloudflare workflow. Refresh the page and try a controlled signup with an unused email address and mobile number. Complete location, consent and the security check. The first valid signup checks the schema and adds missing auxiliary tables and indexes. This does not require resaving settings, reinstalling the EXE or changing a password.
4. Confirm the page reaches **Check your email**. Verify delivery, complete the code and WhatsApp steps, then confirm that an existing email or phone stops registration. Recheck `scripts/desk-storage-check.sql`. A scheduled cleanup may report missing tables until the first valid request or manual migration.

If a new registration still fails, look up the new reference in the Worker logs. The redacted `desk-email` entry provides `step` and `issue` on storage failures. No raw SQL error text or registration values are added. Earlier v5 references only report the broad failure category.

| Issue | What to check |
| --- | --- |
| `legacy-duplicate` | Run the read-only `scripts/desk-v5-check.sql` privately. Confirm ownership before resolving any conflicts. No client accounts are automatically merged or removed. |
| `missing-accounts`, `missing-credentials`, `missing-papers`, `missing-recovery_codes` | Confirm the D1 binding and compare with the existing backup. The patch will not replace missing account, credential, paper or recovery stores. |
| `unexpected-index`, `unexpected-object`, `column-mismatch` | Compare the actual schema with `scripts/desk-v5.sql` before making changes. An object with a conflicting definition needs review. |
| `invalid-profile-json`, `constraint` | Review the legacy data privately. Preserve account links and documents. |
| `storage-limit`, `permissions`, `unavailable` | Check capacity, access and service status for the bound D1 database. |
| `database`, `sql` | Check the private Worker and D1 diagnostics for that operation. |

The code adds missing schema objects through fixed create-if-absent statements. It never removes or merges accounts, changes the master key or recreates missing credential stores. Existing expiry rules for temporary verification records still apply. If an index conflicts with historic records, registration stops before a verification email goes out. Once the records are reconciled, a fresh signup checks the indexes again.

## 1. Prepare the existing site

1. Keep the old source ZIP. Back up your current D1 database outside the site directory and verify the backup. Keep the existing master key, file key and other secrets in your secure store. Changing the master key can prevent authenticator access.
2. Compare the included `wrangler.toml` with production. Keep your production database ID, routes, mail service binding, optional private R2 binding, password Durable Object and migrations. Merge any additional Cron triggers. Never deploy a database export, desktop archive or secret in this site's asset folder.
3. Pause intake during the upgrade. Confirm your existing database has the base service tables, accounts and settings row. A fresh installation requires the existing administrator settings workflow to initialise these before upgrading.
4. Use the two independent owner settings described above. A successful unlock requires your owner key and an emailed code. The prior administrator integration still uses the existing master credential.
5. Update your client notice before reopening. Explain the reason registration requires one device location, who can view it, how to request correction or deletion, the map providers, retention and the separate option to share a live position. Review the notice, legal basis and accessible alternatives for your customers. Existing users can still sign in without sharing location.

## 2. Check duplicates and apply the schema

Use a terminal in the extracted website folder with authenticated Wrangler, or run the two SQL files in order through the D1 console. Confirm the database name and account before using `--remote`. Rehearse with an isolated copy first.

Run the read-only check on the existing accounts.

```powershell
npx wrangler d1 execute assurintellec-consulting --remote --file scripts/desk-v5-check.sql
```

**If either query returns rows, stop before applying the migration.** The report identifies conflicting client IDs. Verify ownership and resolve conflicts privately, including links to documents and requests, then rerun the check. The scripts never merge or delete client accounts. Check old profiles with missing country codes separately. The migration treats unprefixed 10-digit Indian numbers starting with 6–9 as Indian when the country is India or absent. Correct any ambiguous legacy records first.

When the report is clear, create the new tables and indexes.

```powershell
npx wrangler d1 execute assurintellec-consulting --remote --file scripts/desk-v5.sql
```

This script uses `CREATE ... IF NOT EXISTS`. It enforces unique normalised email addresses and phone numbers for non-empty phones. A conflicting legacy row blocks installation of its unique index. Confirm that both `desk_email_once` and `desk_phone_once` exist before reopening registration. The Worker checks for missing auxiliary tables and indexes during signup. Pre-applying the migration avoids index creation during a user request. Pending verification links from older code require a new signup or upgrade request. Existing password hashes and authenticator secrets stay in their original formats.

## 3. Review the Worker configuration

| Setting | Use |
| --- | --- |
| `DESK_DB`, `DESK_MASTER`, `DESK_PASSWORD` | Existing D1 database, secret and internal password computation binding |
| `DESK_MAIL`, `EMAIL_WORKER_TOKEN` | Existing internal mail service and token |
| `DESK_SITE_KEY`, `DESK_TURNSTILE_SECRET` | Existing Turnstile site key and secret for www.assurintellec.in and action desk |
| `WA_BUSINESS_PHONE` | WhatsApp receiver with country code |
| `WA_APP_SECRET`, `WA_WEBHOOK_VERIFY_TOKEN` | Meta route at /api/desk/whatsapp when using Meta |
| `ENGAGE_WEBHOOK_SECRET`, `ENGAGE_PHONE_NUMBER_ID` | Engage route at /api/desk/engage when using the original pinned receiver. Keep the correct production receiver and ID. |
| `DESK_FILES`, `DESK_FILE_KEY` | Optional existing private R2 storage and file key. The uploaded TOML did not declare the bucket. Preserve any live binding. |
| DESK_OWNER_KEY, DESK_OWNER_EMAIL | Separate owner secret and private mailbox for the Windows desk |
| `DESK_MAPS_EMBED_KEY` | Optional public Maps Embed API key. Restrict to that API and the approved website referrer. |
| `DESK_MAPS_KEY` | Server-only Maps Static API key for Google map images inside the desktop directory. Restrict the key to that API and set quotas and cost alerts. |
| `DESK_PILOT_EMAIL` | Optional existing trial restriction. If set, only the designated address can start a signup. Review before launch. |

Keep at least one signed WhatsApp integration fully configured. Preserve the existing callback URL and verify delivery with a controlled test account. The new server accepts both signed webhook formats. Signing secrets remain server-side.

The website requests device permission after **Use my location**. With a configured Embed API key the preview uses Google Maps. Without it, the website loads an OpenStreetMap pin and offers a link to Google Maps. The map provider receives coordinates. Registration cannot continue without a fresh position. A browser can report an inaccurate or altered position, so this is not proof of physical presence, legal identity or residence.

The embedded desktop map needs `DESK_MAPS_KEY`. Without it, the directory shows coordinates and a direct Google Maps link. The desktop never receives the server key. A static preview and an external map link show the selected point. Enable live refresh on the open client record to follow shared updates. Opening Google Maps separately shows a snapshot.

## 4. Deploy and commission

Deploy the website folder using your existing Cloudflare build process. If deploying from a terminal, use the existing project configuration.

```powershell
npx wrangler deploy
```

Confirm the host, Worker, database bindings, static-asset exclusions and 15-minute cleanup schedule. Check the new HTML, CSS and scripts are served together. Test first with controlled details. The production hostname and Turnstile checks remain in force.

1. Visit https://www.assurintellec.in/desk/index.html and test a returning client with their current password, a fresh authenticator code, recovery, sign-out and sign-out on all devices.
2. Enable a controlled registration window. Try four consecutive characters from the name, mobile, email, organisation, city and postal code. Confirm field-specific feedback, masking, blocked paste and mismatch errors. Passwords use 15–128 characters. Existing valid credentials continue working until changed. New and reset passwords are checked on the server.
3. Deny location and verify registration stops. Allow it, check the map, enter the details and review the notice. Verify that email delivers a link and six-digit code. Complete both within 15 minutes, then send the WhatsApp message from the same number within five minutes. The account is created only after sender verification. A pending signup expires automatically.
4. Sign in, enrol the authenticator and save the ten recovery codes privately. Test the same email with different capitalisation and a new email using the same mobile number. After the security check, the registration form must show the existing-account message without sending another verification email.
5. On Windows, open Owner Desk and confirm the key is initially hidden. Test emailed sign-in, automatic locking and sign-out. View a controlled client record. Check the ID, verification state and map. Client passwords, MFA secrets and recovery codes stay private.
6. From a signed-in client browser select **Security and location** and choose **Share live location**. Confirm the permission prompt. In the Windows directory select the client and enable live refresh. Check the timestamp and accuracy. Stop sharing, switch tabs or sign out and verify that live access ends. The saved registration pin stays labelled separately.
7. Test document access with two different controlled accounts. Confirm uploads and downloads against the existing R2 binding if used. Test mail delivery, map quotas, DNS, timeouts, Worker CPU usage and D1 logs before opening public signup.

## Behaviour and trade-offs

- Passwords stay salted and hashed through the existing 600,000-round PBKDF2 service. The eye shows only text entered in that field. Copying a password into a password field by ordinary paste or drop is blocked as requested. Browser extensions, autofill and custom clients can insert text in other ways. The server cannot establish which physical keys were pressed. These restrictions may interfere with password managers.
- Registration uses one combined error for an existing email or mobile. This reveals that a matching account exists. Rate limits and Turnstile reduce probing. Password reset requests keep a generic response. Email addresses are trimmed and case-normalised. Provider-specific aliases such as plus addresses remain distinct.
- Optional live sharing lasts up to ten minutes in the active client tab. Only the latest point is kept in the live table. The app can refresh about every 20 seconds. A missed stop signal leaves a point readable for up to 60 seconds after its last update. Expired temporary records are cleared on signup and by the scheduled task. The registration pin remains account data and is included in the original office sync event. Review copies in backups and any earlier desktop sync.
- The new Windows desk is for the owner only. It supports client lookup, requests, notes, status updates, correspondence, billing messages, recruitment, form assignment and control of intake. Preserve the existing administration workflow for advanced website settings. Client requests, uploads and optional live sharing use the signed-in website.

## Local checks and rollback

With Node 24, run `node --test tests/desk*.test.mjs`. These tests use local SQLite, fake provider credentials, simulated mail, Turnstile and map responses, and locally signed Meta and Engage events. The storage regression tests cover a simulated v4 upgrade and partial v5 migrations. For the browser test use `python tests/desk-address.spec.py` with Playwright Chromium installed. The mail Worker in cloudflare-worker/src/index.js has a separate fix for the current footer PNGs. Four supplied images exceed the previous per-image limit. The total encoded image cap remains 108,000 characters. If you use that separate SMTP Worker, review and deploy it through its own existing workflow to apply the footer fix. Test one enquiry and verify the nine icons and delivery. Do not replace your main website Worker with the SMTP Worker.

If rollback is needed, pause registration, restore the previous Worker and website files together and keep the backup. Keep account data and unique indexes intact. If the old build conflicts with the new uniqueness rules, leave registrations paused until reviewed. Do not restore an old database over recent client activity without first reconciling new accounts and documents.

## Reference material

[Cloudflare D1 commands](https://developers.cloudflare.com/d1/cli-commands/) · [Transactional batches](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [Cron triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [Maps Embed](https://developers.google.com/maps/documentation/embed/embedding-map) · [Maps Static](https://developers.google.com/maps/documentation/maps-static/start) · [Browser location permission](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition) · [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
