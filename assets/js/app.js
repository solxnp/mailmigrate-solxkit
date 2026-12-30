/**
 * MailMigrate Frontend Controller (Strict CSP compliant, zero inline JS).
 */
import { compareMailProviders } from './pricing-engine.js';
import { DEMO_WORKMAIL_DNS, analyzeDnsRecords, queryPublicDns } from './dns-auditor.js';
import { generateImapsyncPlan } from './imapsync-generator.js';

function fmtUsd(val) {
  return `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function fmtUsdExact(val) {
  return `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function clearEl(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function createBadge(text, cls) {
  const span = document.createElement('span');
  span.className = `badge ${cls}`;
  span.textContent = text;
  return span;
}

async function copyText(text, btn) {
  if (!btn.dataset.origLabel) btn.dataset.origLabel = btn.textContent || 'Copy';
  const orig = btn.dataset.origLabel;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied!';
  } catch {
    btn.textContent = 'Copy manually';
  }
  if (btn._copyTimer) clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    btn.textContent = orig;
  }, 1500);
}

function relForLink(linkMeta) {
  return linkMeta?.isSponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
}

async function boot() {
  const root = document.getElementById('mailmigrate-app');
  if (!root) return;

  const base = root.dataset.base || '.';
  const compareIds = (root.dataset.compare || '').split(',').filter(Boolean);
  const focusProvider = root.dataset.provider || '';
  const defaultTarget = focusProvider || compareIds[0] || '';

  const [pricingRes, affRes] = await Promise.all([
    fetch(`${base}/data/pricing.json`),
    fetch(`${base}/data/affiliates.json`),
  ]);
  if (!pricingRes.ok || !affRes.ok) {
    throw new Error('Failed to load pricing or partner data');
  }
  const pricingData = await pricingRes.json();
  const affiliatesData = await affRes.json();

  // Dynamic shutdown countdown (preserves March 31, 2027 date)
  const countdownEl = document.getElementById('workmailDaysLeft');
  if (countdownEl) {
    const deadline = new Date(`${pricingData.shutdownDate}T23:59:59Z`).getTime();
    const days = Math.max(0, Math.ceil((deadline - Date.now()) / (1000 * 60 * 60 * 24)));
    countdownEl.textContent = days > 0 ? `Mar 31, 2027 (${days}d left)` : 'Ended Mar 31, 2027';
  }

  // 1. Multi-seat Cost Calculator
  const seatsInput = document.getElementById('seatsInput');
  const storageInput = document.getElementById('storageInput');
  const billingSelect = document.getElementById('billingSelect');
  const officeCheck = document.getElementById('officeSuiteCheck');
  const e2eeCheck = document.getElementById('e2eeCheck');
  const summaryBanner = document.getElementById('calcSummaryBanner');
  const tbody = document.getElementById('calcTableBody');

  function renderCalculator() {
    const res = compareMailProviders(pricingData, {
      seats: seatsInput?.value,
      storagePerSeatGb: storageInput?.value,
      billingCycle: billingSelect?.value,
      needsOfficeSuite: officeCheck?.checked,
      needsE2ee: e2eeCheck?.checked,
    });

    const rows =
      compareIds.length > 0
        ? res.estimates.filter((e) => compareIds.includes(e.id))
        : res.estimates;

    if (summaryBanner && rows.length > 0) {
      const top = rows[0];
      const delta = top.threeYearDeltaVsWorkMailUsd;
      const deltaMsg =
        delta < 0
          ? `saves ${fmtUsd(Math.abs(delta))} over 3 years vs. $4 Amazon WorkMail`
          : delta === 0
            ? 'matches $4 Amazon WorkMail ($0 diff over 3 years)'
            : `adds ${fmtUsd(delta)} (+${top.pctChangeVsWorkMail}%) over 3 years vs. $4 Amazon WorkMail`;
      const addonCaveat = top.meetsStorage ? '' : ' — base tier excludes extra storage add-on costs';
      summaryBanner.textContent = `For ${res.inputs.seats} seats (${res.inputs.storagePerSeatGb} GB/mailbox), lowest 3-year base option is ${top.name} (${top.tierName}): ${fmtUsd(top.annualTotalUsd)}/yr or ${fmtUsd(top.threeYearTotalUsd)} over 3 years (${deltaMsg}${addonCaveat}).`;
      summaryBanner.className = delta <= 0 && top.meetsStorage ? 'summary-banner' : 'summary-banner warn';
    }

    if (tbody) {
      clearEl(tbody);
      rows.forEach((row, idx) => {
        const tr = document.createElement('tr');
        if (idx === 0 && row.meetsStorage) tr.className = 'winner-row';

        const tdProv = document.createElement('td');
        const strong = document.createElement('strong');
        strong.textContent = row.name;
        tdProv.appendChild(strong);
        const tierDiv = document.createElement('div');
        tierDiv.className = 'small-note';
        tierDiv.textContent = `${row.tierName} · ${fmtUsdExact(row.unitMonthlyUsd)}/seat/mo`;
        tdProv.appendChild(tierDiv);
        if (idx === 0) {
          tdProv.appendChild(
            createBadge(row.meetsStorage ? 'Lowest 3-Yr Cost' : 'Lowest Base (Add-on Needed)', row.meetsStorage ? 'badge-best' : 'badge-warn')
          );
        }
        if (focusProvider && row.id === focusProvider) {
          tdProv.appendChild(createBadge('Selected Guide', 'badge-info'));
        }
        tr.appendChild(tdProv);

        const tdFlags = document.createElement('td');
        tdFlags.textContent = `${row.tierStorageGb} GB/seat`;
        row.flags.forEach((f) => {
          tdFlags.appendChild(document.createElement('br'));
          tdFlags.appendChild(createBadge(f.text, f.severity === 'danger' ? 'badge-danger' : 'badge-warn'));
        });
        tr.appendChild(tdFlags);

        const tdYr1 = document.createElement('td');
        tdYr1.textContent = `${fmtUsd(row.annualTotalUsd)}/yr`;
        const subM = document.createElement('div');
        subM.className = 'small-note';
        subM.textContent = `${fmtUsdExact(row.monthlyTotalUsd)}/mo`;
        tdYr1.appendChild(subM);
        tr.appendChild(tdYr1);

        const tdYr3 = document.createElement('td');
        const b3 = document.createElement('strong');
        b3.textContent = fmtUsd(row.threeYearTotalUsd);
        tdYr3.appendChild(b3);
        const d3 = document.createElement('div');
        d3.className = 'small-note';
        const diff = row.threeYearDeltaVsWorkMailUsd;
        d3.textContent =
          diff < 0
            ? `Save ${fmtUsd(Math.abs(diff))} vs WorkMail`
            : diff === 0
              ? 'Matches $4 WorkMail ($0 diff)'
              : `+${fmtUsd(diff)} (+${row.pctChangeVsWorkMail}%) vs WorkMail`;
        tdYr3.appendChild(d3);
        tr.appendChild(tdYr3);

        const tdCta = document.createElement('td');
        const linkMeta = affiliatesData.links[row.id];
        if (linkMeta) {
          const a = document.createElement('a');
          a.href = linkMeta.url;
          a.target = '_blank';
          a.rel = relForLink(linkMeta);
          a.className = idx === 0 ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
          a.textContent = linkMeta.ctaLabel;
          tdCta.appendChild(a);
        }
        tr.appendChild(tdCta);

        tbody.appendChild(tr);
      });
    }
  }

  [seatsInput, storageInput, billingSelect, officeCheck, e2eeCheck].forEach((el) => {
    if (el) {
      el.addEventListener('input', renderCalculator);
      el.addEventListener('change', renderCalculator);
    }
  });
  renderCalculator();

  // 2. Read-Only Live DNS Auditor
  const domainInput = document.getElementById('dnsDomainInput');
  const dnsTargetSelect = document.getElementById('dnsTargetSelect');
  const runDnsBtn = document.getElementById('runDnsAuditBtn');
  const demoDnsBtn = document.getElementById('demoDnsAuditBtn');
  const dnsErrorEl = document.getElementById('dnsErrorMsg');
  const dnsResultBox = document.getElementById('dnsResultBox');
  const dnsFindingsUl = document.getElementById('dnsFindingsList');
  const dnsCutoverPre = document.getElementById('dnsCutoverPre');
  const copyDnsBtn = document.getElementById('copyDnsChecklistBtn');

  if (defaultTarget && dnsTargetSelect && pricingData.providers[defaultTarget]) {
    dnsTargetSelect.value = defaultTarget;
  }

  let lastDnsRecords = null;
  let dnsRequestSeq = 0;

  function renderDnsReport(records) {
    lastDnsRecords = records;
    const targetKey = dnsTargetSelect?.value || 'fastmail';
    const provider = pricingData.providers[targetKey] || pricingData.providers.fastmail;
    const report = analyzeDnsRecords(records, provider);

    if (dnsErrorEl) dnsErrorEl.classList.add('hidden');
    if (dnsResultBox) dnsResultBox.classList.remove('hidden');

    if (dnsFindingsUl) {
      clearEl(dnsFindingsUl);
      report.findings.forEach((f) => {
        const li = document.createElement('li');
        li.className = `finding-item ${f.severity}`;
        const strong = document.createElement('strong');
        strong.textContent = `${f.title}: `;
        li.appendChild(strong);
        li.appendChild(document.createTextNode(f.detail));
        dnsFindingsUl.appendChild(li);
      });
    }

    if (dnsCutoverPre) {
      const checklist = [
        `# Cutover DNS Checklist: ${report.domain} -> ${provider.name}`,
        `# Phase 1 (48h before cutover): Set existing MX TTL to 300 seconds`,
        `# Phase 2 (Cutover window): Replace MX records with:`,
        ...report.recommendedMx.map((mx) => `MX   @   ${mx}   TTL 300`),
        ``,
        `# Phase 3: Update SPF TXT record (keep include:amazonses.com ONLY if still using AWS SES):`,
        `TXT  @   "${report.recommendedSpf}"`,
        ``,
        `# Phase 4: Add ${provider.shortName} DKIM CNAME/TXT records from provider admin console, then verify DMARC:`,
        `TXT  _dmarc.${report.domain}   "${report.dmarcCurrent || `v=DMARC1; p=quarantine; rua=mailto:dmarc@${report.domain}`}"`,
      ].join('\n');
      dnsCutoverPre.textContent = checklist;
    }
  }

  async function executeLiveDnsAudit() {
    if (!domainInput || !runDnsBtn || runDnsBtn.disabled) return;
    if (!runDnsBtn.dataset.origLabel) {
      runDnsBtn.dataset.origLabel = runDnsBtn.textContent || 'Run Read-Only DNS Audit';
    }
    const orig = runDnsBtn.dataset.origLabel;
    const reqId = ++dnsRequestSeq;
    runDnsBtn.disabled = true;
    runDnsBtn.textContent = 'Checking Public DNS...';
    try {
      const records = await queryPublicDns(domainInput.value);
      if (reqId !== dnsRequestSeq) return;
      renderDnsReport(records);
    } catch (err) {
      if (reqId !== dnsRequestSeq) return;
      lastDnsRecords = null;
      if (dnsErrorEl) {
        dnsErrorEl.textContent = err instanceof Error ? err.message : 'DNS lookup failed. Check domain or try Demo mode.';
        dnsErrorEl.classList.remove('hidden');
      }
      if (dnsResultBox) dnsResultBox.classList.add('hidden');
    } finally {
      if (reqId === dnsRequestSeq) {
        runDnsBtn.disabled = false;
        runDnsBtn.textContent = orig;
      }
    }
  }

  if (runDnsBtn) runDnsBtn.addEventListener('click', executeLiveDnsAudit);
  if (domainInput) {
    domainInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        executeLiveDnsAudit();
      }
    });
  }
  if (dnsTargetSelect) {
    dnsTargetSelect.addEventListener('change', () => {
      if (lastDnsRecords) renderDnsReport(lastDnsRecords);
    });
  }
  if (demoDnsBtn) {
    demoDnsBtn.addEventListener('click', () => {
      dnsRequestSeq += 1;
      if (runDnsBtn) {
        runDnsBtn.disabled = false;
        if (runDnsBtn.dataset.origLabel) runDnsBtn.textContent = runDnsBtn.dataset.origLabel;
      }
      if (domainInput) domainInput.value = DEMO_WORKMAIL_DNS.domain;
      renderDnsReport(DEMO_WORKMAIL_DNS);
    });
  }
  if (copyDnsBtn && dnsCutoverPre) {
    copyDnsBtn.addEventListener('click', () => copyText(dnsCutoverPre.textContent || '', copyDnsBtn));
  }

  // 3. Safe imapsync Command Generator
  const wmRegionSelect = document.getElementById('wmRegionSelect');
  const syncTargetSelect = document.getElementById('syncTargetSelect');
  const mailboxTextarea = document.getElementById('mailboxListInput');
  const syncCmdPre = document.getElementById('imapsyncCmdPre');
  const syncWarnEl = document.getElementById('imapsyncWarnMsg');
  const copySyncBtn = document.getElementById('copySyncCmdBtn');
  const downloadBatchBtn = document.getElementById('downloadBatchCsvBtn');

  if (defaultTarget && syncTargetSelect && pricingData.providers[defaultTarget]) {
    syncTargetSelect.value = defaultTarget;
  }

  let lastPlan = null;
  function renderImapsync() {
    if (!syncCmdPre) return;
    const targetKey = syncTargetSelect?.value || 'fastmail';
    const provider = pricingData.providers[targetKey] || pricingData.providers.fastmail;
    lastPlan = generateImapsyncPlan({
      region: wmRegionSelect?.value || 'us-east-1',
      provider,
      mailboxText: mailboxTextarea?.value || '',
    });
    syncCmdPre.textContent = `${lastPlan.dryRunCmd}\n\n${lastPlan.liveSyncCmd}`;
    if (syncWarnEl) {
      if (lastPlan.ignoredCount > 0) {
        syncWarnEl.textContent = lastPlan.usedFallback
          ? `Skipped ${lastPlan.ignoredCount} invalid line(s); showing example founder@example.com placeholder.`
          : `Skipped ${lastPlan.ignoredCount} invalid line(s). Generated plan for ${lastPlan.mailboxCount} valid unique mailbox(es).`;
        syncWarnEl.classList.remove('hidden');
      } else {
        syncWarnEl.classList.add('hidden');
      }
    }
  }

  [wmRegionSelect, syncTargetSelect, mailboxTextarea].forEach((el) => {
    if (el) {
      el.addEventListener('input', renderImapsync);
      el.addEventListener('change', renderImapsync);
    }
  });
  if (copySyncBtn && syncCmdPre) {
    copySyncBtn.addEventListener('click', () => copyText(syncCmdPre.textContent || '', copySyncBtn));
  }
  if (downloadBatchBtn) {
    downloadBatchBtn.addEventListener('click', () => {
      if (!lastPlan) return;
      const blob = new Blob([lastPlan.batchCsv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'workmail-imapsync-batch.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  renderImapsync();
}

boot().catch((err) => {
  console.error('MailMigrate boot error:', err);
  const banner = document.getElementById('calcSummaryBanner');
  if (banner) {
    banner.textContent = 'Could not load email pricing data. Refresh the page or check your network connection.';
    banner.className = 'summary-banner warn';
  }
});
