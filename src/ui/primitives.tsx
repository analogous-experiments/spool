import React from 'react';
import { Box, Text } from 'ink';
import {
  extractTensionCardRows,
  formatCompactMoney,
  truncate,
  wrapFullText,
  wrapText
} from '../format.js';
import type {
  WireCohortSummary,
  WireFinancialDelta,
  WirePrecedent,
  WirePrecedentMilestone,
  WireTensionCardFields
} from '../types.js';
import {
  COLORS,
  filingFormColor,
  ISSUER_STATUS_VISUALS,
  issuerStatusStyle,
  STATE_VISUALS,
  TENSION_SLOT_STYLES
} from './colors.js';

interface TitledPanelProps {
  title: string;
  subtitle?: string;
  width: number;
  height: number;
  accent?: boolean;
  children: React.ReactNode;
}

/** Rounded btop/lazygit-style panel with embedded top border title & subtitle. */
export function TitledPanel({
  title,
  subtitle,
  width,
  height,
  accent = false,
  children
}: TitledPanelProps) {
  const borderColor = accent ? COLORS.borderActive : COLORS.border;
  const innerWidth = Math.max(10, width - 2);
  const cleanSub = subtitle ? truncate(subtitle, Math.max(8, Math.floor(innerWidth * 0.4))) : '';
  const maxTitle = Math.max(6, innerWidth - (cleanSub ? cleanSub.length + 7 : 4));
  const cleanTitle = truncate(title, maxTitle);
  const leftCap = `─ ${cleanTitle} `;
  const rightCap = cleanSub ? ` ${cleanSub} ─` : '';
  const fillCount = Math.max(1, innerWidth - leftCap.length - rightCap.length);

  return (
    <Box flexDirection="column" width={width} height={height}>
      {/* Embedded top border */}
      <Box flexShrink={0}>
        <Text color={borderColor}>╭─ </Text>
        <Text bold color={accent ? COLORS.cream : COLORS.text}>{cleanTitle}</Text>
        <Text color={borderColor}> {'─'.repeat(fillCount)}</Text>
        {cleanSub ? (
          <>
            <Text color={COLORS.muted}> {cleanSub} </Text>
            <Text color={borderColor}>─╮</Text>
          </>
        ) : (
          <Text color={borderColor}>╮</Text>
        )}
      </Box>

      {/* Side borders + body */}
      <Box
        flexDirection="column"
        width={width}
        height={Math.max(1, height - 2)}
        borderStyle="round"
        borderTop={false}
        borderBottom={false}
        borderColor={borderColor}
        paddingX={1}
      >
        {children}
      </Box>

      {/* Bottom border */}
      <Box flexShrink={0}>
        <Text color={borderColor}>╰{'─'.repeat(innerWidth)}╯</Text>
      </Box>
    </Box>
  );
}

/** Crisp embedded section divider inside a panel: ├─ LABEL ──── RIGHT ─┤ */
export function SectionRule({
  label,
  rightTag,
  rightColor = COLORS.muted,
  width
}: {
  label: string;
  rightTag?: string;
  rightColor?: string;
  width: number;
}) {
  const safeW = Math.max(16, width);
  const rightText = rightTag ? ` ${rightTag} ──` : '';
  const maxLabel = Math.max(6, safeW - 5 - rightText.length);
  const cleanLabel = truncate(label, maxLabel);
  const leftText = `── ${cleanLabel} `;
  const fill = Math.max(1, safeW - leftText.length - rightText.length);
  return (
    <Box flexShrink={0}>
      <Text color={COLORS.rule}>── </Text>
      <Text bold color={COLORS.muted}>{cleanLabel}</Text>
      <Text color={COLORS.rule}> {'─'.repeat(fill)}</Text>
      {rightTag ? (
        <>
          <Text bold color={rightColor}> {rightTag} </Text>
          <Text color={COLORS.rule}>──</Text>
        </>
      ) : null}
    </Box>
  );
}

/** Bloomberg / lazygit keycap badge: [ j/k ] nav */
export function KeyCap({ k, label }: { k: string; label: string }) {
  return (
    <Box>
      <Text backgroundColor={COLORS.pillBg} color={COLORS.cream} bold> {k} </Text>
      <Text color={COLORS.muted}> {label}</Text>
    </Box>
  );
}

