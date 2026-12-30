# Carolinas Blending Conference website

The home page covers the 2027 conference in Myrtle Beach and the Monday gospel trips. Update `app/page.tsx` as meeting times, registration, hotel booking and trip details become available; metadata is in `app/layout.tsx`. The 2027 venue photos in `public/2027/` came from Harold’s site visit.

The 2026 site is preserved at `/archive/2026`, including its announcements, messages and related pages. Its historical content and links are not current conference information. The original subpage URLs remain available with an archive notice. The archived announcement sources live in `content/announcements`, and `npm run build` compiles them into `content/announcements-compiled.json`. Audio and other shared archived assets are in `public/`.

## Development

```bash
npm install
npm run dev
```

Open http://localhost:3000. Run `npm run build` to compile announcements and generate the static site in `out/`. The project has existing AWS deployment scripts; deployment is a separate step.

## Staging

`npm run deploy:staging` builds a separate static export in `.next-staging/` and syncs it to the staging-only S3 bucket `cbc-staging-587629093059`. The command requires AWS CLI credentials with write and delete access to that bucket and removes staging objects absent from the build. It uses the staging bucket and its dedicated CloudFront distribution.

Staging registration is available at https://dytw413fchjuk.cloudfront.net/register/ through staging CloudFront distribution E1L7DEBJSI6IH0. Staging builds resolve the API from the isolated cbc-registration-staging stack in us-east-1. Its Cognito pool and DynamoDB records are separate from production. Use synthetic registrations. The underlying S3 website endpoint is HTTP-only; use the HTTPS CloudFront URL for registration.

## Protected conference updates

The homepage and dismissible floating bar link to `/register`. Requesting a registration email requires a reCAPTCHA Enterprise checkbox assessment for the action `conference_registration`, the configured key, and the exact allowed origin hostname. Redeeming a link enrolls the verified address in conference updates. Enrollment preserves existing subscriptions. Run `AWS_REGION=us-east-1 DATA_TABLE=<ConferenceTable> node infra/signup/function/backfill.mjs` to enroll previously verified accounts.

Signed-in families can open the WhatsApp invitation from any registration step. The authenticated `GET /registration/whatsapp` endpoint reads the invitation separately from family data. The old public subscriptions route is retired. The API still exposes its historical stack output for frontend endpoint discovery.

Google project `cbc-conference-updates` allows the production and HTTPS staging hosts on its checkbox key. Localhost uses a separate key. The API reads the encrypted parameters `/cbc/conference-2027/recaptcha-api-key` and `/cbc/conference-2027/whatsapp-invite` in us-east-1.

### Development and deployment

Requires AWS credentials, Google Cloud CLI authentication for Google configuration, SAM CLI, and Node.js 24 or newer. The backend is an independent `cbc-conference-signup` SAM stack in `us-east-1`.

```bash
aws sts get-caller-identity
npm ci --prefix infra/signup/function
npm run test:signup
sam validate --lint --template-file infra/signup/template.yaml --region us-east-1
npm run signup:deploy
aws cloudformation describe-stacks --stack-name cbc-conference-signup --region us-east-1 --query 'Stacks[0].Outputs'
gcloud recaptcha keys list --project=cbc-conference-updates
```

Set these public build-time values in ignored `.env.local`:

```text
NEXT_PUBLIC_SUBSCRIPTIONS_ENDPOINT=<SubscriptionsEndpoint stack output>
NEXT_PUBLIC_RECAPTCHA_SITE_KEY=<production checkbox key ID>
NEXT_PUBLIC_RECAPTCHA_LOCAL_SITE_KEY=<localhost checkbox key ID>
```

Restart development after changing environment values. A missing endpoint or required site key shows an unavailable message. Only the public keys and API URL belong in frontend configuration; the Google API credential and invite remain in Parameter Store. The SAM template configures server-side hostname-to-site-key mappings, which must match these keys.

Local development uses the isolated registration API. Set NEXT_PUBLIC_SUBSCRIPTIONS_ENDPOINT in .env.development.local to the staging SubscriptionsEndpoint output. When deploying cbc-registration-staging, keep both https://dytw413fchjuk.cloudfront.net and http://localhost:3000 in AllowedOrigins. The emailed link opens the HTTPS staging form. Test the public challenge on staging and confirm new and returning registrations appear once in the subscriber export.

### Export recipients for manual emails

```bash
npm run signup:export -- --output exports/subscribers.txt
npm run signup:export -- --format csv --output exports/subscribers.csv
```

