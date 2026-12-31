import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildLoginUrl, generatePkcePair, safeEqualStrings } from '../src/auth.js';
import { clearCredentials, loadCredentials, normalizeBaseUrl, saveCredentials } from '../src/config.js';
import {
  buildAgentPrompt,
  buildPrecedentCard,
  buildPrecedentCaseCard,
  buildPrecedentCasePrompt,
  classifyMatchPredicates,
  cleanOptionalProse,
  formatCalendarDate,
  formatFeedMarkdown,
  formatFilingLinkLabel,
  formatFinancialDelta,
  formatFullDate,
  formatOsc8Link,
  fullKindLabel,
  truncate,
  wrapFullText,
  wrapText
} from '../src/format.js';
import type { WireFeedItem, WirePrecedent } from '../src/types.js';
import {
  computeListColumnWidths,
  formatListFormCell,
  LIST_FORM_COLUMN_WIDTH
} from '../src/ui/ListScreen.js';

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
    arc_id: 4242,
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
  assert.ok(casePrompt.includes('get_case_details(case_ids=[4242])'));
  assert.ok(casePrompt.includes('Rayonier Inc (RYN)'));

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

test('ListScreen form column renders SC 13D/A, DEFM14A, and S-4 without truncation across terminal widths', () => {
  assert.equal(LIST_FORM_COLUMN_WIDTH, 9);
  for (const terminalWidth of [70, 80, 120]) {
    const contentWidth = Math.max(52, terminalWidth - 4);
    const listWidth = contentWidth - 2;
    const cols = computeListColumnWidths(listWidth);
    assert.equal(cols.formW, 9);
    assert.equal(cols.fixedLeftW + cols.actionColW + 1 + cols.precColW, listWidth);
    assert.ok(cols.actionColW >= 18);

    for (const form of ['SC 13D/A', 'SC 13D', 'DEFM14A', 'S-4/A', 'S-4', '10-K', '10-Q', '8-K']) {
      const cell = formatListFormCell(form, cols.formW);
      assert.equal(cell.length, cols.formW);
      assert.equal(cell.trimEnd(), form);
      assert.equal(cell.includes('…'), false);
      assert.ok(cell.endsWith(' '));
    }
  }
});