/** Single-pass labeled text wrap (avoids double-wrap collisions). */
export function LabeledText({
  label,
  text,
  width,
  maxLines,
  labelColor = COLORS.slate,
  bodyColor = COLORS.text
}: {
  label: string;
  text: string;
  width: number;
  maxLines: number;
  labelColor?: string;
  bodyColor?: string;
}) {
  const prefix = `${label}: `;
  const lines = wrapText(`${prefix}${text}`, width, maxLines);
  return (
    <Box flexDirection="column" flexShrink={0}>
      {lines.map((line, idx) =>
        idx === 0 && line.startsWith(prefix) ? (
          <Text key={idx} wrap="truncate">
            <Text bold color={labelColor}>{prefix}</Text>
            <Text color={bodyColor}>{line.slice(prefix.length)}</Text>
          </Text>
        ) : (
          <Text key={idx} color={bodyColor} wrap="truncate">{line}</Text>
        )
      )}
    </Box>
  );
}

const ORDERED_STATES = [
  'Active (<12m)',
  'Dormant (>12m)',
  'Factual 8-K Event',
  'Merged / Acquired',
  'Reorganized (Post-Ch. 11)',
  'Reversed / Unwound',
  'Wind-Down / Abandoned'
] as const;

/** btop-inspired segmented Unicode proportion bar + compact dot legend. */
export function CohortBar({
  counts,
  width
}: {
  counts: Record<string, number>;
  width: number;
}) {
  const entries = ORDERED_STATES.map((state) => ({
    state,
    count: counts[state] ?? 0,
    vis: STATE_VISUALS[state] ?? { short: state, color: COLORS.muted, glyph: '█' }
  })).filter((e) => e.count > 0);

  const total = entries.reduce((sum, e) => sum + e.count, 0);
  const barWidth = Math.max(16, width);

  if (total === 0) {
    return (
      <Box flexDirection="column" flexShrink={0}>
        <Text color={COLORS.dim}>{'░'.repeat(barWidth)}</Text>
        <Text color={COLORS.muted}>No matched historical arcs</Text>
      </Box>
    );
  }

  // Allocate proportional cells guaranteeing at least 1 cell for every non-zero state.
  const alloc = entries.map((e) => ({
    ...e,
    cells: Math.max(1, Math.round((e.count / total) * barWidth))
  }));
  let sumCells = alloc.reduce((s, a) => s + a.cells, 0);
  while (sumCells > barWidth) {
    const largest = alloc.reduce((best, cur) => (cur.cells > best.cells ? cur : best), alloc[0]!);
    if (largest.cells <= 1) break;
    largest.cells -= 1;
    sumCells -= 1;
  }
  while (sumCells < barWidth) {
    const largest = alloc.reduce((best, cur) => (cur.count > best.count ? cur : best), alloc[0]!);
    largest.cells += 1;
    sumCells += 1;
  }

  // Legend sorted by count desc
  const legendEntries = [...entries].sort((a, b) => b.count - a.count);

  return (
    <Box flexDirection="column" flexShrink={0}>
      <Text wrap="truncate">
        {alloc.map((seg) => (
          <Text key={seg.state} color={seg.vis.color}>
            {seg.vis.glyph.repeat(seg.cells)}
          </Text>
        ))}
      </Text>
      <Text wrap="truncate">
        {legendEntries.slice(0, 4).map((e, i) => (
          <React.Fragment key={e.state}>
            {i > 0 ? <Text color={COLORS.dim}>   </Text> : null}
            <Text color={e.vis.color}>{e.vis.glyph.repeat(2)} </Text>
            <Text bold color={COLORS.text}>{e.count}</Text>
            <Text color={COLORS.muted}> {e.vis.short}</Text>
          </React.Fragment>
        ))}
      </Text>
    </Box>
  );
}

