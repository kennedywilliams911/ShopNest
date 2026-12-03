# Prisma seed and store-owner accounts

To create or reset the platform super administrator account, set `ADMIN_EMAIL` and
`ADMIN_PASSWORD` in the backend `.env` file. The password must be at least 12
characters long. `ADMIN_NAME` is optional and defaults to `ShopNest Admin`.

From the backend directory, run:

```powershell
npm run db:seed
```

The seed creates the account if the email is new, or updates that account's
name, password, and role to `SUPER_ADMIN`. Running it again with the same environment
variables resets the password to the configured value. If the admin variables
are omitted, the existing super administrator account is left unchanged.

Platform access is limited to super administrators; there is no sub-admin role.
The role-removal migration converts existing `ADMIN` accounts to customers while
preserving their accounts and associated data. Store-owner accounts remain separate.
After deploying the migration, run the seed with `ADMIN_EMAIL` and `ADMIN_PASSWORD`
configured to ensure the designated super administrator account has the correct role.

## Password recovery

Set these backend environment variables to enable password reset emails:

```text
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-smtp-user
SMTP_PASSWORD=your-smtp-password
SMTP_FROM=ShopNest <no-reply@example.com>
```

`SMTP_USER` and `SMTP_PASSWORD` are optional when the SMTP server does not
require authentication, but they must be set together when authentication is
used. Use `SMTP_SECURE=true` for implicit TLS (typically port 465); use
`SMTP_SECURE=false` for STARTTLS (typically port 587). Keep credentials in the
backend environment, not in source control.

Apply all pending migrations before deploying the backend:

```powershell
npx prisma migrate deploy
npx prisma generate
```

## Store analytics

The admin dashboard's analytics requires the pending `analytics_foundation`
migration. Apply it before deploying code that reads analytics, cost, return,
or reminder data. Visitors are tracked only after accepting the first-party analytics consent
prompt. Analytics uses random visitor/session IDs and order references for
revenue attribution; names and email addresses are not included. Signed-in
customers separately opt in to abandoned cart reminder emails, which are sent
after 24 hours when SMTP is configured.

Set product unit costs in the admin product form for new orders. Delivered-order
profit remains marked incomplete until item costs, shipping expenses, and
discount amounts are recorded for every delivered order in the selected
period. Historical discounts stay unknown rather than being assumed to be zero.
Revenue and order analytics use delivered orders for sales, while valid order
counts also include orders that are still in progress. Returns are entered
manually from the admin analytics section and checked against purchased
quantities.

Reset links expire after one hour and can only be used once. The reset request
endpoint responds identically for known and unknown email addresses.

Store-owner accounts remain separate from platform administration. The platform
dashboard lists existing store owners but does not create owner accounts. Each
store owner manages its branding, categories, products, inventory, and order
fulfillment from `/seller`. The public storefront is available at
`/store/<store-name>`.
