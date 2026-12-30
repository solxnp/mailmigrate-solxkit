import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { compareMailProviders, normalizeInputs } from '../assets/js/pricing-engine.js';
import {
  DEMO_WORKMAIL_DNS,
  analyzeDnsRecords,
  countSpfLookups,
  queryPublicDns,
  sanitizeDomain,
} from '../assets/js/dns-auditor.js';
import { generateImapsyncPlan, sanitizeCsvCell, shellQuote } from '../assets/js/imapsync-generator.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pricing.json'), 'utf8'));

test('Pricing engine exposes Google Workspace 30 GB tier jump for 35 GB WorkMail mailboxes', () => {
  const res = compareMailProviders(pricing, { seats: 25, storagePerSeatGb: 35, billingCycle: 'annual' });
  const google = res.estimates.find((e) => e.id === 'google-workspace');
  const fastmail = res.estimates.find((e) => e.id === 'fastmail');
  assert.match(google.tierName, /Business Standard/);
  assert.equal(google.unitMonthlyUsd, 14);
  assert.match(fastmail.tierName, /Standard/);
  assert.equal(fastmail.unitMonthlyUsd, 5);
  assert.ok(fastmail.threeYearTotalUsd < google.threeYearTotalUsd);
});

test('Pricing engine handles empty inputs and picks cheapest max-storage tier on overflow (M365 regression)', () => {
  const emptyInputs = normalizeInputs({ seats: '', storagePerSeatGb: null });
  assert.equal(emptyInputs.seats, 25);
  assert.equal(emptyInputs.storagePerSeatGb, 35);

  // Regression P0-2: > 50 GB must pick M365 Business Basic ($7, 50 GB) not Business Standard ($14, 50 GB)
  const res = compareMailProviders(pricing, { seats: 25, storagePerSeatGb: 120, billingCycle: 'annual' });
  const m365 = res.estimates.find((e) => e.id === 'microsoft-365');
  assert.equal(m365.meetsStorage, false);
  assert.match(m365.tierName, /Business Basic/);
  assert.equal(m365.unitMonthlyUsd, 7);

  const zoho = res.estimates.find((e) => e.id === 'zoho-mail');
  assert.equal(zoho.meetsStorage, false);
  assert.ok(zoho.flags.some((f) => f.severity === 'danger'));
});

test('Domain sanitizer strips URLs/paths/emails in safe order and supports Punycode TLDs', () => {
  assert.equal(sanitizeDomain('https://Admin@Example.COM/path?email=a@evil.org'), 'example.com');
  assert.equal(sanitizeDomain('mailto:ops@sub.company.co.uk'), 'sub.company.co.uk');
  assert.equal(sanitizeDomain('domain.xn--p1ai'), 'domain.xn--p1ai');
  assert.equal(sanitizeDomain('bad domain; rm -rf /'), '');
  assert.equal(sanitizeDomain('localhost'), '');
});

test('DNS auditor detects WorkMail MX, high TTL hazard, multi-SPF merge, CNAME filtering, and DMARC p=none', () => {
  const report = analyzeDnsRecords(DEMO_WORKMAIL_DNS, pricing.providers.fastmail);
  assert.equal(report.hasWorkMailMx, true);
  assert.equal(report.maxMxTtl, 3600);
  assert.ok(report.findings.some((f) => f.severity === 'fail' && f.title.includes('High MX TTL')));
  assert.ok(report.findings.some((f) => f.title.includes('amazonses.com')));
  assert.match(report.recommendedSpf, /include:spf\.messagingengine\.com/);
  assert.doesNotMatch(report.recommendedSpf, /include:amazonses\.com/);
  assert.equal(countSpfLookups('v=spf1 include:a.com include:b.com mx a ~all'), 4);

  // Regression P0-4 & P1-3: CNAME (type 5) ignored in MX; multi-SPF preserves existing third-party includes
  const cnameAndMultiSpf = analyzeDnsRecords(
    {
      domain: 'multi.example',
      mxRecords: [{ type: 5, data: 'alias.example.', TTL: 300 }],
      txtRecords: [
        { type: 16, data: '"v=spf1 ""include:amazonses.com include:_spf.stripe.com ~all"' },
        { type: 16, data: '"v=spf1 include:_spf.zendesk.com ~all"' },
      ],
      dmarcRecords: [],
    },
    pricing.providers.fastmail
  );
  assert.equal(cnameAndMultiSpf.mxList.length, 0);
  assert.match(cnameAndMultiSpf.recommendedSpf, /include:_spf\.stripe\.com/);
  assert.match(cnameAndMultiSpf.recommendedSpf, /include:_spf\.zendesk\.com/);
  assert.match(cnameAndMultiSpf.recommendedSpf, /include:spf\.messagingengine\.com/);
});

test('queryPublicDns falls back on Cloudflare SERVFAIL (Status 2) and rejects NXDOMAIN (Status 3)', async () => {
  let calls = 0;
  const servfailFallback = async (url) => {
    calls += 1;
    if (url.includes('cloudflare-dns.com')) {
      return { ok: true, async json() { return { Status: 2, Answer: [] }; } };
    }
    return {
      ok: true,
      async json() {
        return { Status: 0, Answer: [{ type: 15, data: '10 inbound-smtp.us-east-1.amazonaws.com.', TTL: 300 }] };
      },
    };
  };
  const out = await queryPublicDns('example.com', servfailFallback);
  assert.equal(out.mxRecords.length, 1);
  assert.equal(calls, 6);

  const nxdomainFetch = async () => ({
    ok: true,
    async json() {
      return { Status: 3 };
    },
  });
  await assert.rejects(() => queryPublicDns('nonexistent.example', nxdomainFetch), /NXDOMAIN/);
});

