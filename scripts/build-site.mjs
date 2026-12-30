#!/usr/bin/env node
/**
 * Static SEO Site Builder for MailMigrate (https://mailmigrate.solxkit.com).
 * Generates 11 static HTML pages + sitemap.xml from data/pricing.json and data/affiliates.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pricing.json'), 'utf8'));
const affiliates = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/affiliates.json'), 'utf8'));

const SITE_URL = pricing.siteUrl.replace(/\/+$/, '');
const LAST_VERIFIED = pricing.lastVerified;
const PROVIDERS = Object.values(pricing.providers);

const COMPARE_PAGES = [
  {
    slug: 'fastmail-vs-zoho-mail',
    pair: ['fastmail', 'zoho-mail'],
    title: 'Fastmail vs Zoho Mail (2027): Best Budget Amazon WorkMail Alternative',
    desc: 'Compare 3-year multi-seat costs, 50 GB storage limits, annual-only traps, and IMAP migration workflows between Fastmail Business and Zoho Mail.',
  },
  {
    slug: 'fastmail-vs-google-workspace',
    pair: ['fastmail', 'google-workspace'],
    title: 'Fastmail vs Google Workspace (2027): Avoiding the 30 GB WorkMail Migration Price Jump',
    desc: 'Moving 50 GB Amazon WorkMail seats to Google Workspace triggers Business Standard ($14/user). Compare 3-year TCO against Fastmail Standard ($5/user).',
  },
  {
    slug: 'zoho-mail-vs-proton-business',
    pair: ['zoho-mail', 'proton-business'],
    title: 'Zoho Mail vs Proton Business (2027): Cost vs Swiss Zero-Access Encryption',
    desc: 'Compare Zoho Mail Premium ($4/user 50 GB) against Proton Mail Business (zero-access E2EE) for teams leaving Amazon WorkMail before March 31, 2027.',
  },
];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function relAttr(linkMeta) {
  return linkMeta?.isSponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
}

function homeHref(base) {
  return base === '.' ? './' : `${base}/`;
}

function renderShell({ title, description, canonicalPath, base, bodyHtml, jsonLd = null }) {
  const canonical = `${SITE_URL}${canonicalPath}`;
  const ldScript = jsonLd
    ? `\n  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';
  const home = homeHref(base);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com https://cloudflare-dns.com https://dns.google; object-src 'none'; base-uri 'self'; form-action 'self'">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${esc(canonical)}">
  <link rel="icon" type="image/svg+xml" href="${esc(base)}/assets/favicon.svg">
  <link rel="stylesheet" href="${esc(base)}/assets/css/styles.css">${ldScript}
</head>
<body>
  <div class="shutdown-strip">
    Amazon WorkMail officially reaches End of Support on March 31, 2027 (console &amp; mailboxes permanently deleted). Compare 3-year costs, audit live MX/SPF/DMARC &amp; generate zero-password imapsync commands below.
  </div>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="${esc(home)}">
        <img src="${esc(base)}/assets/favicon.svg" alt="MailMigrate" width="26" height="26">
        <span>MailMigrate</span>
      </a>
      <nav class="nav-links" aria-label="Primary navigation">
        <a href="${esc(home)}#calculator">3-Year Cost Calculator</a>
        <a href="${esc(home)}#dns-auditor">Live DNS Auditor</a>
        <a href="${esc(home)}#imapsync">imapsync Generator</a>
        <a href="${esc(home)}#guides">Migration Guides</a>
        <a href="${esc(base)}/methodology.html">Methodology</a>
        <a href="${esc(base)}/disclosure.html">Disclosure</a>
      </nav>
    </div>
  </header>
  <main class="container">
    ${bodyHtml}
  </main>
  <footer class="site-footer">
    <div class="container footer-inner">
      <div>
        <strong>MailMigrate</strong> by SolxKit &middot; Independent Amazon WorkMail Shutdown Toolkit &middot; Pricing verified ${esc(LAST_VERIFIED)}
      </div>
      <div class="footer-links">
        <a href="${esc(home)}">Toolkit Hub</a>
        <a href="${esc(base)}/methodology.html">Methodology</a>
        <a href="${esc(base)}/disclosure.html">FTC Disclosure &amp; Privacy</a>
        <a href="${esc(base)}/sitemap.xml">Sitemap</a>
      </div>
    </div>
  </footer>
  <script type="module" src="${esc(base)}/assets/js/app.js"></script>
  <!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "4a81bf0c6f8843b5af100f5c91f4832d"}'></script><!-- End Cloudflare Web Analytics -->
</body>
</html>
`;
}

function renderTools({ base, comparePair = [], focusProvider = '' }) {
  return `
  <div id="mailmigrate-app" data-base="${esc(base)}" data-compare="${esc(comparePair.join(','))}" data-provider="${esc(focusProvider)}">
    <section id="calculator" class="card">
      <h2>1. Multi-Seat Amazon WorkMail Migration 1-Year &amp; 3-Year Cost Calculator</h2>
      <p class="card-lead">Amazon WorkMail charged $4/user/month for 50 GB mailboxes. Enter your seat count and actual mailbox size to spot hidden tier jumps (like Google Workspace Starter capping at 30 GB or Fastmail Basic excluding custom domains).</p>
      <div class="controls-grid">
        <div class="field">
          <label for="seatsInput">Mailbox Seats (1–2,000)</label>
          <input type="number" id="seatsInput" min="1" max="2000" value="25">
        </div>
        <div class="field">
          <label for="storageInput">Average Storage Needed per Mailbox (GB)</label>
          <input type="number" id="storageInput" min="1" max="500" value="35">
        </div>
        <div class="field">
          <label for="billingSelect">Billing Cycle</label>
          <select id="billingSelect">
            <option value="annual">Annual Commitment (lowest rate)</option>
            <option value="monthly">Month-to-Month Flexible</option>
          </select>
        </div>
      </div>
      <div class="checkbox-row">
        <label><input type="checkbox" id="officeSuiteCheck"> Flag if full Docs/Office Suite is missing</label>
        <label><input type="checkbox" id="e2eeCheck"> Flag if zero-access Swiss E2EE is missing</label>
      </div>
      <div id="calcSummaryBanner" class="summary-banner" aria-live="polite">Calculating multi-seat 3-year costs...</div>
      <div class="table-wrap">
        <table class="results-table">
          <thead>
            <tr>
              <th>Email Provider &amp; Matched Plan</th>
              <th>Storage &amp; Migration Notes</th>
              <th>1-Year Cost</th>
              <th>3-Year Cost (vs $4 WorkMail)</th>
              <th>Next Step</th>
            </tr>
          </thead>
          <tbody id="calcTableBody"></tbody>
        </table>
      </div>
      <p class="small-note">Pricing verified ${esc(LAST_VERIFIED)}. Rankings sort strictly by lowest 3-year total cost.</p>
    </section>

    <section id="dns-auditor" class="card">
      <h2>2. Read-Only Live DNS Cutover Auditor (MX, SPF, DMARC &amp; TTL)</h2>
      <p class="card-lead">Inspects your domain's public DNS records straight from your browser via Cloudflare/Google DNS-over-HTTPS — zero passwords, zero AWS credentials, zero backend storage.</p>
      <div class="controls-grid">
        <div class="field">
          <label for="dnsDomainInput">Corporate Domain (e.g. yourcompany.com)</label>
          <input type="text" id="dnsDomainInput" placeholder="yourcompany.com" autocomplete="off">
        </div>
        <div class="field">
          <label for="dnsTargetSelect">Target Replacement Email Host</label>
          <select id="dnsTargetSelect">
            <option value="fastmail">Fastmail Business</option>
            <option value="zoho-mail">Zoho Mail</option>
            <option value="proton-business">Proton Business</option>
            <option value="google-workspace">Google Workspace</option>
            <option value="microsoft-365">Microsoft 365</option>
          </select>
        </div>
      </div>
      <div class="action-row">
        <button type="button" id="runDnsAuditBtn" class="btn btn-primary btn-sm">Run Read-Only DNS Audit</button>
        <button type="button" id="demoDnsAuditBtn" class="btn btn-secondary btn-sm">Simulate WorkMail Domain (Offline Demo)</button>
      </div>
      <div id="dnsErrorMsg" class="error-msg hidden" role="alert"></div>
      <div id="dnsResultBox" class="hidden">
        <ul id="dnsFindingsList" class="finding-list"></ul>
        <div class="action-row">
          <button type="button" id="copyDnsChecklistBtn" class="btn btn-secondary btn-sm">Copy Cutover DNS Checklist</button>
        </div>
        <pre id="dnsCutoverPre" class="code-block"></pre>
      </div>
    </section>

    <section id="imapsync" class="card">
      <h2>3. Zero-Password <code>imapsync</code> Cutover Command &amp; Batch CSV Generator</h2>
      <p class="card-lead">Generates shell-escaped dry-run and incremental <code>imapsync</code> commands referencing local <code>--passfile</code> or OAuth2 token files. Never enter mailbox passwords into any web tool.</p>
      <div class="controls-grid">
        <div class="field">
          <label for="wmRegionSelect">Current Amazon WorkMail AWS Region</label>
          <select id="wmRegionSelect">
            <option value="us-east-1">US East (N. Virginia — us-east-1)</option>
            <option value="us-west-2">US West (Oregon — us-west-2)</option>
            <option value="eu-west-1">Europe (Ireland — eu-west-1)</option>
          </select>
        </div>
        <div class="field">
          <label for="syncTargetSelect">Destination Email Host</label>
          <select id="syncTargetSelect">
            <option value="fastmail">Fastmail Business (imap.fastmail.com)</option>
            <option value="zoho-mail">Zoho Mail (imappro.zoho.com)</option>
            <option value="google-workspace">Google Workspace (imap.gmail.com)</option>
            <option value="microsoft-365">Microsoft 365 (Exchange Online)</option>
            <option value="proton-business">Proton Business (Easy Switch / Bridge)</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="mailboxListInput">Mailbox Addresses to Migrate (one per line — never include passwords)</label>
        <textarea id="mailboxListInput" rows="3" placeholder="founder@yourcompany.com&#10;ops@yourcompany.com&#10;billing@yourcompany.com"></textarea>
      </div>
      <div id="imapsyncWarnMsg" class="warn-msg hidden" role="status"></div>
      <div class="action-row">
        <button type="button" id="copySyncCmdBtn" class="btn btn-primary btn-sm">Copy imapsync Commands</button>
        <button type="button" id="downloadBatchCsvBtn" class="btn btn-secondary btn-sm">Download Batch Mapping CSV</button>
      </div>
      <pre id="imapsyncCmdPre" class="code-block"></pre>
    </section>
  </div>
  `;
}

function renderGuidesGrid(base) {
  const providerCards = PROVIDERS.map(
    (p) => `
    <a class="guide-card" href="${esc(base)}/migrate/${esc(p.id)}.html">
      <h3>Migrate Amazon WorkMail → ${esc(p.shortName)}</h3>
      <p>${esc(p.tagline)}</p>
    </a>`
  ).join('');
  const compareCards = COMPARE_PAGES.map(
    (c) => `
    <a class="guide-card" href="${esc(base)}/compare/${esc(c.slug)}.html">
      <h3>${esc(c.title)}</h3>
      <p>${esc(c.desc)}</p>
    </a>`
  ).join('');

  return `
  <section id="guides" class="card">
    <h2>Amazon WorkMail Migration Playbooks &amp; Cost Comparisons</h2>
    <p class="card-lead">Each guide includes the live multi-seat 3-year calculator, read-only DNS auditor, and zero-password imapsync generator.</p>
    <div class="guide-grid">
      ${providerCards}
      ${compareCards}
    </div>
  </section>`;
}

function buildIndexPage() {
  const faqs = [
    [
      'When does Amazon WorkMail shut down permanently?',
      'AWS stopped onboarding new Amazon WorkMail customers on April 30, 2026 and permanently terminates the service, console, and all mailboxes on March 31, 2027.',
    ],
    [
      'Why do 35–50 GB WorkMail users see a sudden price jump on Google Workspace?',
      'Amazon WorkMail included 50 GB per seat for $4/month. Google Workspace Business Starter ($7/user) caps pooled storage at 30 GB/user, often forcing 35–50 GB mailboxes up to Business Standard ($14/user), whereas Fastmail Standard ($5/user) and Zoho Mail Premium ($4/user) include 50 GB.',
    ],
    [
      'Why should I lower MX TTL before switching away from WorkMail?',
      'If your MX record has a 3600s or 86400s TTL, external senders keep routing email to old AWS WorkMail servers for hours after cutover. Lowering TTL to 300 seconds 48 hours ahead minimizes split delivery.',
    ],
    [
      'Does MailMigrate ever ask for my email password or AWS IAM keys?',
      'Never. The DNS auditor queries only public MX/SPF/DMARC records via read-only DNS-over-HTTPS, and the imapsync generator strictly emits --passfile or OAuth2 token file placeholders for local execution.',
    ],
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };

  const faqHtml = faqs
    .map(
      ([q, a]) => `
    <div class="faq-item">
      <h3>${esc(q)}</h3>
      <p>${esc(a)}</p>
    </div>`
    )
    .join('');

  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">Amazon WorkMail End-of-Support Toolkit &middot; Pricing Verified ${esc(LAST_VERIFIED)}</span>
    <h1>Amazon WorkMail Shutdown Cost Calculator, Live DNS Auditor &amp; Safe <code>imapsync</code> Generator</h1>
    <p class="hero-sub">Compare real 1-year and 3-year multi-seat costs across Fastmail, Zoho Mail, Proton Business, Google Workspace, and Microsoft 365, inspect your live MX/SPF/DMARC/TTL hazards via read-only DNS-over-HTTPS, and cut over without losing a single email before March 31, 2027.</p>
    <div class="stat-grid">
      <div class="stat-pill"><div class="label">WorkMail Hard Cutoff</div><div class="value danger" id="workmailDaysLeft">Mar 31, 2027</div></div>
      <div class="stat-pill"><div class="label">Legacy WorkMail Rate</div><div class="value">$4.00/seat/mo (50 GB)</div></div>
      <div class="stat-pill"><div class="label">DNS Inspection Mode</div><div class="value green">Read-Only Public DoH</div></div>
      <div class="stat-pill"><div class="label">Credentials Policy</div><div class="value green">Zero Passwords / Zero Keys</div></div>
    </div>
    <div class="disclosure-bar">${esc(affiliates.disclosureText)}</div>
  </section>
  ${renderTools({ base: '.' })}
  ${renderGuidesGrid('.')}
  <section class="card">
    <h2>Frequently Asked Questions</h2>
    ${faqHtml}
  </section>`;

  return renderShell({
    title: 'MailMigrate — Amazon WorkMail Shutdown Cost Calculator, DNS Auditor & imapsync Generator (2027)',
    description:
      'Free Amazon WorkMail March 31, 2027 migration toolkit: compare 3-year multi-seat email costs (Fastmail, Zoho, Proton, Google Workspace, M365), audit live MX/SPF/DMARC TTL, and generate safe imapsync commands.',
    canonicalPath: '/',
    base: '.',
    bodyHtml,
    jsonLd,
  });
}

function buildProviderPage(provider) {
  const caveatsHtml = provider.migrationCaveats.map((c) => `<li>${esc(c)}</li>`).join('');
  const linkMeta = affiliates.links[provider.id];
  const showOfficialBtn = !linkMeta || linkMeta.url !== provider.officialPricingUrl;
  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">WorkMail Migration Playbook &middot; Verified ${esc(LAST_VERIFIED)}</span>
    <h1>Migrate Amazon WorkMail to ${esc(provider.name)} (2027 Guide)</h1>
    <p class="hero-sub">${esc(provider.tagline)}. ${esc(provider.bestFor)}</p>
    <div class="action-row hero-actions">
      ${linkMeta ? `<a class="btn btn-primary" href="${esc(linkMeta.url)}" target="_blank" rel="${esc(relAttr(linkMeta))}">${esc(linkMeta.ctaLabel)}</a>` : ''}
      ${showOfficialBtn ? `<a class="btn btn-secondary" href="${esc(provider.officialPricingUrl)}" target="_blank" rel="noopener noreferrer">Official Pricing Page</a>` : ''}
    </div>
    <div class="disclosure-bar">${esc(affiliates.disclosureText)}</div>
  </section>
  <section class="card">
    <h2>Key Migration Caveats &amp; DNS Target for ${esc(provider.name)}</h2>
    <ul>
      ${caveatsHtml}
      <li><strong>Target MX:</strong> <code>${esc(provider.targetMx.join(', '))}</code></li>
      <li><strong>Target SPF include:</strong> <code>${esc(provider.targetSpf)}</code></li>
      <li><strong>IMAP Server:</strong> <code>${esc(provider.imapHost)}:${esc(provider.imapPort)}</code></li>
    </ul>
  </section>
  ${renderTools({ base: '..', focusProvider: provider.id })}
  ${renderGuidesGrid('..')}`;

  return renderShell({
    title: `Migrate Amazon WorkMail to ${provider.name} (2027) — Cost, DNS & imapsync | MailMigrate`,
    description: `Compare 3-year costs, check MX/SPF/DMARC cutover risks, and migrate Amazon WorkMail mailboxes to ${provider.name} before March 31, 2027.`,
    canonicalPath: `/migrate/${provider.id}.html`,
    base: '..',
    bodyHtml,
  });
}

function buildComparePage(cmp) {
  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">Head-to-Head Comparison &middot; Verified ${esc(LAST_VERIFIED)}</span>
    <h1>${esc(cmp.title)}</h1>
    <p class="hero-sub">${esc(cmp.desc)}</p>
    <div class="disclosure-bar">${esc(affiliates.disclosureText)}</div>
  </section>
  ${renderTools({ base: '..', comparePair: cmp.pair })}
  ${renderGuidesGrid('..')}`;

  return renderShell({
    title: `${cmp.title} | MailMigrate`,
    description: cmp.desc,
    canonicalPath: `/compare/${cmp.slug}.html`,
    base: '..',
    bodyHtml,
  });
}

function buildMethodologyPage() {
  const sources = PROVIDERS.map(
    (p) =>
      `<li><strong>${esc(p.name)}:</strong> <a href="${esc(p.officialPricingUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.officialPricingUrl)}</a> (verified ${esc(p.lastVerified)})</li>`
  ).join('');

  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">Methodology &amp; Sources &middot; Verified ${esc(LAST_VERIFIED)}</span>
    <h1>Pricing Methodology, DNS Checks &amp; Official References</h1>
    <p class="hero-sub">How MailMigrate matches per-mailbox storage tiers, checks live public DNS records safely, and builds zero-password imapsync cutover plans.</p>
  </section>
  <section class="card">
    <h2>Cost &amp; Storage Matching Rules</h2>
    <ul>
      <li><strong>Legacy Baseline:</strong> Amazon WorkMail is modeled at its standard public rate of $4.00/user/month with 50 GB mailbox capacity.</li>
      <li><strong>Automatic Storage Tier Selection:</strong> For each provider, MailMigrate selects the lowest-cost business tier supporting custom domains whose mail storage meets or exceeds your entered per-seat GB requirement (skipping webmail-only plans such as Fastmail Basic $3). If your entered GB exceeds a provider's top standard mailbox tier, MailMigrate selects the cheapest tier at that provider's maximum mailbox storage and flags the add-on requirement transparently.</li>
      <li><strong>Annual-Only Billing:</strong> Zoho Mail paid plans are billed annually only; selecting monthly billing displays Zoho's effective annual rate with an explicit annual-billing badge.</li>
      <li><strong>Read-Only DNS Checks:</strong> Uses browser-direct DNS-over-HTTPS (Cloudflare DoH with Google DoH fallback) solely to read public MX, TXT (SPF), and _dmarc records.</li>
    </ul>
  </section>
  <section class="card">
    <h2>Verified Official Pricing Sources (${esc(LAST_VERIFIED)})</h2>
    <ul>
      <li><strong>Amazon WorkMail End of Support:</strong> <a href="https://aws.amazon.com/workmail/" target="_blank" rel="noopener noreferrer">https://aws.amazon.com/workmail/</a></li>
      ${sources}
    </ul>
  </section>`;

  return renderShell({
    title: 'Methodology & Verified Official Sources | MailMigrate',
    description: 'Pricing tier matching rules, read-only DNS-over-HTTPS methodology, and official email provider links.',
    canonicalPath: '/methodology.html',
    base: '.',
    bodyHtml,
  });
}

function buildDisclosurePage() {
  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">FTC Disclosure &amp; Privacy</span>
    <h1>Affiliate Disclosure &amp; Zero-Credential Security Policy</h1>
    <p class="hero-sub">MailMigrate is an independent migration toolkit operated by SolxKit and is not affiliated with Amazon Web Services (AWS), Fastmail, Zoho, Proton, Google, or Microsoft.</p>
  </section>
  <section class="card">
    <h2>FTC Affiliate Disclosure</h2>
    <p>${esc(affiliates.disclosureText)}</p>
    <p>Table rankings are sorted strictly by calculated 3-year total cost for your entered seat count and storage inputs. Partner relationships never influence formulas or sort order.</p>
  </section>
  <section class="card">
    <h2>Security &amp; Privacy Architecture</h2>
    <ul>
      <li><strong>Zero Credentials Collected:</strong> MailMigrate never requests mailbox passwords, app passwords, or AWS IAM keys. Generated <code>imapsync</code> commands strictly reference local <code>--passfile</code> or OAuth2 token files.</li>
      <li><strong>Read-Only Public DNS Lookups:</strong> When you click "Run Read-Only DNS Audit", your browser queries public Cloudflare or Google DNS-over-HTTPS resolvers directly for your domain's public MX, SPF, and DMARC records.</li>
      <li><strong>Cookieless Aggregate Traffic Metrics:</strong> We use Cloudflare Web Analytics (privacy-first, cookie-free aggregate pageview metrics) solely to measure aggregate traffic without tracking individual users or storing cookies.</li>
    </ul>
  </section>`;

  return renderShell({
    title: 'FTC Disclosure & Privacy | MailMigrate',
    description: 'Affiliate disclosure and zero-credential privacy policy for MailMigrate.',
    canonicalPath: '/disclosure.html',
    base: '.',
    bodyHtml,
  });
}

function writeOut(relPath, content) {
  const abs = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

const sitemapUrls = [];
function publishPage(relPath, canonicalPath, html) {
  writeOut(relPath, html);
  sitemapUrls.push(`${SITE_URL}${canonicalPath}`);
}

publishPage('index.html', '/', buildIndexPage());
for (const provider of PROVIDERS) {
  publishPage(`migrate/${provider.id}.html`, `/migrate/${provider.id}.html`, buildProviderPage(provider));
}
for (const cmp of COMPARE_PAGES) {
  publishPage(`compare/${cmp.slug}.html`, `/compare/${cmp.slug}.html`, buildComparePage(cmp));
}
publishPage('methodology.html', '/methodology.html', buildMethodologyPage());
publishPage('disclosure.html', '/disclosure.html', buildDisclosurePage());

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls
  .map(
    (url) => `  <url>
    <loc>${esc(url)}</loc>
    <lastmod>${esc(LAST_VERIFIED)}</lastmod>
  </url>`
  )
  .join('\n')}
</urlset>
`;
writeOut('sitemap.xml', sitemapXml);

console.log(`Built MailMigrate: ${sitemapUrls.length} HTML pages + sitemap.xml (verified ${LAST_VERIFIED})`);