/** Outside-Industry vs Direct Peer split indicator with sample transparency. */
export function DomainBar({ cohort, width }: { cohort: WireCohortSummary; width: number }) {
  const { outside_industry, direct_peer } = cohort.domain_counts;
  const denom = Math.max(1, outside_industry + direct_peer);
  const compact = width < 86;
  const meterW = Math.min(14, Math.max(4, width - (compact ? 44 : 58)));
  const xCells = Math.round((outside_industry / denom) * meterW);
  const pCells = Math.max(0, meterW - xCells);
  const sampleNote =
    cohort.sampled_cases && cohort.sampled_cases < cohort.matched_cases
      ? ` (${cohort.sampled_cases} sampled)`
      : '';

  return (
    <Box flexShrink={0} justifyContent="space-between">
      <Text wrap="truncate">
        <Text color={COLORS.slate} bold>{outside_industry}</Text>
        <Text color={COLORS.muted}>{compact ? ' Outside-Ind ' : ' Outside-Industry '}</Text>
        <Text color={COLORS.slate}>{'━'.repeat(xCells)}</Text>
        <Text color={COLORS.amber}>{'━'.repeat(pCells)}</Text>
        <Text color={COLORS.amber} bold> {direct_peer}</Text>
        <Text color={COLORS.muted}>{compact ? ' Peer' : ' Direct Peer'}</Text>
      </Text>
      <Text color={COLORS.muted} wrap="truncate">
        {cohort.matched_cases.toLocaleString('en-US')} matched{sampleNote}
      </Text>
    </Box>
  );
}

const ORDERED_ISSUER_STATUSES = [
  'Active',
  'Active (Post-Ch. 11)',
  'Acquired / Delisted',
  'Delisted',
  'Bankrupt / Delisted'
] as const;

interface IssuerStatusLegendItem {
  key: string;
  short: string;
  color: string;
  glyph: string;
  count: number;
  pct: number;
  text: string;
}

function buildIssuerStatusEntries(counts: Record<string, number>): {
  entries: IssuerStatusLegendItem[];
  total: number;
} {
  const merged = new Map<string, number>();
  for (const [rawKey, rawVal] of Object.entries(counts)) {
    const cnt = Number(rawVal) || 0;
    if (cnt <= 0) continue;
    const key = rawKey.trim().toLowerCase() === 'delisted / acquired' ? 'Acquired / Delisted' : rawKey.trim();
    merged.set(key, (merged.get(key) ?? 0) + cnt);
  }
  const total = Array.from(merged.values()).reduce((sum, n) => sum + n, 0);
  if (total <= 0) return { entries: [], total: 0 };

  const orderedKeys = [
    ...ORDERED_ISSUER_STATUSES.filter((k) => merged.has(k)),
    ...Array.from(merged.keys()).filter(
      (k) => !(ORDERED_ISSUER_STATUSES as readonly string[]).includes(k)
    )
  ];

  const entries: IssuerStatusLegendItem[] = orderedKeys.map((key) => {
    const count = merged.get(key) ?? 0;
    const vis = ISSUER_STATUS_VISUALS[key] ?? { short: key, color: COLORS.muted, glyph: '▒' };
    const pct = Math.round((count / total) * 100);
    return {
      key,
      short: vis.short,
      color: vis.color,
      glyph: vis.glyph,
      count,
      pct,
      text: `${vis.glyph.repeat(2)} ${vis.short} ${pct}% (${count.toLocaleString('en-US')})`
    };
  });
  return { entries, total };
}

function buildTickLines(width: number): { labelLine: string; tickLine: string } {
  const w = Math.max(20, width);
  const labelChars = Array.from({ length: w }, () => ' ');
  const ticks: Array<{ pct: number; label: string; mark: string }> = [
    { pct: 0, label: '0%', mark: '├' },
    { pct: 25, label: '25%', mark: '┼' },
    { pct: 50, label: '50%', mark: '┼' },
    { pct: 75, label: '75%', mark: '┼' },
    { pct: 100, label: '100%', mark: '┤' }
  ];
  const tickChars = Array.from({ length: w }, () => '─');
  for (const t of ticks) {
    const pos = Math.round((t.pct / 100) * (w - 1));
    tickChars[pos] = t.mark;
    let start = pos;
    if (t.pct === 100) start = Math.max(0, w - t.label.length);
    else if (t.pct > 0) start = Math.max(0, Math.min(w - t.label.length, pos - Math.floor(t.label.length / 2)));
    for (let i = 0; i < t.label.length && start + i < w; i++) {
      labelChars[start + i] = t.label[i]!;
    }
  }
  return { labelLine: labelChars.join(''), tickLine: tickChars.join('') };
}

/**
 * Calibrated 0%-100% issuer-status ruler backed strictly by full-bucket `companies.issuer_status` counts.
 * Returns exact 1-line Ink nodes so virtual scroll height accounting stays exact.
 */
