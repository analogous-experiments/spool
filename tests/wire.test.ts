import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import test from 'node:test';
import { render } from 'ink';
import React from 'react';
import { fetchWireFeed, WIRE_FEED_TIMEOUT_MS, WireApiError } from '../src/api.js';
import { buildLoginUrl, generatePkcePair, safeEqualStrings } from '../src/auth.js';
import { clearCredentials, loadCredentials, normalizeBaseUrl, saveCredentials } from '../src/config.js';
import {
  buildAgentPrompt,
  buildPrecedentCard,
  buildPrecedentCaseCard,
  buildPrecedentCasePrompt,
  classifyMatchPredicates,
  cleanOptionalProse,
  extractTensionCardRows,
  formatCalendarDate,
  formatCohortScopeLabel,
  formatFeedMarkdown,
  formatFilingLinkLabel,
  formatFinancialDelta,
  formatFullDate,
  formatOsc8Link,
  formatTensionCardText,
  fullKindLabel,
  getPrecedentCaseId,
  hasTensionCard,
  resolveCohortScope,
  truncate,
  wrapFullText,
  wrapText
} from '../src/format.js';
import type { WireFeedItem, WirePrecedent } from '../src/types.js';
import { COLORS, cohortScopeColor, TENSION_SLOT_STYLES } from '../src/ui/colors.js';
import { DetailScreen } from '../src/ui/DetailScreen.js';
import {
  computeListColumnWidths,
  formatListFormCell,
  LIST_FORM_COLUMN_WIDTH
} from '../src/ui/ListScreen.js';
import {
  buildIssuerStatusRulerLines,
  buildNeutralSpark,
  buildPrecedentWindowTableLines,
  buildProportionalTimelineStrip
} from '../src/ui/primitives.js';
import { PrecedentScreen } from '../src/ui/PrecedentScreen.js';

function stripAnsi(input: string): string {
  return input
    .replace(/\x1b\]8;;[^\x07]*\x07/g, '')
    .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
}

async function renderInkFrame(
  element: React.ReactElement,
  columns: number = 100,
  rows: number = 44
): Promise<string> {
  const chunks: string[] = [];
  const stdout = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString('utf8'));
      callback();
    }
  }) as Writable & { columns: number; rows: number; isTTY: boolean };
  stdout.columns = columns;
  stdout.rows = rows;
  stdout.isTTY = false;

  const stdin = new PassThrough() as PassThrough & {
    isTTY: boolean;
    setRawMode: (mode: boolean) => void;
    ref: () => void;
    unref: () => void;
  };
  stdin.isTTY = false;
  stdin.setRawMode = () => {};
  stdin.ref = () => {};
  stdin.unref = () => {};

  const instance = render(element, {
    stdout: stdout as unknown as NodeJS.WriteStream,
    stdin: stdin as unknown as NodeJS.ReadStream,
    patchConsole: false,
    debug: true,
    exitOnCtrlC: false
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, 25));
    return stripAnsi(chunks.join(''));
  } finally {
    instance.unmount();
    stdin.end();
  }
}

test('normalizeBaseUrl allows HTTPS and loopback HTTP only', () => {
  assert.equal(normalizeBaseUrl('https://mcp.slinky.so/', 'https://mcp.slinky.so'), 'https://mcp.slinky.so');
  assert.equal(normalizeBaseUrl('http://127.0.0.1:8001/', 'https://mcp.slinky.so'), 'http://127.0.0.1:8001');
  assert.equal(normalizeBaseUrl('http://localhost:5173', 'https://slinky.so'), 'http://localhost:5173');
  assert.throws(() => normalizeBaseUrl('http://mcp.slinky.so', 'https://mcp.slinky.so'));
});

test('PKCE S256 generation and Spool login URL construction', () => {
  const { codeVerifier, codeChallenge, state } = generatePkcePair();
  const expected = createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  assert.equal(codeChallenge, expected);
  assert.ok(state.length >= 24);
  assert.equal(safeEqualStrings(state, state), true);
  assert.equal(safeEqualStrings(state, `${state}x`), false);

  const loginUrl = buildLoginUrl({
    webBaseUrl: 'https://slinky.so',
    redirectUri: 'http://127.0.0.1:54321/callback',
    codeChallenge,
    state
  });
  const parsed = new URL(loginUrl);
  assert.equal(parsed.pathname, '/wire/auth');
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(parsed.searchParams.get('client_name'), 'Spool');
  assert.equal(parsed.searchParams.get('redirect_uri'), 'http://127.0.0.1:54321/callback');
});