The command uses your AWS CLI credentials, resolves the table from the stack, and reads every page. It exports sorted, deduplicated addresses for `conference-2027` only. Optional flags: `--table TABLE`, `--stack STACK`, `--region REGION`. Credentials need `cloudformation:DescribeStacks` and `dynamodb:Scan` for this table (only `Scan` when `--table` is supplied). Exports must be placed in the ignored `exports/` directory, are created with owner-only permissions, and never overwrite an existing file. Use a fresh filename for each export. Recipient files contain personal data: keep them outside `public/`, `out/` and the website buckets. Copy recipients into Bcc when emailing manually. Export while signup traffic is quiet if you need a stable mailing cutoff; scans are paginated, not transactional snapshots.

### Remove an address

Normalize the requested address to lowercase and trim whitespace. Resolve the table using the stack output above, then run with authorized AWS credentials:

```bash
aws dynamodb delete-item --region us-east-1 --table-name TABLE_NAME --key '{"pk":{"S":"SUBSCRIBER#person@example.com"},"sk":{"S":"conference-2027"}}'
```

This requires `dynamodb:DeleteItem` on the table. Remove the address from any previously exported mailing lists too. Since no suppression list is maintained, the person can sign up again later.

Run `npm run test:signup` for mocked verification, failure, combined-choice, deduplication, and paginated-export tests. Keep mocks confined to tests; never configure a production verification bypass.

### 2027 family registration rollout

Use us-east-1. Verify the SES domain identity for carolinasblendingconference.org using Easy DKIM in the existing Route 53 hosted zone, confirm SES production access and test delivery. Deploy the signup stack initially with RegistrationOpen=false. The stack creates ConferenceData alongside the retained Subscribers table and routes new subscriptions into ConferenceData. Set DATA_TABLE to the ConferenceTable stack output and LEGACY_TABLE to the SubscribersTable output. With operator credentials run:

    node infra/signup/function/rollout.mjs migrate
    node infra/signup/function/rollout.mjs migrate --apply

The migration copies existing subscriptions conditionally and reads them back before reporting success. Keep a backup of the legacy table and retire it after verification. Subscriber exports now resolve ConferenceTable. Test registration using an isolated stack and synthetic addresses on HTTPS. The frontend derives its registration API URL from NEXT_PUBLIC_SUBSCRIPTIONS_ENDPOINT. Enable RegistrationOpen=true when deploying the tested stack, publish the HTTPS site, check live delivery and redemption, then preview and run the invitation send:

    node infra/signup/function/rollout.mjs invite
    node infra/signup/function/rollout.mjs invite --apply

Run a single invitation worker at a time. Repeating the command skips delivered invitations and verified registrations. The operator needs DynamoDB access and SES sending permission. Conference receipts and sign-in messages contain no family answers.

If the domain identity does not already exist, deploy infra/signup/sender.yaml with the existing Route 53 HostedZoneId to provision SES and its DKIM records. For isolated HTTPS testing set RegistrationOrigin to the test site and allow that origin on the API.

### CLI-free production site and database access

Node.js 22 or newer and `npm install` are required. Two independent AWS access-key pairs are stored in the ignored, owner-readable `.env`: `CBC_DEPLOY_ACCESS_KEY_ID` and `CBC_DEPLOY_SECRET_ACCESS_KEY` for the production website; `CBC_DATABASE_ACCESS_KEY_ID` and `CBC_DATABASE_SECRET_ACCESS_KEY` for the conference table. `CBC_DATABASE_TABLE` names the table. These are server-side secrets: never prefix them with `NEXT_PUBLIC_`, print them, or commit them. The deploy identity can list, upload, and delete objects in the production bucket and invalidate its distribution. The database identity has read access to the whole conference table, including non-family records and personal information, and cannot write.

Run `npm run build`, then `npm run deploy:dry-run` to inspect the number of uploads and removals. `npm run deploy` builds and synchronizes `out/`, deletes remote objects absent from the build except retained `_next/static/` assets, and submits a CloudFront invalidation. It publishes `register/index.html` from the same build as `register.html` so both registration URL forms work. Static assets are uploaded before HTML and old Next.js static assets are retained for visitors with cached pages; this retention increases storage over time and requires a separately planned cleanup policy. `npm run sync` performs synchronization without invalidation. The dry run reads the bucket but makes no changes. Avoid running two deployments concurrently. Backend and staging deployment remain separate and use their existing tooling.