export function buildIssuerStatusRulerLines(
  counts: Record<string, number>,
  width: number,
  keyPrefix: string = 'isr'
): React.ReactNode[] {
  const { entries, total } = buildIssuerStatusEntries(counts);
  const barWidth = Math.max(20, width);
  if (total === 0 || entries.length === 0) return [];

  const alloc = entries.map((e) => ({
    ...e,
    cells: Math.max(1, Math.round((e.count / total) * barWidth))
  }));
  let sumCells = alloc.reduce((s, a) => s + a.cells, 0);
  while (sumCells > barWidth) {
    const largest = alloc.reduce((best, cur) => (cur.cells > best.cells ? cur : best), alloc[0]!);
    if (largest.cells <= 1) break;
    largest.cells -= 1;
    sumCells -= 1;
  }
  while (sumCells < barWidth) {
    const largest = alloc.reduce((best, cur) => (cur.count > best.count ? cur : best), alloc[0]!);
    largest.cells += 1;
    sumCells += 1;
  }

  const { labelLine, tickLine } = buildTickLines(barWidth);
  const lines: React.ReactNode[] = [
    <Text key={`${keyPrefix}-lbl`} color={COLORS.muted} wrap="truncate">
      {labelLine}
    </Text>,
    <Text key={`${keyPrefix}-tick`} color={COLORS.rule} wrap="truncate">
      {tickLine}
    </Text>,
    <Text key={`${keyPrefix}-bar`} wrap="truncate">
      {alloc.map((seg) => (
        <Text key={seg.key} color={seg.color}>
          {seg.glyph.repeat(seg.cells)}
        </Text>
      ))}
    </Text>
  ];

  // Wrap legend rows using exact matching bar glyphs (zero floating bullets).
  const legendRows: IssuerStatusLegendItem[][] = [];
  let curRow: IssuerStatusLegendItem[] = [];
  let curLen = 0;
  for (const e of entries) {
    const gap = curRow.length > 0 ? 3 : 0;
    if (curRow.length > 0 && curLen + gap + e.text.length > barWidth) {
      legendRows.push(curRow);
      curRow = [e];
      curLen = e.text.length;
    } else {
      curRow.push(e);
      curLen += gap + e.text.length;
    }
  }
  if (curRow.length > 0) legendRows.push(curRow);

  legendRows.forEach((row, rIdx) => {
    lines.push(
      <Text key={`${keyPrefix}-leg-${rIdx}`} wrap="truncate">
        {row.map((e, i) => (
          <React.Fragment key={e.key}>
            {i > 0 ? <Text color={COLORS.dim}>   </Text> : null}
            <Text color={e.color}>{e.glyph.repeat(2)}</Text>
            <Text color={COLORS.secondary}>{` ${e.short} `}</Text>
            <Text bold color={COLORS.text}>{`${e.pct}%`}</Text>
            <Text color={COLORS.muted}>{` (${e.count.toLocaleString('en-US')})`}</Text>
          </React.Fragment>
        ))}
      </Text>
    );
  });

  return lines;
}

function formatCompactRange(pre: number | null, post: number | null): string {
  if (pre === null || post === null) return '—';
  return `${formatCompactMoney(pre)}→${formatCompactMoney(post)}`;
}

/**
 * Neutral multi-metric company-wide concurrent window comparison table for DetailScreen.
 * Deliberately omits single-metric "outcome" framing or green/red verdict coloring.
 */
