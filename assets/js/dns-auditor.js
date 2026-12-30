/**
 * Read-Only Live DNS Auditor (MX, SPF, DMARC, TTL) via Public DNS-over-HTTPS.
 * Zero credentials, zero passwords, zero backend servers.
 */

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i;
const RR_TYPE_NUM = { MX: 15, TXT: 16 };

export const DEMO_WORKMAIL_DNS = {
  domain: 'acme-ops.example',
  mxRecords: [
    { type: 15, data: '10 inbound-smtp.us-east-1.amazonaws.com.', TTL: 3600 },
  ],
  txtRecords: [
    { type: 16, data: '"v=spf1 include:amazonses.com include:_spf.hubspot.com ~all"', TTL: 3600 },
  ],
  dmarcRecords: [
    { type: 16, data: '"v=DMARC1; p=none; rua=mailto:dmarc@acme-ops.example"', TTL: 3600 },
  ],
};

export function sanitizeDomain(raw) {
  if (typeof raw !== 'string') return '';
  let value = raw.trim().toLowerCase();
  if (!value) return '';
  value = value.replace(/^mailto:/, '');
  value = value.replace(/^https?:\/\//, '');
  // Strip path/query/fragment before extracting host from optional userinfo@host
  value = value.split(/[/?#\s]/)[0] || '';
  if (value.includes('@')) {
    value = value.split('@').pop() || '';
  }
  value = value.split(':')[0] || '';
  value = value.replace(/\.+$/, '');
  if (!value || value.length > 253 || !DOMAIN_RE.test(value)) return '';
  return value;
}

async function fetchDohJson(url, fetchImpl, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/dns-json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`DoH HTTP ${res.status}`);
    const data = await res.json();
    // DNS RCODE: 0 = NOERROR, 3 = NXDOMAIN; other codes (2=SERVFAIL, 5=REFUSED) trigger fallback
    if (typeof data.Status === 'number' && data.Status !== 0 && data.Status !== 3) {
      throw new Error(`DoH DNS Status ${data.Status}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveRecord(name, type, fetchImpl = fetch) {
  const cfUrl = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;
  const googleUrl = `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;
  let data;
  try {
    data = await fetchDohJson(cfUrl, fetchImpl);
  } catch {
    data = await fetchDohJson(googleUrl, fetchImpl);
  }
  const expectedType = RR_TYPE_NUM[type];
  const answers = Array.isArray(data.Answer) ? data.Answer : [];
  const filtered = answers.filter((r) => r.type == null || r.type === expectedType);
  return { status: typeof data.Status === 'number' ? data.Status : 0, records: filtered };
}

export async function queryPublicDns(rawDomain, fetchImpl = fetch) {
  const domain = sanitizeDomain(rawDomain);
  if (!domain) {
    throw new Error('Enter a valid domain name (e.g., company.com).');
  }
  const [mxRes, txtRes, dmarcRes] = await Promise.all([
    resolveRecord(domain, 'MX', fetchImpl),
    resolveRecord(domain, 'TXT', fetchImpl),
    resolveRecord(`_dmarc.${domain}`, 'TXT', fetchImpl),
  ]);
  if (mxRes.status === 3 && txtRes.status === 3) {
    throw new Error(`Domain "${domain}" does not exist in public DNS (NXDOMAIN). Check the spelling and try again.`);
  }
  return {
    domain,
    mxRecords: mxRes.records,
    txtRecords: txtRes.records,
    dmarcRecords: dmarcRes.records,
  };
}

function unquoteTxt(data) {
  return String(data || '')
    .trim()
    .replace(/^"+|"+$/g, '')
    .replace(/"\s*"/g, '')
    .trim();
}

export function countSpfLookups(spfString) {
  if (!spfString) return 0;
  const tokens = spfString.split(/\s+/);
  let count = 0;
  for (const token of tokens) {
    if (/^[+\-~?]?(include:|a(:|\/|$)|mx(:|\/|$)|ptr(:|\/|$)|exists:|redirect=)/i.test(token)) {
      count += 1;
    }
  }
  return count;
}

function mergeSpfTokens(spfList, targetInclude) {
  const seen = new Set();
  const kept = ['v=spf1'];
  let allTerm = '~all';
  for (const rec of spfList) {
    for (const tok of rec.split(/\s+/)) {
      if (!tok || /^v=spf1$/i.test(tok)) continue;
      if (/^[+\-~?]all$/i.test(tok)) {
        allTerm = tok;
        continue;
      }
      if (/^[+]?include:amazonses\.com$/i.test(tok)) continue;
      const key = tok.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        kept.push(tok);
      }
    }
  }
  const targetLower = targetInclude.toLowerCase();
  if (!seen.has(targetLower) && !seen.has(`+${targetLower}`)) {
    kept.push(targetInclude);
  }
  kept.push(allTerm);
  return kept.join(' ');
}

export function analyzeDnsRecords({ domain, mxRecords = [], txtRecords = [], dmarcRecords = [] }, targetProvider) {
  const findings = [];
  const mxList = mxRecords
    .filter((r) => r.type == null || r.type === 15)
    .map((r) => ({
      value: String(r.data || ''),
      ttl: typeof r.TTL === 'number' && Number.isFinite(r.TTL) ? r.TTL : null,
    }));
  const txtStrings = txtRecords
    .filter((r) => r.type == null || r.type === 16)
    .map((r) => unquoteTxt(r.data));
  const dmarcStrings = dmarcRecords
    .filter((r) => r.type == null || r.type === 16)
    .map((r) => unquoteTxt(r.data));

  const workmailMx = mxList.filter((m) => /inbound-smtp\.[a-z0-9-]+\.amazonaws\.com/i.test(m.value));
  const validTtls = mxList.map((m) => m.ttl).filter((t) => t !== null && t >= 0);
  const maxMxTtl = validTtls.length > 0 ? Math.max(...validTtls) : null;

  if (mxList.length === 0) {
    findings.push({
      severity: 'fail',
      title: 'No MX records detected',
      detail: `No public MX records were returned for ${domain}. Verify the domain spelling or check your authoritative DNS zone.`,
    });
  } else if (workmailMx.length > 0) {
    findings.push({
      severity: 'warn',
      title: 'Active Amazon WorkMail MX detected (Shutting down March 31, 2027)',
      detail: `Found ${workmailMx.map((m) => m.value).join(', ')}. Stage mailboxes at ${targetProvider.shortName} before replacing MX records.`,
    });
  } else {
    findings.push({
      severity: 'pass',
      title: 'MX is not pointing to Amazon WorkMail',
      detail: `Current MX: ${mxList.map((m) => m.value).join(', ')}.`,
    });
  }

  if (mxList.length > 0) {
    if (maxMxTtl === null) {
      findings.push({
        severity: 'warn',
        title: 'MX TTL not reported by resolver',
        detail: 'Confirm in your authoritative DNS panel (Route 53 / Cloudflare) that MX TTL is lowered to 300 seconds 48 hours before cutover.',
      });
    } else if (maxMxTtl > 300) {
      findings.push({
        severity: 'fail',
        title: `High MX TTL (${maxMxTtl}s) risks split-delivery mail loss during cutover`,
        detail: 'Lower your MX TTL to 300 seconds (5 minutes) at least 48 hours before switching to your new mail host.',
      });
    } else {
      findings.push({
        severity: 'pass',
        title: `Low observed MX TTL (${maxMxTtl}s remaining cache TTL)`,
        detail: 'Observed TTL is <= 300s. Because public DoH returns remaining recursive cache TTL, double-check your authoritative DNS zone is set to 300s before cutover.',
      });
    }
  }

  const spfRecords = txtStrings.filter((t) => /^v=spf1(?:\s|$)/i.test(t));
  let recommendedSpf = `v=spf1 ${targetProvider.targetSpf} ~all`;
  if (spfRecords.length === 0) {
    findings.push({
      severity: 'warn',
      title: 'No SPF TXT record found',
      detail: `Publish "${recommendedSpf}" to prevent outgoing mail from landing in spam.`,
    });
  } else if (spfRecords.length > 1) {
    recommendedSpf = mergeSpfTokens(spfRecords, targetProvider.targetSpf);
    findings.push({
      severity: 'fail',
      title: `Multiple SPF records found (${spfRecords.length}) — RFC 7208 PermError`,
      detail: 'Merge into a single v=spf1 record (draft merged below preserving existing third-party includes; review manually before publishing).',
    });
  } else {
    const spf = spfRecords[0];
    const lookups = countSpfLookups(spf);
    const hasSes = /(?:^|\s)[+]?include:amazonses\.com(?:\s|$)/i.test(spf);
    recommendedSpf = mergeSpfTokens([spf], targetProvider.targetSpf);

    if (hasSes) {
      findings.push({
        severity: 'warn',
        title: 'SPF still includes amazonses.com',
        detail: `Add "${targetProvider.targetSpf}" before cutover. Only keep "include:amazonses.com" if your apps still send transactional email via Amazon SES.`,
      });
    } else {
      findings.push({
        severity: 'pass',
        title: 'SPF record present (no amazonses.com dependency)',
        detail: `Current SPF: ${spf}`,
      });
    }

    if (lookups >= 9) {
      findings.push({
        severity: 'fail',
        title: `SPF DNS lookup count (${lookups}/10) near or over RFC limit`,
        detail: 'Adding a new provider include may breach the strict 10-lookup SPF limit. Remove unused third-party includes first.',
      });
    }
  }

  const dmarc = dmarcStrings.find((t) => /^v=DMARC1(?:\s*;|$)/i.test(t));
  if (!dmarc) {
    findings.push({
      severity: 'warn',
      title: `Missing DMARC record at _dmarc.${domain}`,
      detail: `Add TXT "_dmarc.${domain}" = "v=DMARC1; p=quarantine; rua=mailto:dmarc@${domain}" after DKIM is verified on ${targetProvider.shortName}.`,
    });
  } else if (/;\s*p\s*=\s*none\b/i.test(dmarc)) {
    findings.push({
      severity: 'warn',
      title: 'DMARC is in monitor-only mode (p=none)',
      detail: `Current DMARC: ${dmarc}. Keep p=none during cutover week, then tighten to p=quarantine or p=reject once ${targetProvider.shortName} DKIM passes.`,
    });
  } else {
    findings.push({
      severity: 'pass',
      title: 'Enforced DMARC policy detected',
      detail: `Current DMARC: ${dmarc}. Verify new ${targetProvider.shortName} DKIM keys BEFORE switching MX so enforced DMARC does not reject messages.`,
    });
  }

  return {
    domain,
    hasWorkMailMx: workmailMx.length > 0,
    maxMxTtl,
    mxList,
    spfCurrent: spfRecords[0] || '',
    dmarcCurrent: dmarc || '',
    recommendedMx: targetProvider.targetMx,
    recommendedSpf,
    findings,
  };
}