test('OSC 8 formatted hyperlinks and calendar/category formatting', () => {
  assert.equal(formatCalendarDate('2026-12-23'), 'Dec 23');
  assert.equal(formatFilingLinkLabel('8-K', '2026-12-23'), 'SEC 8-K · Dec 23');
  assert.equal(fullKindLabel('capital_markets'), 'Capital Markets');
  assert.equal(fullKindLabel('initiative'), 'Initiatives');

  const link = formatOsc8Link('SEC 8-K · Dec 23', 'https://www.sec.gov/Archives/edgar/data/1/doc.htm');
  assert.equal(link, '\x1b]8;;https://www.sec.gov/Archives/edgar/data/1/doc.htm\x07SEC 8-K · Dec 23\x1b]8;;\x07');
  // Reject non-HTTPS schemes cleanly
  assert.equal(formatOsc8Link('Label', 'javascript:alert(1)'), 'Label');
  assert.equal(formatOsc8Link('Label', 'http://evil.example/doc'), 'Label');
});

test('formatFinancialDelta and buildAgentPrompt preserve unpooled basis and MCP pointer', () => {
  const formatted = formatFinancialDelta({
    period_basis: 'annual_fy',
    basis_label: 'FY',
    post_window: 'post',
    pre_revenue: 100_000_000,
    post_revenue: 150_000_000,
    revenue_delta_pct: 50,
    pre_operating_income: -10_000_000,
    post_operating_income: 5_000_000,
    pre_fcf: null,
    post_fcf: null
  });
  assert.equal(formatted, 'FY post: Rev $100M→$150M (+50%) · OI -$10M→$5.0M');

  const item: WireFeedItem = {
    id: '1',
    filing_date: '2026-12-22',
    ticker: 'NVDA',
    company: 'Nvidia Corp',
    form: '8-K',
    eight_k_items: ['1.01'],
    situation_kind: 'partnership_distribution',
    type_label: 'Partnerships',
    strategic_intent: 'Ecosystem Expansion',
    action: 'Signed sovereign AI compute partnership.',
    motivation: null,
    expected_outcome: 'Broader adoption.',
    sec_url: 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000001/nvda.htm',
    accession_number: '0001045810-26-000001',
    pulse: '14 x-ind',
    cohort: {
      cohort_scope: 'full_cohort',
      cohort_scope_label: 'FULL COHORT',
      matched_cases: 14,
      domain_counts: { outside_industry: 14, direct_peer: 0, unknown: 0 },
      episode_state_counts: { 'Wind-Down / Abandoned': 5 }
    },
    precedents: []
  };

  const prompt = buildAgentPrompt(item);
  assert.ok(prompt.includes('https://mcp.slinky.so/mcp'));
  assert.ok(prompt.includes('https://slinky.so'));
  assert.ok(prompt.includes('Nvidia Corp (NVDA)'));
  assert.ok(prompt.includes('Items 1.01'));

  const card = buildPrecedentCard(item);
  assert.ok(card.includes('Nvidia Corp (NVDA)'));
  assert.ok(card.includes('14 matched'));
  assert.ok(card.includes('via Spool (https://slinky.so)'));

  const md = formatFeedMarkdown([item]);
  assert.ok(md.includes('| Date | Ticker | Form | Type | Disclosure | Precedents |'));
  assert.ok(md.includes('| Dec 22 | NVDA | [8-K]('));

  assert.equal(cleanOptionalProse('null'), null);
  assert.equal(cleanOptionalProse('N/A'), null);
  assert.equal(cleanOptionalProse('Real motivation'), 'Real motivation');
  assert.equal(formatFullDate('2025-12-18'), 'Dec 18, 2025');

  const prec: WirePrecedent = {
    case_id: 4242,
    company: 'Rayonier Inc',
    ticker: 'RYN',
    issuer_status: 'Active',
    sic_industry: 'Real Estate Investment Trusts',
    domain: 'Outside-Industry',
    years: '2025–2026',
    summary: 'Timberland portfolio refinancing & M&A disposition',
    match_basis: ['Initiatives', 'Financial Flexibility'],
    situation_count: 3,
    episode_state: 'Active (<12m)',
    trajectory_and_milestones: 'Defensive → Expansion (inflected)',
    financial_delta: null,
    timeline: [
      {
        date: '2025-05-01',
        form: '8-K',
        eight_k_items: ['2.01'],
        action: 'Completed strategic timberland divestiture.',
        motivation: null,
        expected_outcome: null,
        sec_url: 'https://www.sec.gov/Archives/edgar/data/1/doc.htm'
      }
    ],
    edgar_url: 'https://www.sec.gov/Archives/edgar/data/1/doc.htm'
  };
  const casePrompt = buildPrecedentCasePrompt(item, prec);
  assert.ok(casePrompt.includes('case_id 4242'));
  assert.ok(casePrompt.includes('get_case_details(case_ids=[4242])'));
  assert.ok(casePrompt.includes('Rayonier Inc (RYN)'));

  // Transitional compatibility: legacy feeds emitting arc_id still work, while case_id takes precedence.
  const legacyPrec: WirePrecedent = { ...prec, case_id: undefined, arc_id: 9001 };
  assert.equal(getPrecedentCaseId(legacyPrec), 9001);
  assert.ok(buildPrecedentCasePrompt(item, legacyPrec).includes('get_case_details(case_ids=[9001])'));
  assert.equal(getPrecedentCaseId({ case_id: 4242, arc_id: 9001 }), 4242);
  const missingIdPrec: WirePrecedent = { ...prec, case_id: undefined, arc_id: undefined };
  const missingIdPrompt = buildPrecedentCasePrompt(item, missingIdPrec);
  assert.ok(!missingIdPrompt.includes('undefined'));
  assert.ok(missingIdPrompt.includes('search_precedents for Rayonier Inc (RYN)'));

  const caseCard = buildPrecedentCaseCard(item, prec);
  assert.ok(caseCard.includes('Precedent for Nvidia Corp (NVDA)'));
  assert.ok(caseCard.includes('Dec 01, 2025') || caseCard.includes('May 01, 2025'));
});

