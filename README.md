# MailMigrate — Amazon WorkMail Shutdown Cost Calculator, Live DNS Auditor & Safe imapsync Generator

**Live Tool:** https://mailmigrate.solxkit.com/

AWS stopped accepting new Amazon WorkMail customers on April 30, 2026 and will permanently terminate Amazon WorkMail (console and mailboxes) on **March 31, 2027**.

MailMigrate is a zero-backend, zero-credential static migration toolkit for IT admins and SMB founders moving off Amazon WorkMail:

1. **Multi-Seat 1-Year & 3-Year Cost Calculator**: Compares real multi-seat costs against legacy $4/user/mo WorkMail (50 GB) across Fastmail Business, Zoho Mail, Proton Business, Google Workspace, and Microsoft 365 — surfacing hidden storage-tier price jumps (such as Google Workspace Business Starter's 30 GB cap).
2. **Read-Only Live DNS Cutover Auditor**: Queries public MX, SPF, DMARC, and TTL records straight from the browser via Cloudflare/Google DNS-over-HTTPS, flagging high MX TTL split-delivery hazards, `amazonses.com` SPF dependencies, and SPF lookup limits.
3. **Zero-Password `imapsync` Cutover Generator**: Builds shell-escaped dry-run and incremental `--useuid` migration commands referencing local `--passfile` files plus batch mapping CSVs. Never requests mailbox passwords or AWS keys.

## Quick Links

- Full Calculator, Live DNS Auditor & imapsync Generator: https://mailmigrate.solxkit.com/
- Migrate to Fastmail Business: https://mailmigrate.solxkit.com/migrate/fastmail.html
- Migrate to Zoho Mail: https://mailmigrate.solxkit.com/migrate/zoho-mail.html
- Migrate to Proton Business: https://mailmigrate.solxkit.com/migrate/proton-business.html
- Migrate to Google Workspace: https://mailmigrate.solxkit.com/migrate/google-workspace.html
- Migrate to Microsoft 365: https://mailmigrate.solxkit.com/migrate/microsoft-365.html
- Methodology & Verified Sources: https://mailmigrate.solxkit.com/methodology.html

## Local Development

```bash
npm run build
npm test
```