test('imapsync generator uses full-path shell quoting, deduplicates/avoids slug collisions, uses OAuth2 for M365, and neutralizes CSV injection', () => {
  const plan = generateImapsyncPlan({
    region: 'eu-west-1',
    provider: pricing.providers.fastmail,
    mailboxText: "alice.smith@example.com\nalice_smith@example.com\nalice.smith@example.com\ninvalid;rm -rf /",
  });
  assert.equal(plan.sourceHost, 'imap.mail.eu-west-1.awsapps.com');
  assert.equal(plan.mailboxCount, 2);
  assert.equal(plan.ignoredCount, 1);
  assert.match(plan.dryRunCmd, /mkdir -p \.\/logs \.\/secrets/);
  assert.match(plan.liveSyncCmd, /--logfile '\.\/logs\/sync-alice\.smith@example\.com\.log'/);
  assert.doesNotMatch(plan.liveSyncCmd, /sync-'/);
  assert.match(plan.batchCsv, /wm_alice_smith_example_com\.pass/);
  assert.match(plan.batchCsv, /wm_alice_smith_example_com_2\.pass/);

  // Regression P0-3: M365 uses --oauthaccesstoken2 and Proton note matches --tls2
  const m365Plan = generateImapsyncPlan({ region: 'us-east-1', provider: pricing.providers['microsoft-365'], mailboxText: 'it@co.com' });
  assert.match(m365Plan.dryRunCmd, /--oauthaccesstoken2/);
  assert.doesNotMatch(m365Plan.dryRunCmd, /--passfile2/);

  const protonPlan = generateImapsyncPlan({ region: 'us-east-1', provider: pricing.providers['proton-business'], mailboxText: 'it@co.com' });
  assert.match(protonPlan.dryRunCmd, /--tls2/);
  assert.doesNotMatch(protonPlan.dryRunCmd, /--notls2/);

  // Regression P1-6: real CSV formula injection tests
  assert.equal(sanitizeCsvCell('=cmd|calc'), "'=cmd|calc");
  assert.equal(sanitizeCsvCell('\t+1'), "'\t+1");
  assert.equal(sanitizeCsvCell('  @SUM(A1)'), "'  @SUM(A1)");
  assert.equal(shellQuote("a'b"), "'a'\\''b'");
});

test('Generated static HTML pages satisfy strict CSP (zero inline styles, DoH allowed), Analytics, Canonical, rel=sponsored accuracy, and privacy rules', () => {
  const htmlFiles = [
    'index.html',
    'methodology.html',
    'disclosure.html',
    'migrate/fastmail.html',
    'migrate/zoho-mail.html',
    'migrate/proton-business.html',
    'migrate/google-workspace.html',
    'migrate/microsoft-365.html',
    'compare/fastmail-vs-zoho-mail.html',
    'compare/fastmail-vs-google-workspace.html',
    'compare/zoho-mail-vs-proton-business.html',
  ];

  for (const rel of htmlFiles) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.doesNotMatch(html, /\sstyle=/i, `${rel} must not contain inline style= under strict CSP`);
    assert.doesNotMatch(html, /\sonclick=/i, `${rel} must not contain inline event handlers`);
    assert.match(html, /https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js/, `${rel} missing CF analytics beacon`);
    assert.match(html, /connect-src 'self' https:\/\/cloudflareinsights\.com https:\/\/cloudflare-dns\.com https:\/\/dns\.google/, `${rel} CSP missing DoH/CF connect-src`);
    assert.match(html, /<link rel="canonical" href="https:\/\/mailmigrate\.solxkit\.com\//, `${rel} missing canonical`);
    assert.doesNotMatch(html, /zero third-party analytics scripts/i, `${rel} contains contradictory privacy claim`);
  }

  // Direct links on Google/M365 must NOT carry sponsored
  const googleHtml = fs.readFileSync(path.join(ROOT, 'migrate/google-workspace.html'), 'utf8');
  assert.doesNotMatch(googleHtml, /workspace\.google\.com\/pricing"[^>]*sponsored/);
  const m365Html = fs.readFileSync(path.join(ROOT, 'migrate/microsoft-365.html'), 'utf8');
  assert.doesNotMatch(m365Html, /microsoft\.com\/[^"]*sponsored/);

  const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  assert.equal((sitemap.match(/<loc>/g) || []).length, htmlFiles.length);
});

test('Frontend DNS controller guards against concurrent Enter re-entry and stale responses', () => {
  const appJs = fs.readFileSync(path.join(ROOT, 'assets/js/app.js'), 'utf8');
  assert.match(appJs, /if\s*\(!domainInput\s*\|\|\s*!runDnsBtn\s*\|\|\s*runDnsBtn\.disabled\)\s*return;/);
  assert.match(appJs, /runDnsBtn\.dataset\.origLabel/);
  assert.match(appJs, /reqId\s*!==\s*dnsRequestSeq/);
});
