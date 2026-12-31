import type { TensionSlotKey } from '../types.js';

// Slinky "Midtown Modernism, 1984" TrueColor terminal design system
export const COLORS = {
  // Text hierarchy
  text: '#FAF5EF',
  secondary: '#CFC4C2',
  muted: '#8D7E80',
  dim: '#5C4D50',

  // Surfaces & borders
  barBg: '#241B1D',
  selectedBg: '#3D272B',
  altRowBg: '#1D1617',
  pillBg: '#332528',
  border: '#4D3D40',
  borderActive: '#B9646F',
  rule: '#47393B',

  // Brand & accents
  coral: '#E87362',
  cream: '#FFE1A8',
  amber: '#F2B872',
  sage: '#A9C89A',
  slate: '#8AB4CC',
  rose: '#E49AA5',
  darkInk: '#171213',

  // Financial / outcome semantics (inspired by ticker & btop)
  up: '#8CE09A',
  down: '#F07167'
} as const;

export const KIND_COLORS: Record<string, string> = {
  initiative: COLORS.sage,
  capital_markets: COLORS.cream,
  m_and_a: COLORS.rose,
  leadership_governance: COLORS.amber,
  regulatory_legal: COLORS.slate,
  product_platform: '#9CD4C8',
  operational_event: COLORS.coral,
  partnership_distribution: '#B7B5E4'
};

export function kindColor(situationKind: string): string {
  return KIND_COLORS[situationKind.toLowerCase()] ?? COLORS.secondary;
}

export function issuerStatusStyle(status: string): { label: string; fg: string; bg: string } {
  const low = status.toLowerCase();
  if (low.includes('bankrupt')) return { label: 'BANKRUPT', fg: COLORS.darkInk, bg: COLORS.down };
  if (low.includes('acquired')) return { label: 'ACQUIRED', fg: COLORS.darkInk, bg: COLORS.amber };
  if (low.includes('delisted')) return { label: 'DELISTED', fg: COLORS.darkInk, bg: COLORS.coral };
  if (low.includes('post-ch')) return { label: 'POST-CH11', fg: COLORS.darkInk, bg: COLORS.slate };
  return { label: 'ACTIVE', fg: COLORS.darkInk, bg: COLORS.sage };
}

export type PredicateRole = 'mechanism' | 'vehicle' | 'catalyst' | 'type' | 'objective';

export const PREDICATE_STYLES: Record<
  PredicateRole,
  { roleLabel: string; fg: string; bg: string }
> = {
  mechanism: { roleLabel: 'MECHANISM', fg: COLORS.sage, bg: '#223326' },
  vehicle: { roleLabel: 'VEHICLE', fg: COLORS.slate, bg: '#1F2F3B' },
  catalyst: { roleLabel: 'CATALYST', fg: COLORS.coral, bg: '#3E2224' },
  type: { roleLabel: 'TYPE', fg: COLORS.cream, bg: '#382C1E' },
  objective: { roleLabel: 'OBJECTIVE', fg: COLORS.amber, bg: '#38291D' }
};

export const TENSION_SLOT_STYLES: Record<
  TensionSlotKey,
  { label: string; fg: string; bg: string; bodyColor: string }
> = {
  bind: { label: 'CONSTRAINT', fg: COLORS.coral, bg: '#3E2224', bodyColor: COLORS.text },
  lever: { label: 'MOVE', fg: COLORS.sage, bg: '#223326', bodyColor: COLORS.text },
  tradeoff: { label: 'TRADEOFF', fg: COLORS.amber, bg: '#38291D', bodyColor: COLORS.secondary },
  trajectory: { label: 'TRAJECTORY', fg: COLORS.slate, bg: '#1F2F3B', bodyColor: COLORS.secondary }
};

export const COHORT_SCOPE_COLORS: Record<string, string> = {
  full_cohort: COLORS.sage,
  matched_sample: COLORS.cream,
  retrieved_sample: COLORS.cream
};

export function cohortScopeColor(scope: string | null | undefined): string {
  if (!scope) return COLORS.muted;
  return COHORT_SCOPE_COLORS[scope.trim().toLowerCase()] ?? COLORS.muted;
}

export const STATE_VISUALS: Record<string, { short: string; color: string; glyph: string }> = {
  'Active (<12m)': { short: 'Active', color: COLORS.sage, glyph: '█' },
  'Dormant (>12m)': { short: 'Dormant', color: COLORS.slate, glyph: '▓' },
  'Factual 8-K Event': { short: '8-K Event', color: COLORS.cream, glyph: '▒' },
  'Merged / Acquired': { short: 'Acquired', color: COLORS.amber, glyph: '▓' },
  'Reorganized (Post-Ch. 11)': { short: 'Post-Ch11', color: COLORS.rose, glyph: '▒' },
  'Reversed / Unwound': { short: 'Reversed', color: COLORS.coral, glyph: '█' },
  'Wind-Down / Abandoned': { short: 'Wind-Down', color: COLORS.down, glyph: '█' }
};

export const ISSUER_STATUS_VISUALS: Record<
  string,
  { short: string; color: string; glyph: string }
> = {
  Active: { short: 'Active', color: COLORS.sage, glyph: '█' },
  'Acquired / Delisted': { short: 'Acquired', color: COLORS.amber, glyph: '▓' },
  'Delisted / Acquired': { short: 'Acquired', color: COLORS.amber, glyph: '▓' },
  'Active (Post-Ch. 11)': { short: 'Post-Ch11', color: COLORS.slate, glyph: '▒' },
  Delisted: { short: 'Delisted', color: COLORS.coral, glyph: '░' },
  'Bankrupt / Delisted': { short: 'Bankrupt', color: COLORS.down, glyph: '▓' }
};

export function filingFormColor(form: string): string {
  const upper = form.toUpperCase();
  if (upper.includes('8-K')) return COLORS.coral;
  if (upper.includes('10-K')) return COLORS.cream;
  if (upper.includes('10-Q')) return COLORS.slate;
  if (upper.includes('13D') || upper.includes('DEFM14A') || upper.includes('S-4')) {
    return COLORS.rose;
  }
  return COLORS.muted;
}
