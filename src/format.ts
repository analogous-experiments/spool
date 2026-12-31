import { spawn } from 'node:child_process';
import { MCP_ENDPOINT_URL } from './config.js';
import type {
  TensionSlotKey,
  WireCohortSummary,
  WireFeedItem,
  WireFinancialDelta,
  WirePrecedent,
  WireTensionCardFields
} from './types.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export const FULL_KIND_LABELS: Record<string, string> = {
  initiative: 'Initiatives',
  capital_markets: 'Capital Markets',
  m_and_a: 'M&A',
  leadership_governance: 'Leadership',
  regulatory_legal: 'Regulatory',
  product_platform: 'Product',
  operational_event: 'Operations',
  partnership_distribution: 'Partnerships'
};

export function fullKindLabel(situationKind: string, fallback?: string): string {
  return FULL_KIND_LABELS[situationKind.toLowerCase()] ?? fallback ?? situationKind;
}

export function truncate(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (maxLen <= 1) return clean.slice(0, Math.max(0, maxLen));
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export type MatchPredicateRole = 'mechanism' | 'vehicle' | 'catalyst' | 'type' | 'objective';

export interface ClassifiedPredicate {
  role: MatchPredicateRole;
  label: string;
}

const MECHANISM_SET = new Set([
  'organic restructuring',
  'product diversification',
  'regulatory adaptation',
  'platform expansion',
  'market exit',
  'geographic expansion',
  'channel expansion',
  'product development',
  'partnership distribution',
  'product replatform',
  'vertical integration',
  'pricing strategy change'
]);

const VEHICLE_SET = new Set([
  'capital markets transaction',
  'operational rollout',
  'm&a transaction',
  'm and a transaction',
  'organizational restructuring',
  'leadership transition',
  'regulatory process',
  'asset transaction',
  'partnership agreement',
  'legal resolution'
]);

const CATALYST_SET = new Set([
  'demand shift',
  'cost pressure',
  'distress signal',
  'regulatory change',
  'leadership change',
  'competitive threat',
  'interest rate pressure',
  'acquisition trigger',
  'investor pressure',
  'capital constraint',
  'market decline',
  'technology shift',
  'monetization failure',
  'cybersecurity threat'
]);

const KIND_LABEL_SET = new Set(
  Object.values(FULL_KIND_LABELS).map((v) => v.toLowerCase())
);

export function normalizePredicateDisplay(raw: string): string {
  return raw
    .replace(/\bM And A\b/gi, 'M&A')
    .replace(/\bAi\b/g, 'AI')
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyMatchPredicates(matchBasis: string[] | undefined): ClassifiedPredicate[] {
  if (!matchBasis || matchBasis.length === 0) return [];
  const out: ClassifiedPredicate[] = [];
  for (const raw of matchBasis) {
    const label = normalizePredicateDisplay(raw);
    if (!label) continue;
    const key = label.toLowerCase();
    let role: MatchPredicateRole;
    if (MECHANISM_SET.has(key)) {
      role = 'mechanism';
    } else if (VEHICLE_SET.has(key)) {
      role = 'vehicle';
    } else if (CATALYST_SET.has(key)) {
      role = 'catalyst';
    } else if (KIND_LABEL_SET.has(key)) {
      role = 'type';
    } else {
      role = 'objective';
    }
    out.push({ role, label });
  }
  return out;
}

/** Wrap text completely across as many lines as needed with zero ellipsis truncation. */
export function wrapFullText(text: string, width: number): string[] {
  const safeWidth = Math.max(12, width);
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length <= safeWidth) {
        current = word;
      } else {
        let rest = word;
        while (rest.length > safeWidth) {
          lines.push(rest.slice(0, safeWidth));
          rest = rest.slice(safeWidth);
        }
        current = rest;
      }
      continue;
    }
    if (current.length + 1 + word.length <= safeWidth) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length <= safeWidth) {
        current = word;
      } else {
        let rest = word;
        while (rest.length > safeWidth) {
          lines.push(rest.slice(0, safeWidth));
          rest = rest.slice(safeWidth);
        }
        current = rest;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function wrapText(text: string, width: number, maxLines: number): string[] {
  const safeWidth = Math.max(12, width);
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word.length > safeWidth ? `${word.slice(0, safeWidth - 1)}…` : word;
      continue;
    }
    if (current.length + 1 + word.length <= safeWidth) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = truncate(`${lines[maxLines - 1]} ${word}`, safeWidth);
        return lines;
      }
      current = word.length > safeWidth ? `${word.slice(0, safeWidth - 1)}…` : word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  return iso.length >= 10 ? iso.slice(5, 10) : iso;
}