export function buildPrecedentWindowTableLines(
  precedents: WirePrecedent[],
  selectedIndex: number,
  width: number,
  keyPrefix: string = 'pwt'
): React.ReactNode[] {
  if (precedents.length === 0) return [];
  const showFcf = width >= 92;
  const showBasis = width >= 82;
  const idxW = 3;
  const tickerW = 8;
  const mixW = 8;
  const statusW = 10;
  const spanW = 10;
  const basisW = showBasis ? 4 : 0;
  const metricW = showFcf ? 14 : 16;

  const lines: React.ReactNode[] = [
    <Text key={`${keyPrefix}-cap`} color={COLORS.muted} wrap="truncate">
      COMPANY-WIDE WINDOW CONTEXT · CONCURRENT FIGURES (NOT EVENT-ATTRIBUTED)
    </Text>,
    <Text key={`${keyPrefix}-hdr`} wrap="truncate">
      <Text bold color={COLORS.muted}>{'#'.padEnd(idxW)}</Text>
      <Text bold color={COLORS.muted}>{'TICKER'.padEnd(tickerW)}</Text>
      <Text bold color={COLORS.muted}>{'MIX'.padEnd(mixW)}</Text>
      <Text bold color={COLORS.muted}>{'STATUS'.padEnd(statusW)}</Text>
      <Text bold color={COLORS.muted}>{'SPAN'.padEnd(spanW)}</Text>
      {showBasis ? <Text bold color={COLORS.muted}>{'PER'.padEnd(basisW)}</Text> : null}
      <Text bold color={COLORS.muted}>{'REV'.padEnd(metricW)}</Text>
      <Text bold color={COLORS.muted}>{'OI'.padEnd(metricW)}</Text>
      {showFcf ? <Text bold color={COLORS.muted}>{'FCF'.padEnd(metricW)}</Text> : null}
    </Text>
  ];

  precedents.forEach((p, idx) => {
    const isFocused = idx === selectedIndex;
    const rowBg = isFocused ? COLORS.selectedBg : undefined;
    const sym = truncate(p.ticker ?? p.company, tickerW - 1).padEnd(tickerW);
    const mixLabel = (p.domain === 'Outside-Industry' ? 'Outside' : p.domain === 'Direct Peer' ? 'Peer' : 'Other').padEnd(mixW);
    const st = issuerStatusStyle(p.issuer_status);
    const statusTxt = truncate(st.label, statusW - 1).padEnd(statusW);
    const spanTxt = truncate(p.years ?? '—', spanW - 1).padEnd(spanW);
    const d = p.financial_delta;
    const basisTxt = (d ? (d.period_basis === 'annual_fy' ? 'FY' : 'Q') : '—').padEnd(basisW);
    const revTxt = truncate(d ? formatCompactRange(d.pre_revenue, d.post_revenue) : '—', metricW - 1).padEnd(metricW);
    const oiTxt = truncate(d ? formatCompactRange(d.pre_operating_income, d.post_operating_income) : '—', metricW - 1).padEnd(metricW);
    const fcfTxt = truncate(d ? formatCompactRange(d.pre_fcf, d.post_fcf) : '—', metricW - 1).padEnd(metricW);

    lines.push(
      <Text key={`${keyPrefix}-r-${idx}`} backgroundColor={rowBg} wrap="truncate">
        <Text backgroundColor={rowBg} bold color={isFocused ? COLORS.coral : COLORS.muted}>
          {`${idx + 1}.`.padEnd(idxW)}
        </Text>
        <Text backgroundColor={rowBg} bold color={isFocused ? COLORS.cream : COLORS.text}>
          {sym}
        </Text>
        <Text backgroundColor={rowBg} color={p.domain === 'Outside-Industry' ? COLORS.slate : COLORS.amber}>
          {mixLabel}
        </Text>
        <Text backgroundColor={rowBg} color={COLORS.secondary}>{statusTxt}</Text>
        <Text backgroundColor={rowBg} color={COLORS.muted}>{spanTxt}</Text>
        {showBasis ? <Text backgroundColor={rowBg} color={COLORS.cream}>{basisTxt}</Text> : null}
        <Text backgroundColor={rowBg} color={COLORS.secondary}>{revTxt}</Text>
        <Text backgroundColor={rowBg} color={COLORS.secondary}>{oiTxt}</Text>
        {showFcf ? <Text backgroundColor={rowBg} color={COLORS.secondary}>{fcfTxt}</Text> : null}
      </Text>
    );
  });

  return lines;
}

const SPARK_GLYPHS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'] as const;

/** Neutral proportional Unicode spark bar across period windows (e.g., Pre -> During -> Post). */
export function buildNeutralSpark(values: Array<number | null>): string {
  const nums = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (nums.length < 2) return '';
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min;
  return values
    .map((v) => {
      if (v === null || !Number.isFinite(v)) return ' ';
      if (span <= 0) return SPARK_GLYPHS[3]!;
      const idx = Math.max(0, Math.min(SPARK_GLYPHS.length - 1, Math.round(((v - min) / span) * (SPARK_GLYPHS.length - 1))));
      return SPARK_GLYPHS[idx]!;
    })
    .join('');
}

