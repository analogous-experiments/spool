import React from 'react';
import { Box, Text } from 'ink';
import {
  extractTensionCardRows,
  formatCompactMoney,
  truncate,
  wrapFullText,
  wrapText
} from '../format.js';
import type { WireCohortSummary, WireFinancialDelta, WireTensionCardFields } from '../types.js';
import { COLORS, STATE_VISUALS, TENSION_SLOT_STYLES } from './colors.js';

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
  const leftText = `── ${label} `;
  const rightText = rightTag ? ` ${rightTag} ──` : '';
  const fill = Math.max(1, safeW - leftText.length - rightText.length);
  return (
    <Box flexShrink={0}>
      <Text color={COLORS.rule}>── </Text>
      <Text bold color={COLORS.muted}>{label}</Text>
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
            {i > 0 ? <Text color={COLORS.dim}>  </Text> : null}
            <Text color={e.vis.color}>● </Text>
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

/** ticker-inspired color-coded unpooled FY vs Standalone Q financial readout. */
export function DeltaReadout({ delta, width }: { delta: WireFinancialDelta; width: number }) {
  const pct = delta.revenue_delta_pct;
  const pctColor = pct === null ? COLORS.muted : pct >= 0 ? COLORS.up : COLORS.down;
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
      {pctText ? <Text bold color={pctColor}>{pctText}</Text> : null}
      {showOi && oiText ? <Text color={COLORS.muted}>{oiText}</Text> : null}
    </Text>
  );
}

/**
 * Render populated `BIND / LEVER / TRADEOFF / TRAJECTORY` Tension Card rows as exact 1-line Ink nodes.
 * Returns an empty array when all 4 slots are null/empty so callers can fall back to `wire_v1`.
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
