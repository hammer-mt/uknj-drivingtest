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
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | to sell | Both are required in production. Webhook address: `/api/stripe/webhook`. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `charge.refunded`, `refund.updated`, `refund.failed`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`. A restricted key needs: Checkout Sessions write, Payment Intents read, Refunds read. |
| `RESEND_API_KEY`, `EMAIL_FROM` | strongly advised | Sends results, purchase and restore links. Without it a buyer who changes device needs you (see below). |
| `RESULTS_MAILS_PER_DAY` | no | Default 1000. Results are always on screen; this only limits the emailed copies, so that purchase and restore links still get through. Set it below your mail plan's daily limit. |
| `ADMIN_TOKEN` | advised | At least 16 characters. Opens the exports below. |
| `GUIDE_PRICE_CENTS`, `GUIDE_CURRENCY` | no | Default 1499, usd. |
| `BRAND_NAME`, `OPERATOR_NAME`, `SUPPORT_EMAIL` | advised | Shown on the site and in the legal pages. (Netlify reserves `SITE_NAME`.) |
| `LEADS_WEBHOOK_URL` | no | Receives `{ email, confirmed, unsubscribed }`: people who asked for study tips and confirmed, and later if they stop. If email is not set up it receives unconfirmed requests with `confirmed: false`. |
| `PUBLISH_STATES` | no | Comma-separated state slugs to launch in stages, for example `new-jersey,texas`. Set it for the build and at run time. Empty publishes all. |
| `TRUST_PROXY` | Docker behind a proxy | `xff` behind a reverse proxy you control, which must send `X-Forwarded-For` and `X-Forwarded-Host`. Fly is detected. |

`/api/health` lists what is missing.

`SITE_URL`, `BRAND_NAME`, `OPERATOR_NAME`, `SUPPORT_EMAIL`, `GUIDE_PRICE_CENTS`, `GUIDE_CURRENCY` and `PUBLISH_STATES` are printed on static pages. On Netlify, set them for builds and functions and redeploy after a change. With Docker or Fly, pass them as build arguments and not at run time; the server compares and refuses to start if they differ. Give it 1 GB of memory: unpacking the content takes about 400 MB for a moment.

Visitors on another host (`<site>.netlify.app`, `<app>.fly.dev`, a `www` variant) are sent to `SITE_URL`, because cookies set elsewhere would be lost on the way back from Stripe. Point the Stripe webhook at `SITE_URL`.

## Owner tools

    curl -H "Authorization: Bearer $ADMIN_TOKEN" https://SITE/api/admin/leads.csv
    curl -H "Authorization: Bearer $ADMIN_TOKEN" https://SITE/api/admin/purchases.csv
    curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://SITE/api/admin/claim?email=buyer@example.com"   # a link that opens their guides
    curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "https://SITE/api/admin/forget?email=reader@example.com" # deletes what is kept about an address and tells LEADS_WEBHOOK_URL; purchases stay for your accounts

`purchases.csv` marks likely double payments in `duplicateOf`. Refund the marked one in Stripe. The device that made it is then asked to open the first purchase by email. Use the claim link above if email is not set up.

## Content

The repository is public, so `content/` is git-ignored and only `content.vault` (encrypted) is committed.

    CONTENT_KEY=... node scripts/vault.mjs open     # unpack (--force sets unsealed work aside in content.bak-<time>)
    npm run validate                                 # schemas, answer keys, sources
    npm run changes                                  # announced rule changes, soonest first
    node scripts/overlays.mjs check <state> <file>   # every number must be in the state dossier
    CONTENT_KEY=... node scripts/vault.mjs seal      # repack, then commit content.vault

Each dossier has a `decisions` block: what the site may show as waived, published or official. See docs/authoring/decisions.md, and review it whenever the rules it rests on change.

Two people: if `seal` or `open` says the vault has newer work, take theirs (`git checkout --theirs content.vault` in a merge), run `open --force` (your edits are set aside in `content.bak-<time>`), make your edits again, and seal.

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
- `npm run changes` lists every announced rule change by date, and at the top those that have come into force since the state was last checked (re-check, then set `verification.secondPass`). About 29 states have one between December 2026 and March 2027 (among them North Carolina on 2026-12-01, Pennsylvania on 2026-12-21, and California, Virginia, Washington, Tennessee, Indiana, Arkansas and Colorado on or about 2027-01-01).

- Have a lawyer read `/privacy/` and `/terms/`. They describe what the code does; they are not legal advice. UK and EU readers are covered by GDPR.
- Buy a guide with a live card, refund it, and check that access ends.
- Back up the store (Netlify Blobs, or the `/data` volume).