function parseEpochMs(iso: string): number | null {
  if (!iso || iso.length < 10) return null;
  const ms = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

export interface TimelineStripResult {
  lines: React.ReactNode[];
  spanTag: string | null;
}

/**
 * Proportional horizontal filing timeline strip using crisp `┼` ticks on `─` rails.
 * Distinguishes compressed 60-day distress clusters from multi-year transitions at a glance.
 */
export function buildProportionalTimelineStrip(
  milestones: WirePrecedentMilestone[],
  width: number,
  keyPrefix: string = 'tls'
): TimelineStripResult {
  const dated = milestones
    .map((m, idx) => ({ m, idx, ms: parseEpochMs(m.date) }))
    .filter((x): x is { m: WirePrecedentMilestone; idx: number; ms: number } => x.ms !== null)
    .sort((a, b) => a.ms - b.ms);

  if (dated.length < 2) return { lines: [], spanTag: null };
  const minMs = dated[0]!.ms;
  const maxMs = dated[dated.length - 1]!.ms;
  const spanDays = Math.round((maxMs - minMs) / 86_400_000);
  if (spanDays <= 0) return { lines: [], spanTag: null };

  const spanTag = spanDays >= 365 ? `${(spanDays / 365.25).toFixed(1)}Y SPAN` : `${spanDays}D SPAN`;
  const startLbl = dated[0]!.m.date.slice(0, 4);
  const endLbl = dated[dated.length - 1]!.m.date.slice(0, 4);
  const leftPad = startLbl.length + 1;
  const rightPad = endLbl.length + 1;
  const axisW = Math.max(12, width - leftPad - rightPad);

  const axisChars = Array.from({ length: axisW }, () => '─');
  const formChars = Array.from({ length: axisW }, () => ' ');
  const labelColors: Array<string | null> = Array.from({ length: axisW }, () => null);
  const tickColors: Array<string | null> = Array.from({ length: axisW }, () => null);
  let lastLabelEnd = -2;

  for (const item of dated) {
    const pos = Math.max(0, Math.min(axisW - 1, Math.round(((item.ms - minMs) / (maxMs - minMs)) * (axisW - 1))));
    axisChars[pos] = '┼';
    const col = filingFormColor(item.m.form);
    tickColors[pos] = col;

    const shortForm = truncate(item.m.form, 6);
    const desired = Math.max(0, Math.min(axisW - shortForm.length, pos - Math.floor(shortForm.length / 2)));
    if (desired >= lastLabelEnd + 1) {
      for (let i = 0; i < shortForm.length && desired + i < axisW; i++) {
        formChars[desired + i] = shortForm[i]!;
        labelColors[desired + i] = col;
      }
      lastLabelEnd = desired + shortForm.length;
    }
  }

  // Group contiguous color runs cleanly into Ink <Text> spans.
  const renderRuns = (chars: string[], colors: Array<string | null>, baseColor: string, key: string) => {
    const spans: React.ReactNode[] = [];
    let i = 0;
    while (i < chars.length) {
      const c = colors[i] ?? baseColor;
      let j = i + 1;
      while (j < chars.length && (colors[j] ?? baseColor) === c) j++;
      spans.push(
        <Text key={`${key}-${i}`} color={c} bold={c !== baseColor}>
          {chars.slice(i, j).join('')}
        </Text>
      );
      i = j;
    }
    return spans;
  };

  return {
    spanTag,
    lines: [
      <Text key={`${keyPrefix}-forms`} wrap="truncate">
        {' '.repeat(leftPad)}
        {renderRuns(formChars, labelColors, COLORS.muted, `${keyPrefix}-f`)}
      </Text>,
      <Text key={`${keyPrefix}-axis`} wrap="truncate">
        <Text color={COLORS.muted}>{`${startLbl} `}</Text>
        {renderRuns(axisChars, tickColors, COLORS.rule, `${keyPrefix}-a`)}
        <Text color={COLORS.muted}>{` ${endLbl}`}</Text>
      </Text>
    ]
  };
}

/** Neutral ticker-style FY vs Standalone Q financial readout (no outcome verdict framing). */
export function DeltaReadout({ delta, width }: { delta: WireFinancialDelta; width: number }) {
  const pct = delta.revenue_delta_pct;
  const arrow = pct === null ? '' : pct >= 0 ? '▲' : '▼';
  const basisTag = delta.period_basis === 'annual_fy' ? 'FY' : 'Q';

  const hasRev = delta.pre_revenue !== null && delta.post_revenue !== null;
  const hasOi = delta.pre_operating_income !== null && delta.post_operating_income !== null;
  const hasFcf = !hasOi && delta.pre_fcf !== null && delta.post_fcf !== null;

  if (!hasRev && !hasOi && !hasFcf) return null;

  const oiLead = hasRev ? '  ' : ' ';
  const oiText = hasOi
    ? `${oiLead}OI ${formatCompactMoney(delta.pre_operating_income)}→${formatCompactMoney(delta.post_operating_income)}`
    : hasFcf
      ? `${oiLead}FCF ${formatCompactMoney(delta.pre_fcf)}→${formatCompactMoney(delta.post_fcf)}`
      : '';

  const revText = hasRev
    ? `Rev ${formatCompactMoney(delta.pre_revenue)}→${formatCompactMoney(delta.post_revenue)}`
    : '';
  const pctText =
    pct !== null ? ` ${arrow} ${pct >= 0 ? '+' : ''}${pct.toFixed(0)}%` : '';

  const fullLen = basisTag.length + 3 + revText.length + pctText.length + oiText.length + 3;
  const showOi = fullLen <= width;

  return (
    <Text wrap="truncate">
      <Text color={COLORS.muted}>   </Text>
      <Text backgroundColor={COLORS.pillBg} color={COLORS.cream} bold> {basisTag} </Text>
      {revText ? <Text color={COLORS.secondary}> {revText}</Text> : null}
      {pctText ? <Text color={COLORS.cream}>{pctText}</Text> : null}
      {showOi && oiText ? <Text color={COLORS.muted}>{oiText}</Text> : null}
    </Text>
  );
}

/**
 * Render populated `CONSTRAINT / MOVE / TRADEOFF / TRAJECTORY` breakdown rows as exact 1-line Ink nodes.
 * Returns an empty array when all 4 slots are null/empty so callers can fall back cleanly.
 */
export function buildTensionCardLines(
  source: WireTensionCardFields | null | undefined,
  width: number,
  options: {
    keyPrefix: string;
    indent?: string;
    rowBg?: string;
    rail?: string;
    railColor?: string;
  }
): React.ReactNode[] {
  const rows = extractTensionCardRows(source);
  if (rows.length === 0) return [];

  const labelW = Math.max(...rows.map((r) => r.label.length));
  const gutter = '  ';
  const rail = options.rail ?? '';
  const indent = options.indent ?? '';
  const leadW = rail.length + indent.length;
  const badgeW = labelW + 2;
  const prefixW = badgeW + gutter.length;
  const valueW = Math.max(12, width - leadW - prefixW);
  const out: React.ReactNode[] = [];

  for (const row of rows) {
    const st = TENSION_SLOT_STYLES[row.slot];
    const wrapped = wrapFullText(row.text, valueW);
    wrapped.forEach((line, idx) => {
      out.push(
        <Text key={`${options.keyPrefix}-${row.slot}-${idx}`} backgroundColor={options.rowBg}>
          {rail ? (
            <Text backgroundColor={options.rowBg} color={options.railColor ?? COLORS.dim}>
              {rail}
            </Text>
          ) : null}
          {indent ? <Text backgroundColor={options.rowBg}>{indent}</Text> : null}
          {idx === 0 ? (
            <>
              <Text backgroundColor={st.bg} color={st.fg} bold>
                {` ${row.label.padEnd(labelW)} `}
              </Text>
              <Text backgroundColor={options.rowBg}>{gutter}</Text>
            </>
          ) : (
            <Text backgroundColor={options.rowBg}>{' '.repeat(prefixW)}</Text>
          )}
          <Text backgroundColor={options.rowBg} color={st.bodyColor}>
            {line}
          </Text>
        </Text>
      );
    });
  }

  return out;
}

/** Compute vertical scrollbar glyph array (`┃` thumb on `│` track). */
export function buildScrollRail(
  totalItems: number,
  visibleItems: number,
  scrollStart: number,
  railHeight: number
): string[] {
  if (railHeight <= 0) return [];
  if (totalItems <= visibleItems || totalItems === 0) {
    return Array.from({ length: railHeight }, () => '│');
  }
  const thumbSize = Math.max(1, Math.round((visibleItems / totalItems) * railHeight));
  const maxStart = Math.max(1, totalItems - visibleItems);
  const thumbStart = Math.min(
    railHeight - thumbSize,
    Math.round((scrollStart / maxStart) * (railHeight - thumbSize))
  );
  return Array.from({ length: railHeight }, (_, i) =>
    i >= thumbStart && i < thumbStart + thumbSize ? '┃' : '│'
  );
}
