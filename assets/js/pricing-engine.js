/**
 * MailMigrate Multi-Seat 1-Year & 3-Year Cost Engine (Pure ES Module).
 */

export function clampNumber(value, min, max, fallback) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function normalizeInputs(raw = {}) {
  return {
    seats: Math.round(clampNumber(raw.seats, 1, 2000, 25)),
    storagePerSeatGb: clampNumber(raw.storagePerSeatGb, 1, 500, 35),
    billingCycle: raw.billingCycle === 'monthly' ? 'monthly' : 'annual',
    needsOfficeSuite: Boolean(raw.needsOfficeSuite ?? false),
    needsE2ee: Boolean(raw.needsE2ee ?? false),
  };
}

export function pickTierForProvider(provider, inputs) {
  const priceOf = (t) =>
    inputs.billingCycle === 'monthly' && !provider.annualOnly ? t.monthlyUsd : t.annualMonthlyUsd;

  // Pick cheapest tier that meets storage requirement
  const qualifying = provider.tiers.filter((t) => t.mailStorageGb >= inputs.storagePerSeatGb);
  if (qualifying.length > 0) {
    qualifying.sort((a, b) => priceOf(a) - priceOf(b));
    return { tier: qualifying[0], meetsStorage: true };
  }

  // If no tier meets storage, pick the cheapest tier among those offering the highest mailStorageGb
  const maxStorage = Math.max(...provider.tiers.map((t) => t.mailStorageGb));
  const maxTiers = provider.tiers.filter((t) => t.mailStorageGb === maxStorage);
  maxTiers.sort((a, b) => priceOf(a) - priceOf(b));
  return { tier: maxTiers[0], meetsStorage: false };
}

export function compareMailProviders(pricingData, rawInputs = {}) {
  const inputs = normalizeInputs(rawInputs);
  const baseRate = pricingData.baseline.pricePerSeatMonthlyUsd;
  const baselineMonthly = round2(inputs.seats * baseRate);
  const baselineAnnual = round2(baselineMonthly * 12);
  const baselineThreeYear = round2(baselineMonthly * 36);

  const estimates = Object.values(pricingData.providers).map((provider) => {
    const { tier, meetsStorage } = pickTierForProvider(provider, inputs);
    const unitMonthly =
      inputs.billingCycle === 'monthly' && !provider.annualOnly
        ? tier.monthlyUsd
        : tier.annualMonthlyUsd;

    const monthlyTotalUsd = round2(inputs.seats * unitMonthly);
    const annualTotalUsd = round2(monthlyTotalUsd * 12);
    const threeYearTotalUsd = round2(monthlyTotalUsd * 36);
    const threeYearDeltaVsWorkMailUsd = round2(threeYearTotalUsd - baselineThreeYear);
    const pctChangeVsWorkMail =
      baselineThreeYear > 0 ? round2((threeYearDeltaVsWorkMailUsd / baselineThreeYear) * 100) : 0;

    const flags = [];
    if (!meetsStorage) {
      flags.push({
        severity: 'danger',
        text: `Max mailbox tier ${tier.mailStorageGb} GB < ${inputs.storagePerSeatGb} GB needed (add-on/archive required)`,
      });
    }
    if (provider.annualOnly && inputs.billingCycle === 'monthly') {
      flags.push({ severity: 'warn', text: 'Billed annually only (no monthly option)' });
    }
    if (inputs.needsOfficeSuite && !provider.includesOfficeSuite) {
      flags.push({ severity: 'warn', text: 'Email-only (no full Office/Docs suite)' });
    }
    if (inputs.needsE2ee && !provider.e2eeFocused) {
      flags.push({ severity: 'warn', text: 'Standard TLS encryption (not zero-access E2EE)' });
    }
    if (!provider.supportsNativeImap) {
      flags.push({ severity: 'warn', text: 'Use Easy Switch or local Bridge (no direct IMAP)' });
    }

    return {
      id: provider.id,
      name: provider.name,
      shortName: provider.shortName,
      tierName: tier.name,
      tierStorageGb: tier.mailStorageGb,
      meetsStorage,
      unitMonthlyUsd: round2(unitMonthly),
      monthlyTotalUsd,
      annualTotalUsd,
      threeYearTotalUsd,
      threeYearDeltaVsWorkMailUsd,
      pctChangeVsWorkMail,
      includesOfficeSuite: provider.includesOfficeSuite,
      e2eeFocused: provider.e2eeFocused,
      flags,
    };
  });

  // Sort strictly by calculated 3-year total cost (matches FTC disclosure)
  estimates.sort((a, b) => a.threeYearTotalUsd - b.threeYearTotalUsd);

  return {
    inputs,
    baseline: {
      name: pricingData.baseline.name,
      unitMonthlyUsd: baseRate,
      monthlyTotalUsd: baselineMonthly,
      annualTotalUsd: baselineAnnual,
      threeYearTotalUsd: baselineThreeYear,
    },
    estimates,
    winner: estimates[0],
  };
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