test('wrapText, wrapFullText, truncate, and classifyMatchPredicates work cleanly', () => {
  assert.equal(truncate('abcdefghij', 6), 'abcde…');
  const wrapped = wrapText('one two three four five six seven eight nine', 12, 2);
  assert.equal(wrapped.length, 2);
  assert.ok((wrapped[1] ?? '').endsWith('…'));

  const full = wrapFullText('one two three four five six seven eight nine', 12);
  assert.ok(full.length >= 4);
  assert.equal(full.join(' '), 'one two three four five six seven eight nine');

  const preds = classifyMatchPredicates([
    'Platform Expansion',
    'M And A Transaction',
    'Acquisition Trigger'
  ]);
  assert.deepEqual(preds, [
    { role: 'mechanism', label: 'Platform Expansion' },
    { role: 'vehicle', label: 'M&A Transaction' },
    { role: 'catalyst', label: 'Acquisition Trigger' }
  ]);
});

test('credential store round-trips and rejects malformed tokens', () => {
  const dir = mkdtempSync(join(tmpdir(), 'spool-test-'));
  const credPath = join(dir, 'credentials.json');
  try {
    assert.equal(loadCredentials(credPath), null);
    saveCredentials(
      {
        access_token: 'slw_' + 'a'.repeat(40),
        token_type: 'bearer',
        scope: 'wire:read',
        policy_id: 'wire_global_v1',
        expires_at: '2027-01-27T00:00:00Z',
        api_base_url: 'https://mcp.slinky.so',
        user_email: 'analyst@firm.com',
        user_tier: 'free'
      },
      credPath
    );
    const loaded = loadCredentials(credPath);
    assert.equal(loaded?.user_email, 'analyst@firm.com');
    assert.equal(loaded?.scope, 'wire:read');
    clearCredentials(credPath);
    assert.equal(loadCredentials(credPath), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ListScreen drops misleading precedent count column and preserves SC 13D/A, DEFM14A, and S-4 form widths', () => {
  assert.equal(LIST_FORM_COLUMN_WIDTH, 9);
  for (const terminalWidth of [70, 80, 120]) {
    const contentWidth = Math.max(52, terminalWidth - 4);
    const listWidth = contentWidth - 2;
    const cols = computeListColumnWidths(listWidth);
    assert.equal(cols.formW, 9);
    assert.equal(cols.fixedLeftW + cols.actionColW, listWidth);
    assert.ok(cols.actionColW >= 24);

    for (const form of ['SC 13D/A', 'SC 13D', 'DEFM14A', 'S-4/A', 'S-4', '10-K', '10-Q', '8-K']) {
      const cell = formatListFormCell(form, cols.formW);
      assert.equal(cell.length, cols.formW);
      assert.equal(cell.trimEnd(), form);
      assert.equal(cell.includes('…'), false);
      assert.ok(cell.endsWith(' '));
    }
  }
});

function makeWireV2Fixture(overrides: Partial<WireFeedItem> = {}): {
  item: WireFeedItem;
  precedent: WirePrecedent;
} {
  const precedent: WirePrecedent = {
    arc_id: 9001,
    wire_schema_version: 'wire_v2',
    company: 'Heartland Freight Corp',
    ticker: 'HLFC',
    issuer_status: 'Active',
    sic_industry: 'Trucking & Courier Services',
    domain: 'Outside-Industry',
    years: '2024–2026',
    tension_bind: 'Fixed fleet lease overhang amid freight spot-rate downturn.',
    tension_lever: 'Sale-leaseback refinancing paired with regional hub consolidation.',
    tension_tradeoff: 'Higher recurring lease expense traded for immediate debt covenant headroom.',
    tension_trajectory: 'Stabilized liquidity through Q4 2025 before modest margin recovery.',
    has_tension_bind: true,
    has_tension_tradeoff: true,
    cohort_scope: 'matched_sample',
    summary: 'Legacy summary fallback text.',
    match_basis: ['Organic Restructuring', 'Capital Markets Transaction', 'Cost Pressure'],
    situation_count: 4,
    episode_state: 'Active (<12m)',
    trajectory_and_milestones: 'Defensive -> Stabilization',
    financial_delta: null,
    timeline: [],
    edgar_url: 'https://www.sec.gov/Archives/edgar/data/9001/doc.htm'
  };

  const item: WireFeedItem = {
    id: 'wire-v2-1',
    wire_schema_version: 'wire_v2',
    filing_date: '2026-12-28',
    ticker: 'ACME',
    company: 'Acme Industrial Inc',
    form: '8-K',
    eight_k_items: ['1.01', '2.03'],
    situation_kind: 'capital_markets',
    type_label: 'Capital Markets',
    strategic_intent: 'Balance Sheet Resilience',
    action: 'Closed $450M senior secured refinancing facility.',
    motivation: 'Address 2027 maturity wall.',
    expected_outcome: 'Lower near-term default risk.',
    sec_url: 'https://www.sec.gov/Archives/edgar/data/1234/acme.htm',
    accession_number: '0001234-26-000012',
    pulse: '24 x-ind',
    tension_bind: 'Near-term 2027 debt maturity wall under tighter EBITDA covenants.',
    tension_lever: 'Extended term loan and pledged core plant collateral.',
    tension_tradeoff: '225 bps higher coupon and tighter capital expenditure cap.',
    tension_trajectory: 'Runway extended 36 months with quarterly deleveraging milestones.',
    has_tension_bind: true,
    has_tension_tradeoff: true,
    cohort_scope: 'matched_sample',
    cohort: {
      cohort_scope: 'matched_sample',
      cohort_scope_label: 'MATCHED SAMPLE',
      matched_cases: 24,
      sampled_cases: 12,
      domain_counts: { outside_industry: 18, direct_peer: 6, unknown: 0 },
      episode_state_counts: { 'Active (<12m)': 14, 'Wind-Down / Abandoned': 10 }
    },
    precedents: [precedent],
    ...overrides
  };
  return { item, precedent };
}

test('plain-English case breakdown helpers handle full, partial, placeholder, and empty cards cleanly', () => {
  const { item } = makeWireV2Fixture();
  assert.equal(hasTensionCard(item), true);
  assert.deepEqual(
    extractTensionCardRows(item).map((r) => r.label),
    ['CONSTRAINT', 'MOVE', 'TRADEOFF', 'TRAJECTORY']
  );

  const fullLines = formatTensionCardText(item, 68);
  const fullJoined = fullLines.join('\n');
  assert.ok(fullJoined.includes('CONSTRAINT'));
  assert.ok(fullJoined.includes('MOVE'));
  assert.ok(fullJoined.includes('TRADEOFF'));
  assert.ok(fullJoined.includes('TRAJECTORY'));
  assert.equal(fullJoined.includes('BIND'), false);
  assert.equal(fullJoined.includes('LEVER'), false);
  assert.ok(fullJoined.includes('Near-term 2027 debt maturity wall'));

  // Distinct palette tokens for all 4 slots
  const bgs = new Set(Object.values(TENSION_SLOT_STYLES).map((s) => s.bg));
  assert.equal(bgs.size, 4);

  // Partial breakdown: null & placeholder strings omitted cleanly
  const partial = {
    wire_schema_version: 'wire_v2',
    tension_bind: null,
    tension_lever: 'Amended credit facility maturity by 12 months.',
    tension_tradeoff: 'None',
    tension_trajectory: 'Active (<12m)',
    has_tension_bind: false,
    has_tension_tradeoff: false
  };
  assert.equal(hasTensionCard(partial), true);
  const partialRows = extractTensionCardRows(partial);
  assert.deepEqual(
    partialRows.map((r) => r.label),
    ['MOVE', 'TRAJECTORY']
  );
  const partialJoined = formatTensionCardText(partial, 72).join('\n');
  assert.equal(partialJoined.includes('CONSTRAINT'), false);
  assert.equal(partialJoined.includes('TRADEOFF'), false);
  assert.equal(/\b(null|none|n\/a)\b/i.test(partialJoined), false);

  // All slots null/placeholder -> empty array for graceful fallback
  const empty = {
    tension_bind: null,
    tension_lever: '   ',
    tension_tradeoff: 'N/A',
    tension_trajectory: 'null'
  };
  assert.equal(hasTensionCard(empty), false);
  assert.deepEqual(extractTensionCardRows(empty), []);
  assert.deepEqual(formatTensionCardText(empty, 72), []);
});

test('cohort_scope formatting and colors honestly label ALL MATCHED vs RANKED SAMPLE', () => {
  assert.equal(formatCohortScopeLabel('full_cohort'), 'ALL MATCHED');
  assert.equal(formatCohortScopeLabel('matched_sample'), 'RANKED SAMPLE');
  assert.equal(formatCohortScopeLabel('retrieved_sample'), 'RANKED SAMPLE');
  // Unknown / unrecognized scope must NEVER misrepresent itself as ALL MATCHED / FULL COHORT
  assert.equal(formatCohortScopeLabel('partial_window', 'FULL COHORT'), 'SAMPLE');
  assert.equal(formatCohortScopeLabel('partial_window', 'ALL MATCHED'), 'SAMPLE');
  assert.equal(formatCohortScopeLabel(undefined, undefined), 'SAMPLE');
  assert.equal(formatCohortScopeLabel(undefined, 'MATCHED SAMPLE'), 'RANKED SAMPLE');

  assert.equal(cohortScopeColor('full_cohort'), COLORS.sage);
  assert.equal(cohortScopeColor('matched_sample'), COLORS.cream);
  assert.equal(cohortScopeColor('retrieved_sample'), COLORS.cream);
  assert.equal(cohortScopeColor('partial_window'), COLORS.muted);

  const { item, precedent } = makeWireV2Fixture({ cohort_scope: 'full_cohort' });
  assert.equal(resolveCohortScope(item), 'full_cohort');
  assert.equal(resolveCohortScope(item, precedent), 'matched_sample');
  assert.equal(resolveCohortScope(item, { ...precedent, cohort_scope: undefined }), 'full_cohort');
});

test('DetailScreen and PrecedentScreen lead with primary-source disclosures, real issuer_status ruler, neutral visuals, and hide cards/v3 pills', async () => {
  const internalJargonRe =
    /\b(TENSION CARD|CASE BREAKDOWN|WIRE V2|WIRE_V2|WIRE_V1|UNPOOLED|BIND|LEVER|CONSTRAINT|MOVE|TRADEOFF|TRAJECTORY|STRUCTURAL PREDICATES|MATCHED SAMPLE|MATCHED ON|MECHANISM|VEHICLE|CATALYST)\b/i;

  // 1. Primary-source disclosure + real archive_bucket issuer_status ruler + concise precedent summaries (no cards, no v3 pills)
  const fullV2 = makeWireV2Fixture({
    archive_bucket: {
      basis_label: 'Organic Restructuring',
      total_arcs: 14434,
      issuer_status_counts: {
        Active: 9063,
        'Acquired / Delisted': 2831,
        'Delisted / Acquired': 334,
        Delisted: 791,
        'Bankrupt / Delisted': 1054,
        'Active (Post-Ch. 11)': 361
      }
    }
  });
  const detailWithBucket = await renderInkFrame(
    React.createElement(DetailScreen, {
      item: fullV2.item,
      index: 0,
      total: 1,
      selectedPrecedentIndex: 0,
      width: 100,
      height: 52
    }),
    100,
    52
  );
  assert.ok(detailWithBucket.includes('ACTION: Closed $450M senior secured refinancing facility.'));
  assert.ok(detailWithBucket.includes('MOTIVATION: Address 2027 maturity wall.'));
  assert.ok(detailWithBucket.includes('EXPECTED OUTCOME: Lower near-term default risk.'));
  assert.equal(detailWithBucket.includes('FILING DISCLOSURE'), false, 'Primary disclosure should render once at top');
  assert.ok(detailWithBucket.includes('ARCHIVE CATEGORY · ORGANIC RESTRUCTURING'));
  assert.ok(detailWithBucket.includes('14,434 CASES'));
  assert.ok(detailWithBucket.includes('0%'));
  assert.ok(detailWithBucket.includes('25%'));
  assert.ok(detailWithBucket.includes('50%'));
  assert.ok(detailWithBucket.includes('75%'));
  assert.ok(detailWithBucket.includes('100%'));
  assert.ok(detailWithBucket.includes('██ Active 63% (9,063)'));
  assert.ok(detailWithBucket.includes('▓▓ Acquired 22% (3,165)'));
  assert.equal(detailWithBucket.includes('●'), false, 'Expected bar-matched glyphs instead of floating ● dots');
  assert.ok(detailWithBucket.includes('COMPANY-WIDE WINDOW CONTEXT'));
  assert.ok(detailWithBucket.includes('CLOSEST PRECEDENTS'));
  assert.ok(detailWithBucket.includes('Legacy summary fallback text.'));
  assert.ok(detailWithBucket.includes('Defensive -> Stabilization'));
  assert.equal(detailWithBucket.includes('Fixed fleet lease overhang'), false, 'Internal card text must not render on DetailScreen');
  assert.equal(detailWithBucket.includes('Near-term 2027 debt maturity wall'), false, 'Internal card text must not render on DetailScreen');
  assert.equal(detailWithBucket.includes('BASIS:'), false);
  assert.equal(internalJargonRe.test(detailWithBucket), false);
  assert.equal(/\b(null|none|n\/a)\b/i.test(detailWithBucket), false);

  // 1b. Without archive_bucket, DetailScreen must NOT draw a fake percentage ruler over 12 reranked matches
  const noBucketV2 = makeWireV2Fixture({ archive_bucket: null });
  const detailNoBucket = await renderInkFrame(
    React.createElement(DetailScreen, {
      item: noBucketV2.item,
      index: 0,
      total: 1,
      selectedPrecedentIndex: 0,
      width: 100,
      height: 44
    })
  );
  assert.equal(detailNoBucket.includes('ARCHIVE CATEGORY'), false);
  assert.equal(detailNoBucket.includes('0%'), false);
  assert.equal(detailNoBucket.includes('●'), false);
  assert.ok(detailNoBucket.includes('CLOSEST PRECEDENTS'));

  const precWithFin: WirePrecedent = {
    ...fullV2.precedent,
    financial_table: {
      period_basis: 'annual_fy',
      basis_label: 'FY',
      revenue_delta_pct: 12,
      pre: {
        period_label: 'FY24',
        revenue: 400_000_000,
        operating_income: 20_000_000,
        operating_margin_pct: 5,
        fcf: 18_000_000,
        cash: 50_000_000,
        debt: 300_000_000
      },
      during: {
        period_label: 'FY25',
        revenue: 420_000_000,
        operating_income: 24_000_000,
        operating_margin_pct: 5.7,
        fcf: 21_000_000,
        cash: 65_000_000,
        debt: 270_000_000
      },
      post: {
        period_label: 'FY26',
        revenue: 448_000_000,
        operating_income: 28_000_000,
        operating_margin_pct: 6.25,
        fcf: 25_000_000,
        cash: 85_000_000,
        debt: 240_000_000
      }
    },
    timeline: [
      {
        date: '2024-06-10',
        form: '8-K',
        eight_k_items: ['1.01'],
        action: 'Signed fleet sale-leaseback agreement.',
        motivation: null,
        expected_outcome: null,
        sec_url: 'https://www.sec.gov/Archives/edgar/data/9001/1.htm'
      },
      {
        date: '2026-03-12',
        form: '10-K',
        eight_k_items: [],
        action: 'Completed regional hub consolidation.',
        motivation: null,
        expected_outcome: null,
        sec_url: 'https://www.sec.gov/Archives/edgar/data/9001/2.htm'
      }
    ]
  };
  const precV2 = await renderInkFrame(
    React.createElement(PrecedentScreen, {
      item: fullV2.item,
      precedent: precWithFin,
      precedentIndex: 0,
      precedentTotal: 1,
      scrollOffset: 0,
      width: 100,
      height: 52
    }),
    100,
    52
  );
  assert.ok(precV2.includes('MATCHED TO ACME (8-K)'));
  assert.ok(precV2.includes('CASE: Legacy summary fallback text.'));
  assert.ok(precV2.includes('PATH: Defensive -> Stabilization'));
  assert.equal(precV2.includes('Fixed fleet lease overhang'), false, 'Internal card text must not render on PrecedentScreen');
  assert.ok(precV2.includes('FINANCIALS'));
  assert.ok(precV2.includes('FY · COMPANY-WIDE'));
  assert.equal(precV2.includes('SHAPE'), false, 'Fused block spark column should stay removed for legibility');
  assert.ok(precV2.includes('CHANGE'));
  assert.ok(precV2.includes('+$48M (+12%)'));
  assert.ok(precV2.includes('+$8.0M'));
  assert.ok(precV2.includes('+1.3pp'));
  assert.ok(precV2.includes('+$7.0M'));
  assert.ok(precV2.includes('+$35M'));
  assert.ok(precV2.includes('-$60M'));
  assert.ok(precV2.includes('Op. Margin'));
  assert.ok(precV2.includes('Cash'));
  assert.ok(precV2.includes('Debt'));
  assert.ok(precV2.includes('1.8Y SPAN'));
  assert.ok(precV2.includes('┼'));
  assert.ok(precV2.includes('│ Signed fleet sale-leaseback'));
  assert.equal(precV2.includes('●'), false, 'Expected ┼ ticks and │ gutter instead of ● dots');
  assert.equal(precV2.includes('BASIS:'), false);
  assert.equal(internalJargonRe.test(precV2), false);
  assert.equal(/\b(null|none|n\/a)\b/i.test(precV2), false);

  // Verify negative-loss rows render clean signed dollar deltas with no fused block blobs
  const negPrec: WirePrecedent = {
    ...precWithFin,
    financial_table: {
      period_basis: 'annual_fy',
      basis_label: 'FY',
      revenue_delta_pct: null,
      pre: { period_label: 'FY16', revenue: null, operating_income: -2_100_000, operating_margin_pct: null, fcf: -199_000, cash: null, debt: null },
      during: { period_label: 'FY23', revenue: null, operating_income: -4_500_000, operating_margin_pct: null, fcf: -3_000_000, cash: null, debt: null },
      post: { period_label: 'FY25', revenue: null, operating_income: -3_000_000, operating_margin_pct: null, fcf: null, cash: 2_300_000, debt: null }
    }
  };
  const precNeg = await renderInkFrame(
    React.createElement(PrecedentScreen, {
      item: fullV2.item,
      precedent: negPrec,
      precedentIndex: 0,
      precedentTotal: 1,
      scrollOffset: 0,
      width: 100,
      height: 44
    })
  );
  assert.ok(precNeg.includes('-$900K'));
  assert.ok(precNeg.includes('-$2.8M'));
  assert.equal(/[▁▂▃▄▅▆▇█]/.test(precNeg.slice(precNeg.indexOf('FINANCIALS'), precNeg.indexOf('FILING TIMELINE'))), false);

  // Unit assertions on helper edge cases
  assert.equal(buildNeutralSpark([10, 20, 30]), '▁▅█');
  assert.equal(buildNeutralSpark([10, null]), '');
  assert.equal(buildIssuerStatusRulerLines({}, 80).length, 0);
  assert.equal(buildPrecedentWindowTableLines([], 0, 80).length, 0);
  assert.equal(buildProportionalTimelineStrip(precWithFin.timeline!.slice(0, 1), 80).lines.length, 0);

  // Long ARCHIVE CATEGORY rule must stay strictly on 1 line (never wrap mid-phrase)
  const longBucketItem = makeWireV2Fixture({
    archive_bucket: {
      basis_label: 'Platform Expansion · Capital Markets Transaction · Distress Signal',
      total_arcs: 100,
      issuer_status_counts: { Active: 72, Delisted: 28 }
    }
  });
  const longBucketFrame = await renderInkFrame(
    React.createElement(DetailScreen, {
      item: longBucketItem.item,
      index: 0,
      total: 1,
      selectedPrecedentIndex: 0,
      width: 100,
      height: 44
    })
  );
  const archiveLine = longBucketFrame.split('\n').find((l) => l.includes('ARCHIVE CATEGORY'));
  assert.ok(archiveLine && archiveLine.includes('100 CASES'), 'Long SectionRule must keep rightTag on the same single line');
  assert.equal(longBucketFrame.includes('\n│   SIGNAL'), false);

  // 2. Legacy item without tension_* fields must STILL suppress v3 predicate pills
  const v1Prec: WirePrecedent = {
    arc_id: 777,
    company: 'Legacy Peer Inc',
    ticker: 'LGY',
    issuer_status: 'Delisted',
    sic_industry: 'Industrial Machinery',
    domain: 'Direct Peer',
    years: '2021–2023',
    summary: 'Legacy refinancing cycle followed by restructuring.',
    match_basis: ['Organic Restructuring', 'M And A Transaction'],
    situation_count: 2,
    episode_state: 'Wind-Down / Abandoned',
    trajectory_and_milestones: 'Defensive -> Reversal',
    financial_delta: null,
    timeline: [],
    edgar_url: null
  };
  const v1Item: WireFeedItem = {
    id: 'wire-v1-1',
    filing_date: '2026-12-20',
    ticker: 'OLD',
    company: 'Old Co',
    form: '10-Q',
    eight_k_items: [],
    situation_kind: 'operational_event',
    type_label: 'Operations',
    strategic_intent: null,
    action: 'Reported covenant waiver amendment.',
    motivation: null,
    expected_outcome: null,
    sec_url: null,
    accession_number: null,
    pulse: '8 peer',
    cohort: {
      cohort_scope: 'full_cohort',
      cohort_scope_label: 'FULL COHORT',
      matched_cases: 8,
      domain_counts: { outside_industry: 2, direct_peer: 6, unknown: 0 },
      episode_state_counts: { 'Wind-Down / Abandoned': 8 }
    },
    precedents: [v1Prec]
  };

  const detailV1 = await renderInkFrame(
    React.createElement(DetailScreen, {
      item: v1Item,
      index: 0,
      total: 1,
      selectedPrecedentIndex: 0,
      width: 100,
      height: 44
    })
  );
  assert.ok(detailV1.includes('ALL MATCHED'));
  assert.ok(detailV1.includes('Legacy refinancing cycle followed by restructuring.'));
  assert.equal(detailV1.includes('Organic Restructuring'), false, 'v3 predicate pills must stay hidden');
  assert.equal(internalJargonRe.test(detailV1), false);

  const precV1 = await renderInkFrame(
    React.createElement(PrecedentScreen, {
      item: v1Item,
      precedent: v1Prec,
      precedentIndex: 0,
      precedentTotal: 1,
      scrollOffset: 0,
      width: 100,
      height: 44
    })
  );
  assert.ok(precV1.includes('MATCHED TO OLD (10-Q)'));
  assert.ok(precV1.includes('ALL MATCHED'));
  assert.ok(precV1.includes('CASE: Legacy refinancing cycle followed by restructuring.'));
  assert.ok(precV1.includes('PATH: Defensive -> Reversal'));
  assert.equal(precV1.includes('Organic Restructuring'), false, 'v3 predicate pills must stay hidden');
  assert.equal(internalJargonRe.test(precV1), false);
});

test('fetchWireFeed timeout accommodates cold cache rebuilds and formats timeout errors cleanly', async () => {
  assert.ok(WIRE_FEED_TIMEOUT_MS >= 60_000, `Expected WIRE_FEED_TIMEOUT_MS >= 60000, got ${WIRE_FEED_TIMEOUT_MS}`);

  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => {
      const err = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      throw err;
    }) as typeof fetch;

    await assert.rejects(
      () => fetchWireFeed(null, { apiBaseUrl: 'https://mcp.slinky.so', timeoutMs: 65_000 }),
      (err: unknown) => {
        assert.ok(err instanceof WireApiError);
        assert.equal(err.code, 'timeout');
        assert.ok(err.message.includes('65s'));
        assert.ok(err.message.toLowerCase().includes('retry'));
        return true;
      }
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
