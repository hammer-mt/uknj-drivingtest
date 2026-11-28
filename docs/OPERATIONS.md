# Running the site

## How it works

1. `/<state>/` is the general permit practice test for that state and the hub for every specialty page. `/<state>/<segment>/` is a specialty page. Both are static.
2. `/practice/<state>/<segment>/` is the free test. Answers are never in the page; the server marks it.
3. Results need an email. Until one is given, nothing is stored.
4. `/guide/...` (paid) is arranged around every test the buyer has taken. `/test/...` (paid) is unlimited retakes from the full pool.

## Environment variables

| Name | Needed | What it does |
|---|---|---|
| `CONTENT_KEY` | build, and at start for Docker | Opens `content.vault`. 64 hex characters. |
| `SESSION_SECRET` | yes | Signs cookies. At least 32 random characters. Changing it signs everyone out (buyers can restore by email). |
| `SITE_URL` | not on Netlify | Full https address of the site. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | to sell | Both are required in production. Webhook address: `/api/stripe/webhook`. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `refund.updated`, `refund.failed`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | strongly advised | Sends results, purchase and restore links. Without it a buyer who changes device needs you (see below). |
| `ADMIN_TOKEN` | advised | At least 16 characters. Opens the exports below. |
| `GUIDE_PRICE_CENTS`, `GUIDE_CURRENCY` | no | Default 1499, usd. |
| `BRAND_NAME`, `OPERATOR_NAME`, `SUPPORT_EMAIL` | advised | Shown on the site and in the legal pages. (Netlify reserves `SITE_NAME`.) |
| `LEADS_WEBHOOK_URL` | no | Receives email addresses of people who asked for study tips and confirmed. |
| `PUBLISH_STATES` | no | Comma-separated state slugs to launch in stages, for example `new-jersey,texas`. Set it for the build and at run time. Empty publishes all. |
| `TRUST_PROXY` | Docker behind a proxy | `xff` behind a reverse proxy you control. Fly is detected. |

`/api/health` lists what is missing.

## Owner tools

    curl -H "Authorization: Bearer $ADMIN_TOKEN" https://SITE/api/admin/leads.csv
    curl -H "Authorization: Bearer $ADMIN_TOKEN" https://SITE/api/admin/purchases.csv
    curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://SITE/api/admin/claim?email=buyer@example.com"   # a link that opens their guides

`purchases.csv` marks likely double payments in `duplicateOf`. Refund those in Stripe; access follows the remaining purchase.

## Content

The repository is public, so `content/` is git-ignored and only `content.vault` (encrypted) is committed.

    CONTENT_KEY=... node scripts/vault.mjs open     # unpack
    npm run validate                                 # schemas, answer keys, sources
    node scripts/overlays.mjs check <state> <file>   # every number must be in the state dossier
    CONTENT_KEY=... node scripts/vault.mjs seal      # repack, then commit content.vault

A state is published only once `verification.secondPass` is set. `PREVIEW_UNCHECKED=true npm run dev` shows the rest.
Rules change. Re-run the second pass on a state (docs/authoring/state-questions.md) at least twice a year, and set `secondPass` to the new date.

## Checks

    npm test                          # the app, against simulated Stripe and email
    npm run validate                  # content
    npm run build && npm run check    # every page, title and internal link
    node scripts/similarity.mjs new-jersey texas   # how much sibling pages repeat each other

## Before launch

- Launch in stages (`PUBLISH_STATES`). About 11,500 new pages appearing at once can look like scaled content to Google.
- Spot-check the states whose official sites could not be read in full: Illinois, West Virginia, Alabama, Arkansas, Maine, Kentucky, Indiana, Colorado. Each dossier lists its open points in `unverified`.
- Laws with known effective dates ahead: North Carolina (2026-12-01), California, Indiana and Arkansas (2027-01-01). Each is in the dossier's `changes`.

- Have a lawyer read `/privacy/` and `/terms/`. They describe what the code does; they are not legal advice. UK and EU readers are covered by GDPR.
- Buy a guide with a live card, refund it, and check that access ends.
- Back up the store (Netlify Blobs, or the `/data` volume).