export function formatCalendarDate(iso: string): string {
  if (!iso || iso.length < 10) return iso || '—';
  const monthIdx = Number(iso.slice(5, 7)) - 1;
  const day = Number(iso.slice(8, 10));
  const mon = MONTHS[monthIdx];
  if (!mon || !Number.isInteger(day) || day < 1 || day > 31) {
    return iso.slice(5, 10);
  }
  return `${mon} ${String(day).padStart(2, '0')}`;
}

export function formatFullDate(iso: string): string {
  if (!iso || iso.length < 10) return iso || '—';
  const monthIdx = Number(iso.slice(5, 7)) - 1;
  const day = Number(iso.slice(8, 10));
  const year = iso.slice(0, 4);
  const mon = MONTHS[monthIdx];
  if (!mon || !Number.isInteger(day) || day < 1 || day > 31) {
    return iso.slice(0, 10);
  }
  return `${mon} ${String(day).padStart(2, '0')}, ${year}`;
}

export function cleanOptionalProse(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    /^(?:null|none|n\/?a|undefined|unknown(?:_[a-z0-9_]+)?|-+)$/i.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

export type TensionCardLabel = 'CONSTRAINT' | 'MOVE' | 'TRADEOFF' | 'TRAJECTORY';

export interface TensionCardRow {
  slot: TensionSlotKey;
  label: TensionCardLabel;
  text: string;
}

const TENSION_SLOT_DESCRIPTORS: ReadonlyArray<{
  slot: TensionSlotKey;
  field: keyof Pick<
    WireTensionCardFields,
    'tension_bind' | 'tension_lever' | 'tension_tradeoff' | 'tension_trajectory'
  >;
  label: TensionCardLabel;
}> = [
  { slot: 'bind', field: 'tension_bind', label: 'CONSTRAINT' },
  { slot: 'lever', field: 'tension_lever', label: 'MOVE' },
  { slot: 'tradeoff', field: 'tension_tradeoff', label: 'TRADEOFF' },
  { slot: 'trajectory', field: 'tension_trajectory', label: 'TRAJECTORY' }
];

/**
 * Extract populated case-breakdown slots in canonical order (`CONSTRAINT`, `MOVE`, `TRADEOFF`, `TRAJECTORY`).
 * Null, empty, or placeholder strings ("null", "None", "N/A", etc.) are cleanly omitted.
 */
export function extractTensionCardRows(
  source: WireTensionCardFields | null | undefined
): TensionCardRow[] {
  if (!source) return [];
  const rows: TensionCardRow[] = [];
  for (const desc of TENSION_SLOT_DESCRIPTORS) {
    const clean = cleanOptionalProse(source[desc.field]);
    if (clean) {
      rows.push({ slot: desc.slot, label: desc.label, text: clean });
    }
  }
  return rows;
}

export function hasTensionCard(source: WireTensionCardFields | null | undefined): boolean {
  return extractTensionCardRows(source).length > 0;
}

export function formatTensionCardText(
  source: WireTensionCardFields | null | undefined,
  width: number = 80
): string[] {
  const rows = extractTensionCardRows(source);
  if (rows.length === 0) return [];
  const labelW = Math.max(...rows.map((r) => r.label.length));
  const gutter = '  ';
  const prefixW = labelW + gutter.length;
  const valueW = Math.max(12, width - prefixW);
  const out: string[] = [];
  for (const row of rows) {
    const wrapped = wrapFullText(row.text, valueW);
    wrapped.forEach((line, idx) => {
      const prefix = idx === 0 ? `${row.label.padEnd(labelW)}${gutter}` : ' '.repeat(prefixW);
      out.push(`${prefix}${line}`);
    });
  }
  return out;
}

const COHORT_SCOPE_LABELS: Record<string, string> = {
  full_cohort: 'ALL MATCHED',
  matched_sample: 'RANKED SAMPLE',
  retrieved_sample: 'RANKED SAMPLE'
};

const EXPLICIT_SCOPE_LABEL_ALIASES: Record<string, string> = {
  'MATCHED SAMPLE': 'RANKED SAMPLE',
  'RETRIEVED SAMPLE': 'RANKED SAMPLE',
  'RANKED SAMPLE': 'RANKED SAMPLE',
  'COHORT SAMPLE': 'SAMPLE'
};

/**
 * Render an honest plain-English cohort-scope badge without misrepresenting a sample or unknown scope as ALL MATCHED.
 */
export function formatCohortScopeLabel(
  scope: string | null | undefined,
  explicitLabel?: string | null
): string {
  const normalized = cleanOptionalProse(scope)?.toLowerCase();
  if (normalized && COHORT_SCOPE_LABELS[normalized]) {
    return COHORT_SCOPE_LABELS[normalized]!;
  }
  const fallbackLabel = cleanOptionalProse(explicitLabel)?.toUpperCase();
  if (fallbackLabel && fallbackLabel !== 'FULL COHORT' && fallbackLabel !== 'ALL MATCHED') {
    return EXPLICIT_SCOPE_LABEL_ALIASES[fallbackLabel] ?? fallbackLabel;
  }
  return 'SAMPLE';
}

export function resolveCohortScope(
  item: WireFeedItem,
  precedent?: WirePrecedent
): string | undefined {
  return precedent?.cohort_scope ?? item.cohort_scope ?? item.cohort.cohort_scope;
}

export function isSafeHttpsUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Wrap a human-readable link label in a standard OSC 8 clickable terminal hyperlink.
 * Terminals without OSC 8 support render only the clean label (never a raw URL dump).
 */
export function formatOsc8Link(label: string, url: string | null | undefined): string {
  if (!isSafeHttpsUrl(url)) return label;
  const sanitized = url.trim().replace(/[\x00-\x1f\x7f]/g, '');
  return `\x1b]8;;${sanitized}\x07${label}\x1b]8;;\x07`;
}

export function formatFilingLinkLabel(form: string, filingDate: string): string {
  const datePart = formatCalendarDate(filingDate);
  return datePart !== '—' ? `SEC ${form} · ${datePart}` : `SEC ${form}`;
}

export function formatPrecedentLinkLabel(years: string | null): string {
  return years ? `EDGAR · ${years}` : 'EDGAR Filing';
}

export function formatCompactMoney(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'n/a';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(abs >= 1e10 ? 0 : 1)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatFinancialDelta(delta: WireFinancialDelta | null): string | null {
  if (!delta) return null;
  const parts: string[] = [];
  if (delta.pre_revenue !== null && delta.post_revenue !== null) {
    const pct =
      delta.revenue_delta_pct !== null
        ? ` (${delta.revenue_delta_pct >= 0 ? '+' : ''}${delta.revenue_delta_pct.toFixed(0)}%)`
        : '';
    parts.push(`Rev ${formatCompactMoney(delta.pre_revenue)}→${formatCompactMoney(delta.post_revenue)}${pct}`);
  }
  if (delta.pre_operating_income !== null && delta.post_operating_income !== null) {
    parts.push(
      `OI ${formatCompactMoney(delta.pre_operating_income)}→${formatCompactMoney(delta.post_operating_income)}`
    );
  } else if (delta.pre_fcf !== null && delta.post_fcf !== null) {
    parts.push(`FCF ${formatCompactMoney(delta.pre_fcf)}→${formatCompactMoney(delta.post_fcf)}`);
  }
  if (parts.length === 0) return null;
  return `${delta.basis_label} ${delta.post_window}: ${parts.join(' · ')}`;
}

export function formatDomainCounts(cohort: WireCohortSummary): string {
  const { outside_industry, direct_peer } = cohort.domain_counts;
  return `${outside_industry} Outside-Industry · ${direct_peer} Direct Peer`;
}

export function formatEpisodeStateCounts(counts: Record<string, number>): string {
  const entries = Object.entries(counts).filter(([, count]) => count > 0);
  if (entries.length === 0) return 'No matched historical arcs';
  entries.sort((a, b) => b[1] - a[1]);
  return entries.map(([state, count]) => `${count} ${state}`).join(' · ');
}

export function buildAgentPrompt(item: WireFeedItem): string {
  const symbol = item.ticker ? `${item.company} (${item.ticker})` : item.company;
  const items8k = item.eight_k_items.length > 0 ? ` [Items ${item.eight_k_items.join(', ')}]` : '';
  const objective = item.strategic_intent ? `Objective: ${item.strategic_intent}\n` : '';
  const urlLine = item.sec_url ? `Filing URL: ${item.sec_url}\n` : '';
  return [
    `Using the Slinky MCP server (${MCP_ENDPOINT_URL} — docs: https://slinky.so), analyze this SEC filing through cross-industry historical precedents:`,
    '',
    `Issuer: ${symbol}`,
    `Filing: ${item.form}${items8k} (${item.filing_date})`,
    `Type: ${fullKindLabel(item.situation_kind, item.type_label)}`,
    `${objective}Action: ${item.action}`,
    `${urlLine}`.trimEnd(),
    '',
    '1. Pull the full structural precedent cohort (outside-industry vs direct peers, including delisted/adverse outcomes).',
    '2. Compare unpooled FY vs standalone Q financial trajectories across the top precedents.',
    '3. Highlight statutory 8-K milestone risks and what separated durable executors from reversals.'
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function getPrecedentCaseId(
  prec: Pick<WirePrecedent, 'case_id' | 'arc_id'>
): number | null {
  return prec.case_id ?? prec.arc_id ?? null;
}

export function buildPrecedentCasePrompt(item: WireFeedItem, prec: WirePrecedent): string {
  const subject = item.ticker ? `${item.company} (${item.ticker})` : item.company;
  const precLabel = prec.ticker ? `${prec.company} (${prec.ticker})` : prec.company;
  const caseId = getPrecedentCaseId(prec);
  const caseIntro =
    caseId !== null
      ? `historical precedent case_id ${caseId} (${precLabel})`
      : `historical precedent ${precLabel}`;
  const stepOne =
    caseId !== null
      ? `1. Call get_case_details(case_ids=[${caseId}]) to pull the complete chronological SEC filing trail and full unpooled FY/Q financial windows.`
      : `1. Call search_precedents for ${precLabel} to pull the complete chronological SEC filing trail and full unpooled FY/Q financial windows.`;
  const basis = prec.match_basis?.length ? `Shared coordinates: ${prec.match_basis.join(' · ')}\n` : '';
  const summary = prec.summary ? `Precedent summary: ${prec.summary}\n` : '';
  const edgarLine = prec.edgar_url ? `Precedent EDGAR: ${prec.edgar_url}\n` : '';
  return [
    `Using the Slinky MCP server (${MCP_ENDPOINT_URL} — docs: https://slinky.so), inspect ${caseIntro} and compare it to ${subject}'s recent ${item.form} filing:`,
    '',
    `Subject Filing: ${subject} — ${item.form} (${item.filing_date}): ${item.action}`,
    `Precedent Case: ${precLabel} [${prec.issuer_status}] · ${prec.domain}${prec.sic_industry ? ` (${prec.sic_industry})` : ''} · ${prec.years ?? ''}`,
    `${basis}${summary}${edgarLine}`.trimEnd(),
    '',
    stepOne,
    `2. Explain what drove ${precLabel}'s trajectory (${prec.trajectory_and_milestones}) and which conditions transfer vs. differ for ${subject}.`,
    '3. Surface any statutory 8-K milestone risks or failure modes visible in this precedent.'
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function buildPrecedentCaseCard(item: WireFeedItem, prec: WirePrecedent): string {
  const subject = item.ticker ? `${item.company} (${item.ticker})` : item.company;
  const precLabel = prec.ticker ? `${prec.company} (${prec.ticker})` : prec.company;
  const lines: string[] = [
    `**Precedent for ${subject}:** ${precLabel} [${prec.issuer_status}] (${prec.years ?? '—'})`,
    `${prec.domain}${prec.sic_industry ? ` · ${prec.sic_industry}` : ''} · ${prec.trajectory_and_milestones}`
  ];
  if (prec.summary) lines.push(`Case: ${prec.summary}`);
  const delta = formatFinancialDelta(prec.financial_delta);
  if (delta) lines.push(`Financials: ${delta}`);
  for (const m of (prec.timeline ?? []).slice(0, 3)) {
    lines.push(`- ${formatFullDate(m.date)} (${m.form}): ${truncate(m.action, 140)}`);
  }
  if (prec.edgar_url) lines.push(`EDGAR: ${prec.edgar_url}`);
  lines.push('via Spool (https://slinky.so)');
  return lines.join('\n');
}

export function buildPrecedentCard(item: WireFeedItem): string {
  const symbol = item.ticker ? `${item.company} (${item.ticker})` : item.company;
  const items8k = item.eight_k_items.length > 0 ? ` · Items ${item.eight_k_items.join(', ')}` : '';
  const typeLabel = fullKindLabel(item.situation_kind, item.type_label);
  const matched = item.cohort.matched_cases || item.precedents.length;
  const { outside_industry, direct_peer } = item.cohort.domain_counts;

  const lines: string[] = [
    `**${symbol}** — ${item.form}${items8k} (${formatCalendarDate(item.filing_date)}) · ${typeLabel}`,
    item.action
  ];
  if (matched > 0) {
    lines.push(
      `Precedents: ${matched.toLocaleString('en-US')} matched (${outside_industry} outside-industry, ${direct_peer} direct peer in sample)`
    );
  }
  for (const p of item.precedents.slice(0, 3)) {
    const pName = p.ticker ? `${p.company} (${p.ticker})` : p.company;
    const delta = formatFinancialDelta(p.financial_delta);
    const parts = [
      `- ${pName} [${p.issuer_status}]`,
      p.sic_industry ? p.sic_industry : p.domain,
      p.trajectory_and_milestones
    ].filter(Boolean);
    if (delta) parts.push(delta);
    lines.push(parts.join(' · '));
  }
  if (item.sec_url) {
    lines.push(`Filing: ${item.sec_url}`);
  }
  lines.push('via Spool (https://slinky.so)');
  return lines.join('\n');
}

export function formatFeedMarkdown(items: WireFeedItem[]): string {
  const lines: string[] = [
    '# Spool — Recent SEC Filings & Historical Precedents',
    '',
    '| Date | Ticker | Form | Type | Disclosure | Precedents |',
    '| --- | --- | --- | --- | --- | ---: |'
  ];
  for (const item of items) {
    const sym = item.ticker ?? '—';
    const typeLabel = fullKindLabel(item.situation_kind, item.type_label);
    const action = truncate(item.action, 110).replace(/\|/g, '\\|');
    const matched = item.cohort.matched_cases || item.precedents.length;
    const precCell = matched > 0 ? matched.toLocaleString('en-US') : '—';
    const formCell = item.sec_url ? `[${item.form}](${item.sec_url})` : item.form;
    lines.push(
      `| ${formatCalendarDate(item.filing_date)} | ${sym} | ${formCell} | ${typeLabel} | ${action} | ${precCell} |`
    );
  }
  lines.push('', '*Powered by [Slinky](https://slinky.so)*');
  return lines.join('\n');
}

function tryClipboardCommand(cmd: string, args: string[], text: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
      child.stdin.write(text, 'utf8');
      child.stdin.end();
    } catch {
      resolve(false);
    }
  });
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (process.platform === 'win32') {
    return tryClipboardCommand('clip', [], text);
  }
  if (process.platform === 'darwin') {
    return tryClipboardCommand('pbcopy', [], text);
  }
  // Linux: prefer Wayland (`wl-copy`) when active, with X11 fallbacks (`xclip`, `xsel`).
  const candidates: Array<[string, string[]]> = process.env.WAYLAND_DISPLAY
    ? [
        ['wl-copy', []],
        ['xclip', ['-selection', 'clipboard']],
        ['xsel', ['--clipboard', '--input']]
      ]
    : [
        ['xclip', ['-selection', 'clipboard']],
        ['xsel', ['--clipboard', '--input']],
        ['wl-copy', []]
      ];
  for (const [cmd, args] of candidates) {
    if (await tryClipboardCommand(cmd, args, text)) {
      return true;
    }
  }
  return false;
}

export function openHttpsUrl(url: string | null): boolean {
  if (!isSafeHttpsUrl(url)) return false;
  try {
    if (process.platform === 'win32') {
      const child = spawn('rundll32', ['url.dll,FileProtocolHandler', url.trim()], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.unref();
      return true;
    }
    const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
    const child = spawn(opener, [url.trim()], { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  } catch {
    return false;
  }
}