Run `npm run database:read` for registration status totals, `npm run database:read -- describe` for table metadata, or `npm run database:read -- scan` for newline-delimited complete table records. A scan includes sensitive family, child, hotel, authentication and other data; handle output privately. A paginated scan is not a transactional snapshot. The script uses its own read-only credentials regardless of the active AWS profile.

Run `npm run database:read -- recent` for daily completion counts and attendee totals in JSON. It reads only the first completion date and household headcounts for currently complete 2027 registrations. Dates use Eastern time and appear newest first. Attendee counts reflect the latest saved headcounts, and any complete registration missing a valid first completion date appears under `null`.

Run `node scripts/update-registration-sheet.mjs` to refresh the 2027 registration Google Sheet from the production database. It updates five tabs and recreates the trip summary and rosters if needed. Keep other content outside the managed areas: `Registration!B2:H100`, `Gospel trips!A1:D100`, columns A–L on `Conference adult roster`, and columns A–E on `Gospel trip adult roster`, and columns A–B on `Children ages`. The refresh reapplies alignment and column dividers and keeps the roster headings frozen.

Both summaries and rosters include complete and incomplete registrations and exclude cancellations. The conference roster lists the primary contact, locality and counts for adults, middle and high school youth, K–6, and children younger than kindergarten. It includes the registration email, mobile number and optional second guardian contact. The Children ages tab counts saved childcare cards by age, including missing ages; children without childcare cards are not represented. It also shows how many distinct hotel confirmation numbers each household reported. The gospel trip roster lists the destination, locality, primary contact, and adult and child counts. The trip form collects a single child count that includes youth. The locality summary groups Gainesville variants and counts saved room entries for the two conference nights, including entries that share a confirmation number. The DynamoDB scan is paginated and can see changes made during the scan.

The Google account needs edit access and an OAuth token with access to Sheets. Supply it in `GOOGLE_OAUTH_ACCESS_TOKEN` or authenticate with `gcloud`. To prepare the same atomic update for a Sheets connector, pass current Sheets metadata to `node scripts/update-registration-sheet.mjs --prepare < spreadsheet-metadata.json`. The metadata must include `sheets[].properties`. The output contains the `requests` array for `batchUpdate` and aggregate `summary` counts. The prepared requests contain registration contact details, and the roster tabs inherit the workbook’s sharing settings.

To cancel a 2027 registration, first deploy the registration API change that prevents edits to cancelled records. With operator AWS credentials that can scan, read, and update the conference table, run `DATA_TABLE=<ConferenceTable> node scripts/cancel-registration.mjs person@example.com` to preview the single match, then repeat with `--apply`. The configured `CBC_DATABASE_*` credentials are read-only and cannot apply the cancellation. The command preserves the family record and subscription, changes its status and version conditionally, and verifies the result. Cancelled registrations are excluded from the spreadsheet refresh and draft reminders, but an already in-flight reminder may still be delivered. This does not cancel any hotel reservation. Re-registration requires an operator workflow; a cancelled family cannot edit its registration through the deployed API.

Rotate each key separately in IAM: create a replacement for the relevant user, update both its ID and secret in `.env`, verify the appropriate dry run or database read, then deactivate and delete the old key. Revoke a compromised key immediately. IAM setup and rotation require an authorized operator; these runtime scripts do not create or manage credentials.

### Operator offsite exception

Serving ones may designate a manually handled registration as offsite. After the updated registration API and reminder code are deployed, preview with `DATA_TABLE=... node scripts/mark-registration-offsite.mjs EMAIL`, verify the contact and remaining issues, then repeat with `--apply` using operator AWS credentials. This changes only the uniquely matched 2027 registration, uses a version condition, and reads back the result. It sends no completion email. The designation waives the conference-night hotel requirement only; all other incomplete details (including any partially entered room) still block completion. First completion is timestamped. Later family edits retain the designation and recalculate status. Draft reminders omit the waived hotel requirement. A reminder already in flight can still arrive.

The registration sheet counts offsite registrations and labels them in the conference adult roster; use that label when reconciling against the hotel list, rather than treating a missing confirmation as an unmatched hotel booking. Saved rooms still count as reported hotel rooms. Subscriber exports are email-only and unchanged. Database exports that need hotel reconciliation must include `hotelSource`; `offsite` identifies this exception. The operator command requires DynamoDB Scan, UpdateItem and GetItem permissions. Do not apply to an individual without authorization.
