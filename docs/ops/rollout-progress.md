# Production rollout — progress log

Live log of the go-live, stage by stage. The step-by-step reference is
[`infrastructure.md`](infrastructure.md) (sections referenced below); this file records **what has
actually been done, the decisions taken, and what comes next**. Update it at the end of every stage.

Last updated: 2026-12-02 (Stages 0, 1, 2, 3, 6 done; 4 done except nginx has no release yet; 5 pending AWS review; 7 blocked on AWS account verification; 8 API live)

## Decisions

| Topic | Decision |
|---|---|
| Scale | One developer, one small app — keep it simple: one AWS account, one admin user, no multi-account setup. |
| AWS account | **907525912463** (the organisation's management account). Region **ap-south-1 (Mumbai)**; `us-east-1` only for the CloudFront certificate. |
| Admin access | Plain IAM user **`Jazzir`** (AdministratorAccess, MFA). Root (`dev.vastrasanskara@gmail.com`) has MFA and is for emergencies only. Console sign-in: `https://907525912463.signin.aws.amazon.com/console`. |
| CLI on the dev machine | Profile **`vastrasanskara`** (access key of user `Jazzir`, region ap-south-1). **Always pass `--profile vastrasanskara`.** The machine's *default* profile is a different project (account 061051215747, user `serverless-deploy`) — never use it here. |
| Other accounts in the org | Identity Delegated Admin (778127142142) and Escape Velocity (827734334497, closed by mistake — suspended, can be reopened via Support within 90 days) are **not used**. IAM Identity Center exists but is **not used**. |
| Domain / DNS | **vastrasanskara.com**, DNS at **GoDaddy** (nameservers `ns69/ns70.domaincontrol.com`). Records are added by hand in GoDaddy → DNS Management. App at `app.vastrasanskara.com`, API at `api.vastrasanskara.com`. The root and `www` point to Vercel (a separate website) and are left alone. |
| Server IP | **No Elastic IP** (decided 2026-12-02 by the user): the EC2 default public IP is used. After any stop/start, update the Atlas allow-list (IP) and the `api` DNS record at GoDaddy by hand. Reboots are safe. Never allow 0.0.0.0/0 in Atlas. |
| Database | **New dedicated MongoDB Atlas cluster** in AWS Mumbai. Production **starts clean** — the old `swiftgst` cluster only held test data; nothing is migrated. |
| Old environment | Old account 549803795388 / old `swiftgst` cluster are not part of production. The database password pasted in chat on 2026-12-01 must still be **rotated** on that cluster. |

## Stages

| # | Stage (infrastructure.md section) | Status |
|---|---|---|
| 0 | Account access, MFA, CLI profile, budget alert | ✅ Done 2026-12-02 |
| 1 | Domain and certificates (§1) | ✅ Certificate ISSUED 2026-12-02 (validation CNAME at GoDaddy) |
| 2 | Storage buckets: files + backups, Object Lock (§3) | ✅ Done 2026-12-02 (lifecycle rules per branch still to add) |
| 3 | Database: Atlas cluster, app user, network access (§4) | ✅ Done 2026-12-02 (MongoDB 8.0.28, M0; Atlas allows 65.2.80.123 only) |
| 4 | Server: EC2 t4g.small, default public IP (no Elastic IP, see Decisions), IAM role, nginx, TLS (§5) | ⏳ Instance running, nginx + TLS done, Atlas IP added, DNS api → 65.2.80.123; app/pm2 and git checkout, WinSCP not done |
| 5 | Email: SES domain, DKIM/SPF/DMARC, production access (§6) | ⏳ Domain verified and DKIM SUCCESS 2026-12-02; production access request PENDING (AWS review); DMARC duplicate removed |
| 6 | Configuration: SSM parameters `/vastrasanskara/prod/*` (§7) | ✅ Done 2026-12-02 (13 parameters) |
| 7 | Web hosting: S3 + CloudFront + headers (§2) | ⏳ Blocked 2026-12-02: CloudFront needs account verification (AWS Support). Bucket, OAC and headers policy are done |
| 8 | GitHub OIDC deploy role + `production` environment, first deploy, bootstrap owner (§9, §10) | ⏳ First API deploy LIVE 2026-12-02 (commit 7511e1b): `https://api.vastrasanskara.com/v1/health` → db ok, worker ok. Web build uploaded to S3. Still to do: CloudFront ID variable (Stage 7), bootstrap owner (§10) |
| 9 | Monitoring: CloudWatch agent, health check, job-failure alarm, EC2 recovery, EBS snapshots (§8) | ⬜ |

## Done so far

### Stage 0 — 2026-12-02
- Root MFA on; IAM user `Jazzir` with AdministratorAccess, MFA and a CLI access key.
- `aws sts get-caller-identity --profile vastrasanskara` → account 907525912463, `user/Jazzir`;
  all three Mumbai AZs available (no region restriction on this account).
- Budget **`vastrasanskara-monthly`**: USD 25/month, emails `dev.vastrasanskara@gmail.com` at 80% of
  actual spend and when the forecast exceeds 100% (Billing → Budgets to change).

### Stage 1 — in progress (2026-12-02)
- Existing DNS found at GoDaddy, **left alone for now**: `app` → CNAME `d3mmrzwue45i79.cloudfront.net`
  (old CloudFront, not in this account) and `api` → A `16.179.172.148` (old server). They are repointed
  in Stage 7 (`app`) and Stage 4 (`api`).
- ACM certificate requested in **us-east-1** for `app.vastrasanskara.com` (DNS validation):
  `arn:aws:acm:us-east-1:907525912463:certificate/359a944d-4c73-4fac-9b63-7844548c5e29`.
- Validation record to add at GoDaddy (keep it there permanently, because renewals use it):

  | Type | Name (GoDaddy "Name" field) | Value |
  |---|---|---|
  | CNAME | `_ffb95d88f059fe8ce0b5b623094993c1.app` | `_917f1c77e2678ff8245e101dd5d49994.wzccmgtwzk.acm-validations.aws.` |

### Stage 8 — 2026-12-02 (partial, API live)
- Live: `https://api.vastrasanskara.com/v1/health` → `{"db":"ok","worker":"ok"}`. Deploy run for commit `7511e1b`: CI test and e2e pass, API deployed over SSM, web uploaded to S3. Only "Invalidate CloudFront" fails (no distribution yet).
- Fixes made on the way: CI lint (unused variable), a web test that leaked the saved Home filter between tests (CI runs Node 22; the local machine runs Node 26), the IAM trust subject (this repo uses immutable GitHub IDs: `repo:jazzirHussain@69746137/vastrasanskara@1465738071:environment:production`), the server had no `deploy` user or checkout (created 2026-12-02, guide §5.6), and the deploy script ran the logger before NODE_ENV was set (`export NODE_ENV=production` in `main`).
- GitHub variable `CLOUDFRONT_DISTRIBUTION_ID` was set to `i`, not a distribution ID. Clear it until Stage 7 is done.
- Still to do: bootstrap owner (guide §10, run by the user on the instance, password not in chat); CloudFront variable after Stage 7.
- Earlier note: GitHub Actions was disabled at the first push (no run was created for it). Enabled 2026-12-02. Deploy runs before the fixes:
  - `3724dfa`: CI failed at lint. Fixed in `e0a55e8`.
  - `e0a55e8`: CI test failed in 3 web dashboard tests, fixed in `aa45c8c` / `bc0da39`.
  - `abf7342`: AWS login failed on the trust subject. Fixed.
  - `dd8ff13`: SSM deploy failed (no `deploy` user). Fixed.
  - `7511e1b`: API live.
- GitHub OIDC provider `token.actions.githubusercontent.com` created in account 907525912463.
- Role `vastrasanskara-prod-github-deploy`: trusted only for `repo:jazzirHussain/vastrasanskara:environment:production`. Permissions: web bucket write/delete/list, CloudFront invalidation (`*` for now, narrow to the distribution after Stage 7), SSM SendCommand on instance `i-0f08669c0d923b113` and AWS-RunShellScript, SSM GetCommandInvocation.
- The repo is public, so the server needs no deploy key.
- Branch decided: deploy from `main`. `main` merged from `develop` and pushed as 154ce45 (includes the remote `build:web` script commit 3187a55). The `gh` CLI shows zero workflow runs and is logged in as a different account, so the run status must be checked in the GitHub Actions tab.
- GitHub Actions was disabled at the first push (run 0). Enabled 2026-12-02. Deploy runs:
  - `3724dfa`: CI failed at lint (unused `addEnquiry` in `apps/api/test/marketing-analytics.test.js`). Fixed in `e0a55e8`.
  - `e0a55e8`: CI e2e passed; CI test failed in 3 web dashboard tests (`apps/web/src/features/dashboard/dashboard.test.jsx`, filter and tap tests). They pass locally (16/16), so this is probably a timing flake under CI load. Deploy skipped, which is the correct gate. Re-run requested from the user (the CLI account has no admin rights).
- GitHub `production` environment (confirmed by the user) with secret `AWS_DEPLOY_ROLE_ARN` (= the role ARN) and variables `API_HOST`=api.vastrasanskara.com, `WEB_BUCKET`=vastrasanskara-prod-web, `INSTANCE_ID`=i-0f08669c0d923b113, `CLOUDFRONT_DISTRIBUTION_ID` (after Stage 7). Decide the branch (guide: `main`; code currently on `develop`). First deploy, then bootstrap (§10).

### Stage 7 — 2026-12-02 (partial, blocked)
- S3 bucket `vastrasanskara-prod-web` (ap-south-1): public access blocked, encryption on. No Object Lock (not needed).
- CloudFront origin access control `E2SPBPPVS2V4RX` (`vastrasanskara-prod-web-oac`).
- Response headers policy `e7006250-9afb-4d0c-812a-84a474110629` (`vastrasanskara-prod-security`): HSTS, CSP as in the guide, nosniff, referrer policy.
- Distribution NOT created. Error: `AccessDenied: Your account must be verified before you can add new CloudFront resources.` Needs AWS Support (console → Support) to verify the account for CloudFront with alternate domain names.
- Once verified: create the distribution with alias `app.vastrasanskara.com`, the us-east-1 certificate, OAC `E2SPBPPVS2V4RX`, SPA error pages (403/404 → /index.html, 200), price class 200. Then the bucket policy for CloudFront, and at GoDaddy change `app` CNAME from the old `d3mmrzwue45i79.cloudfront.net` to the new distribution domain.

### Stage 6 — 2026-12-02
- SSM parameters under `/vastrasanskara/prod/` (13): String values NODE_ENV, PORT, APP_ORIGIN, API_ORIGIN, AWS_REGION, FILES_BUCKET, BACKUPS_BUCKET, MAIL_ADAPTER, MAIL_FROM (`Vastrasanskara <no-reply@vastrasanskara.com>`), STORAGE_ADAPTER, FILES_OBJECT_LOCK. SecureString: SESSION_SECRET (generated with openssl, 48 random bytes) and MONGO_URI (Atlas URI set from the clipboard; checked: mongodb+srv, host mongodb.net, database vastrasanskara).
- Server role `vastrasanskara-prod-ec2`: inline policy `vastrasanskara-prod-ssm-decrypt` allows kms:Decrypt only when called through SSM in ap-south-1.
- Secret values are never written to the repo or this log.

### Stage 5 — 2026-12-02 (partial)
- SES identity `vastrasanskara.com` (ap-south-1, Easy DKIM) created. Verification pending DNS.
- DKIM tokens: `o37tuqfw5gw3yfllu2hncii2awgx6lon`, `xw3gunuutoragc4mnhqqpxhy5mdxonaq`, `ez5chrhaqji5e2ycpmuwdquem5kcunx3`.
- DNS at GoDaddy (to add by hand): 3 DKIM CNAMEs `<token>._domainkey` → `<token>.dkim.amazonses.com`; SPF TXT on the root `v=spf1 include:amazonses.com ~all` (no existing SPF; the domain has no MX records, and only a Zoho verification TXT); DMARC TXT `_dmarc` `v=DMARC1; p=quarantine; rua=mailto:dmarc@vastrasanskara.com`.
- Production sender for Stage 6 (SSM `MAIL_FROM`): `Vastrasanskara <no-reply@vastrasanskara.com>`. Code default is `no-reply@localhost`, so it must be set.
- Production access request submitted 2026-12-02 (transactional, bills and receipts, under 500 a day). Review PENDING. Check with `aws sesv2 get-account`.
- Zoho: the client has a Zoho mailbox; the zoho-verification TXT is there. SPF stays `include:amazonses.com` until the client confirms whether Zoho sends from this domain; if yes, add `include:zoho.in` (check Zoho's exact include).
- DMARC: GoDaddy's default `_dmarc` record was deleted by the user (checked 2026-12-02); only ours remains. Still to do: create the `dmarc@vastrasanskara.com` mailbox.
- Fixed in the repo: the `.in` domain in `apps/api/test/config-production.test.js` and `docs/ops/infrastructure.md` now reads `.com`.

### Stage 4 — 2026-12-02 (partial)
- Security group `vastrasanskara-prod-web` (sg-061c0a9accd720229): 80 and 443 from anywhere, no port 22.
- IAM role `vastrasanskara-prod-ec2` + instance profile of the same name: SSM core, CloudWatch agent, inline `vastrasanskara-prod-app` (files bucket read/write/retention, backups write-only, SES send, SSM read of `/vastrasanskara/prod*`). Add `kms:Decrypt` for the SecureString key in Stage 6.
- Key pair `vastrasanskara-prod` (ed25519); private key in the user's `.ssh` folder (`~/.ssh/vastrasanskara-prod.pem`). Not in the repo.
- Instance `i-0f08669c0d923b113` (`vastrasanskara-prod-api`): t4g.small, AL2023 arm64 (`ami-0cf52798222067c10`), 30 GB gp3 encrypted, IMDSv2 required, default public IP **65.2.80.123** (running 2026-12-02).
- Done 2026-12-02: `65.2.80.123/32` added to Atlas Network Access; `api` A record at GoDaddy → 65.2.80.123; nginx 1.30.7, Node 22.23.5, pm2 7.1.2, certbot 2.6.0 installed; certificate for `api.vastrasanskara.com` issued (expires 2027-03-01, auto-renew timer on); repo `deploy/nginx/api.conf` installed with the real name. `https://api.vastrasanskara.com/` returns 502 until the app runs (Stage 8).
- Still to do: app checkout and pm2 (Stage 8, the repo is on GitHub: check if private and needs a deploy key); WinSCP access via SSM port forwarding (last).
- Note: the repo's api.conf comment says AL2023 has nginx 1.24 without `http2 on;`. The server has 1.30.7, so nginx warns that the `http2` listen flag is deprecated. Harmless; update the repo comment later.

### Stage 3 — 2026-12-02
- Atlas: MongoDB 8.0.28 in AWS Mumbai. App database user created (read/write on `vastrasanskara`). Connection string stays out of chat and git; it goes into SSM in Stage 6.

### Stage 2 — 2026-12-02
- `vastrasanskara-prod-files` (ap-south-1): Object Lock on (no default retention), versioning on, SSE-S3 encryption, all public access blocked, CORS for `https://app.vastrasanskara.com`.
- `vastrasanskara-prod-backups` (ap-south-1): Object Lock on with 35-day compliance default, versioning on, encryption on, all public access blocked, lifecycle to Glacier after 30 days, expiry after 8 years.
- Still to do: per-branch lifecycle rules on the files bucket (`reports/` 90 days, `import_file/` 30 days). They need the branch id, which `bootstrap.js` prints on first run (Stage 4/8).

## Next step
1. Add the CNAME above in GoDaddy (deferred by the user on 2026-12-02) and wait until the certificate status is **Issued**:
   `aws acm describe-certificate --profile vastrasanskara --region us-east-1 --certificate-arn <arn above> --query Certificate.Status`
2. Then Stage 3: Atlas cluster (needs the user to create it in the Atlas console, M0 or the chosen tier).

## Notes for whoever continues
- Confirm before every step that creates or bills anything; record each stage here when done.
- Secrets (access keys, DB passwords, session secret) never go into chat, this file or git — they
  live in the AWS CLI credentials file and in SSM Parameter Store.
- Code is on `develop` (M12 merged, full suite green). Deploys come from `main` via GitHub
  Actions once Stage 8 is set up.
