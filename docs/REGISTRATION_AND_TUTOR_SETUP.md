# Public registration and trial setup

The registration feature uses the existing MHS PostgreSQL database (Supabase project `mhs-staging`) through the server-side `DATABASE_URL`. It does not expose database credentials or a Supabase service key to the browser.

## Required Vercel environment variables

Configure these as encrypted Environment Variables for the production and preview environments, then redeploy:

- `RESEND_API_KEY` — preferred: Resend API key, stored as an encrypted Vercel environment variable.
- `RESEND_FROM` — verified sender, for example `Mengo Hub <noreply@your-verified-domain>`.

Alternatively, use SMTP:
- `SMTP_HOST` — SMTP server hostname.
- `SMTP_PORT` — normally `587`.
- `SMTP_USERNAME` — SMTP login.
- `SMTP_PASSWORD` — SMTP password or provider app password.
- `SMTP_FROM` — verified sender address.
- `SMTP_USE_TLS` — `true` for STARTTLS.
- `PUBLIC_BASE_URL` — `https://mengo-hub-school.vercel.app`.

Do not put SMTP secrets in GitHub files, source code, or chat. Registration intentionally returns a service-unavailable response when neither Resend nor SMTP is configured; it does not create accounts without verifiable email delivery.

## Registration and trial rules

- Public registration creates learner accounts only. Teacher and administrator access remains invitation/admin-controlled.
- Email verification is required. Learners under 18 also require a separate guardian email approval.
- Self-registration is unavailable under age 13.
- New verified accounts receive a 14-day trial in `trial_access`; the application checks this entitlement during login.
- Expired trials require an administrator-approved payment/subscription workflow. No payment processor is configured by this feature.
- Pending verification records expire after 24 hours.

## Database deployment

Migration `009_public_registration.sql` is applied by the existing migration runner at application startup. It adds pending registration, trial entitlement and learner milestone tables. No existing student, teacher or administrator records are rewritten.

## Tutor

The initial Learning Tutor is a protected learner page. It uses the existing optional local GGUF inference service when available, requires a verified topic summary as grounding, and stores learner milestones server-side. The AI tutor returns an explicit unavailable state when no local model is configured; milestone tracking remains usable.


## Recommended email provider

Resend is supported as the preferred server-side email provider. Verify a sending domain in Resend, then add `RESEND_API_KEY` and `RESEND_FROM` to Vercel as encrypted variables for production and preview. Keep the API key private. Redeploy after adding variables. A test registration should deliver the learner verification email; a minor's guardian approval email is sent separately. Do not use a personal mailbox as a public bulk sender.
