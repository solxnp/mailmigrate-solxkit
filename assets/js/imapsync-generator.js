/**
 * Safe Zero-Password imapsync Command & Batch Plan Generator.
 * Never accepts or embeds plaintext passwords; always uses --passfile1 / --passfile2
 * (or OAuth2 token file for Microsoft 365) and strict POSIX single-quote escaping.
 */

export const WORKMAIL_REGIONS = {
  'us-east-1': 'imap.mail.us-east-1.awsapps.com',
  'us-west-2': 'imap.mail.us-west-2.awsapps.com',
  'eu-west-1': 'imap.mail.eu-west-1.awsapps.com',
};

export function shellQuote(str) {
  return `'${String(str ?? '').replace(/'/g, "'\\''")}'`;
}

export function sanitizeCsvCell(val) {
  const str = String(val ?? '');
  const trimmedStart = str.replace(/^[\s\u0000-\u001F]+/, '');
  const needsPrefix = /^[=+\-@\t\r]/.test(str) || /^[=+\-@]/.test(trimmedStart);
  const neutralized = needsPrefix ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function parseMailboxList(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const seen = new Set();
  const valid = [];
  let ignoredCount = 0;
  const emailRe = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i;

  for (const line of lines) {
    if (emailRe.test(line)) {
      const norm = line.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        valid.push(norm);
      }
    } else {
      ignoredCount += 1;
    }
  }

  const usedFallback = valid.length === 0;
  return {
    mailboxes: usedFallback ? ['founder@example.com'] : valid,
    ignoredCount,
    usedFallback,
  };
}

export function generateImapsyncPlan({ region = 'us-east-1', provider, mailboxText = '' }) {
  const sourceHost = WORKMAIL_REGIONS[region] || WORKMAIL_REGIONS['us-east-1'];
  const { mailboxes, ignoredCount, usedFallback } = parseMailboxList(mailboxText);
  const primaryUser = mailboxes[0];
  const destHost = provider.id === 'proton-business' ? '127.0.0.1' : provider.imapHost;
  const destPort = provider.imapPort || 993;

  let providerNote = '';
  if (provider.id === 'proton-business') {
    providerNote =
      '# NOTE: Proton Mail does not expose public IMAP. Prefer Proton Easy Switch in Admin Console,\n' +
      '# or run Proton Mail Bridge locally on 127.0.0.1:1143 using STARTTLS (--tls2) with Bridge credentials.\n';
  } else if (provider.id === 'microsoft-365') {
    providerNote =
      '# NOTE: Exchange Online blocks legacy basic IMAP password auth by default. Prefer Exchange Admin Center\n' +
      '# IMAP migration batches, or pass a short-lived OAuth2 token file via --oauthaccesstoken2 below.\n';
  } else if (provider.id === 'google-workspace') {
    providerNote =
      '# NOTE: Google Workspace requires 2FA App Passwords or OAuth2 for IMAP sync (or use Google Admin Data Migration).\n';
  }

  const tlsFlag2 =
    provider.id === 'proton-business' ? `--port2 ${destPort} --tls2` : `--port2 ${destPort} --ssl2`;
  const authFlag2 =
    provider.id === 'microsoft-365'
      ? '--oauthaccesstoken2 ./secrets/m365-oauth.token'
      : '--passfile2 ./secrets/target.pass';

  const safeUserFile = primaryUser.replace(/[^a-z0-9@._-]/gi, '_');
  const logPath = shellQuote(`./logs/sync-${safeUserFile}.log`);

  const dryRunCmd = `${providerNote}# Step 1: Dry-run check (zero writes, verifies folders & counts)
# Store credentials locally with chmod 600 — NEVER paste passwords into shell history or web forms.
mkdir -p ./logs ./secrets
imapsync \\
  --host1 ${shellQuote(sourceHost)} --port1 993 --ssl1 \\
  --user1 ${shellQuote(primaryUser)} --passfile1 ./secrets/workmail.pass \\
  --host2 ${shellQuote(destHost)} ${tlsFlag2} \\
  --user2 ${shellQuote(primaryUser)} ${authFlag2} \\
  --automap --syncinternaldates --useuid --dry`;

  const liveSyncCmd = `# Step 2: Live incremental sync (safe to re-run after MX cutover; --useuid prevents duplicates)
imapsync \\
  --host1 ${shellQuote(sourceHost)} --port1 993 --ssl1 \\
  --user1 ${shellQuote(primaryUser)} --passfile1 ./secrets/workmail.pass \\
  --host2 ${shellQuote(destHost)} ${tlsFlag2} \\
  --user2 ${shellQuote(primaryUser)} ${authFlag2} \\
  --automap --syncinternaldates --useuid --split1 100 --split2 100 \\
  --nofoldersizes --logfile ${logPath}`;

  const authColHeader = provider.id === 'microsoft-365' ? 'oauth_token_file2_path' : 'passfile2_path';
  const batchCsvLines = [`source_host,source_user,target_host,target_user,passfile1_path,${authColHeader}`];
  const slugCounts = Object.create(null);

  for (const box of mailboxes) {
    const baseSlug = box.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'user';
    slugCounts[baseSlug] = (slugCounts[baseSlug] || 0) + 1;
    const uniqueSlug = slugCounts[baseSlug] === 1 ? baseSlug : `${baseSlug}_${slugCounts[baseSlug]}`;
    const targetCredPath =
      provider.id === 'microsoft-365'
        ? `./secrets/m365_${uniqueSlug}.token`
        : `./secrets/dst_${uniqueSlug}.pass`;

    batchCsvLines.push(
      [
        sanitizeCsvCell(sourceHost),
        sanitizeCsvCell(box),
        sanitizeCsvCell(destHost),
        sanitizeCsvCell(box),
        sanitizeCsvCell(`./secrets/wm_${uniqueSlug}.pass`),
        sanitizeCsvCell(targetCredPath),
      ].join(',')
    );
  }

  return {
    sourceHost,
    destHost,
    destPort,
    mailboxCount: mailboxes.length,
    ignoredCount,
    usedFallback,
    dryRunCmd,
    liveSyncCmd,
    batchCsv: batchCsvLines.join('\n'),
  };
}
