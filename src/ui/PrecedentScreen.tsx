import React from 'react';
import { Box, Text } from 'ink';
import {
  cleanOptionalProse,
  formatCompactMoney,
  formatFullDate,
  formatOsc8Link,
  formatPrecedentLinkLabel,
  truncate,
  wrapText
} from '../format.js';
import type { WireFeedItem, WireFinancialTable, WirePrecedent } from '../types.js';
import { COLORS, issuerStatusStyle } from './colors.js';
import { LabeledText, SectionRule, TitledPanel } from './primitives.js';

interface PrecedentScreenProps {
  item: WireFeedItem;
  precedent: WirePrecedent;
  precedentIndex: number;
  precedentTotal: number;
  width: number;
  height: number;
}

function FinancialTableBlock({
  table,
  width
}: {
  table: WireFinancialTable;
  width: number;
}) {
  const cols: Array<{
    title: string;
    win: NonNullable<WireFinancialTable['pre']>;
  }> = [];
  if (table.pre) cols.push({ title: `PRE (${table.pre.period_label})`, win: table.pre });
  if (table.during) cols.push({ title: `DURING (${table.during.period_label})`, win: table.during });
  if (table.post) cols.push({ title: `POST (${table.post.period_label})`, win: table.post });
  if (cols.length === 0) return null;

  const isCompact = width < 86;
  const labelW = isCompact ? 12 : 16;
  const colW = isCompact ? 15 : 18;
  const deltaW = 11;

  const metrics: Array<{
    label: string;
    key: 'revenue' | 'operating_income' | 'fcf' | 'cash' | 'debt';
    showDelta?: boolean;
  }> = [
    { label: 'Revenue', key: 'revenue', showDelta: true },
    { label: 'Op. Income', key: 'operating_income' },
    { label: isCompact ? 'FCF' : 'Free Cash Flow', key: 'fcf' }
  ];

  const activeRows = metrics.filter((m) => cols.some((c) => c.win[m.key] !== null));
  if (activeRows.length === 0) return null;

  const pct = table.revenue_delta_pct;
  const pctColor = pct === null ? COLORS.muted : pct >= 0 ? COLORS.up : COLORS.down;
  const pctStr =
    pct !== null ? `${pct >= 0 ? '▲ +' : '▼ '}${pct.toFixed(0)}%` : '—';

  return (
    <Box flexDirection="column" flexShrink={0}>
      <Box>
        <Text bold color={COLORS.muted}>{'METRIC'.padEnd(labelW)}</Text>
        {cols.map((c) => (
          <Text key={c.title} bold color={COLORS.muted}>
            {truncate(c.title, colW - 1).padEnd(colW)}
          </Text>
        ))}
        {table.revenue_delta_pct !== null ? (
          <Text bold color={COLORS.muted}>{'CHANGE'.padStart(deltaW)}</Text>
        ) : null}
      </Box>
      {activeRows.map((m) => (
        <Box key={m.key}>
          <Text color={COLORS.secondary}>{m.label.padEnd(labelW)}</Text>
          {cols.map((c) => {
            const val = c.win[m.key];
            const txt = val !== null ? formatCompactMoney(val) : '—';
            return (
              <Text key={c.title} color={val !== null ? COLORS.text : COLORS.dim}>
                {txt.padEnd(colW)}
              </Text>
            );
          })}
          {table.revenue_delta_pct !== null ? (
            <Text bold={Boolean(m.showDelta)} color={m.showDelta ? pctColor : COLORS.dim}>
              {(m.showDelta ? pctStr : '').padStart(deltaW)}
            </Text>
          ) : null}
        </Box>
      ))}
    </Box>
  );
}

export function PrecedentScreen({
  item,
  precedent: p,
  precedentIndex,
  precedentTotal,
  width,
  height
}: PrecedentScreenProps) {
  const innerLines = Math.max(12, height - 2);
  const contentWidth = Math.max(52, width - 4);
  const isCompact = contentWidth < 88;

  const title = p.ticker ? `${p.ticker} · ${p.company}` : p.company;
  const subtitle = `Precedent ${precedentIndex + 1}/${precedentTotal}${p.years ? ` · ${p.years}` : ''}`;

  const st = issuerStatusStyle(p.issuer_status);
  const edgarLabel = formatPrecedentLinkLabel(p.years);
  const edgarLink = p.edgar_url ? formatOsc8Link(edgarLabel, p.edgar_url) : null;
  const subjectLabel = item.ticker ? `${item.ticker} (${item.form})` : item.company;
  const matchBasisText = (p.match_basis ?? [])
    .map((s) => s.replace(/\bM And A\b/gi, 'M&A'))
    .join(' · ');
  const summaryClean = cleanOptionalProse(p.summary);
  const isAdverse =
    p.episode_state.includes('Wind-Down') || p.episode_state.includes('Reversed');

  const finTable = p.financial_table ?? null;
  const hasFinRows = Boolean(
    finTable &&
      [finTable.pre, finTable.during, finTable.post].some(
        (w) => w && (w.revenue !== null || w.operating_income !== null || w.fcf !== null)
      )
  );
  const finMetricCount = hasFinRows && finTable
    ? (['revenue', 'operating_income', 'fcf'] as const).filter((k) =>
        [finTable.pre, finTable.during, finTable.post].some((w) => w && w[k] !== null)
      ).length
    : 0;
  const finBlockLines = hasFinRows ? 1 + 1 + finMetricCount + 1 : 0; // rule + header + rows + gap

  const summaryMaxLines = summaryClean ? (innerLines >= 28 ? 2 : 1) : 0;
  const headerLines =
    1 + // status pill + domain + SIC + EDGAR link
    1 + // matched to subject + match basis
    summaryMaxLines +
    1 + // trajectory + episode state + disclosure count
    1 + // breather
    finBlockLines +
    1;  // FILING TIMELINE section rule

  const timelineBudget = Math.max(2, innerLines - headerLines);
  const timeline = (p.timeline ?? []).slice(0, 4);

  // Budget lines cleanly across chronological milestones
  const milestoneBlocks: Array<{
    m: NonNullable<WirePrecedent['timeline']>[number];
    idx: number;
    actionLines: string[];
    motLine: string | null;
    gapAfter: boolean;
  }> = [];

  let usedTl = 0;
  for (let i = 0; i < timeline.length; i++) {
    const m = timeline[i]!;
    const remaining = timeline.length - i - 1;
    const minForRest = remaining * 2;
    const avail = timelineBudget - usedTl - minForRest;
    if (avail < 2) break;

    const maxActLines = avail >= 4 && timeline.length <= 3 ? 2 : avail >= 3 ? 2 : 1;
    const actionLines = wrapText(m.action, Math.max(24, contentWidth - 4), maxActLines);
    const motClean = cleanOptionalProse(m.motivation);
    const canShowMot = Boolean(motClean) && avail >= 1 + actionLines.length + 1 && !isCompact;
    const motLine = canShowMot && motClean
      ? truncate(`Motivation: ${motClean}`, Math.max(24, contentWidth - 4))
      : null;

    const blockLines = 1 + Math.max(1, actionLines.length) + (motLine ? 1 : 0);
    const gap = i < timeline.length - 1 && usedTl + blockLines + 1 + minForRest <= timelineBudget;
    milestoneBlocks.push({ m, idx: i, actionLines, motLine, gapAfter: gap });
    usedTl += blockLines + (gap ? 1 : 0);
  }

  return (
    <TitledPanel title={title} subtitle={subtitle} width={width} height={height} accent>
      {/* Row 1: Status Pill + Domain + SIC Industry + Clickable EDGAR Link */}
      <Box justifyContent="space-between" flexShrink={0}>
        <Text wrap="truncate">
          <Text backgroundColor={st.bg} color={st.fg} bold> {st.label} </Text>
          <Text> </Text>
          <Text color={p.domain === 'Outside-Industry' ? COLORS.slate : COLORS.amber} bold>
            {p.domain}
          </Text>
          {p.sic_industry ? (
            <Text color={COLORS.muted}>
              {' · '}
              {truncate(p.sic_industry, isCompact ? 26 : 46)}
            </Text>
          ) : null}
        </Text>
        {edgarLink ? (
          <Text color={COLORS.slate} underline>{edgarLink}</Text>
        ) : null}
      </Box>

      {/* Row 2: Why This Precedent Matched */}
      <Box flexShrink={0}>
        <Text wrap="truncate">
          <Text bold color={COLORS.muted}>FOR: </Text>
          <Text color={COLORS.cream} bold>{subjectLabel}</Text>
          {matchBasisText ? (
            <>
              <Text color={COLORS.dim}>   ·   </Text>
              <Text bold color={COLORS.muted}>MATCHED ON: </Text>
              <Text color={COLORS.secondary}>
                {truncate(matchBasisText, Math.max(16, contentWidth - subjectLabel.length - 26))}
              </Text>
            </>
          ) : null}
        </Text>
      </Box>

      {/* Row 3: Episode Summary */}
      {summaryClean ? (
        <LabeledText
          label="CASE"
          text={summaryClean}
          width={contentWidth}
          maxLines={summaryMaxLines}
          labelColor={COLORS.cream}
          bodyColor={COLORS.text}
        />
      ) : null}

      {/* Row 4: Trajectory + Episode State + Count */}
      <Box justifyContent="space-between" flexShrink={0}>
        <Text wrap="truncate">
          <Text bold color={COLORS.muted}>PATH: </Text>
          <Text color={isAdverse ? COLORS.coral : COLORS.text}>
            {truncate(p.trajectory_and_milestones, Math.max(20, contentWidth - 36))}
          </Text>
        </Text>
        <Text color={COLORS.muted}>
          {p.episode_state}
          {p.situation_count ? ` · ${p.situation_count} filings` : ''}
        </Text>
      </Box>

      <Box flexShrink={0}><Text> </Text></Box>

      {/* Unpooled Pre -> During -> Post Financials */}
      {hasFinRows && finTable ? (
        <>
          <SectionRule
            label="UNPOOLED FINANCIALS"
            rightTag={finTable.basis_label.toUpperCase()}
            rightColor={COLORS.cream}
            width={contentWidth}
          />
          <FinancialTableBlock table={finTable} width={contentWidth} />
          <Box flexShrink={0}><Text> </Text></Box>
        </>
      ) : null}

      {/* Chronological SEC Filing Timeline */}
      <SectionRule
        label="FILING TIMELINE"
        rightTag={
          timeline.length > 0
            ? `${timeline.length} KEY ${timeline.length === 1 ? 'DISCLOSURE' : 'DISCLOSURES'}`
            : 'EDGAR'
        }
        rightColor={COLORS.slate}
        width={contentWidth}
      />

      {milestoneBlocks.length === 0 ? (
        <Box flexShrink={0}>
          <Text color={COLORS.muted}>
            No milestone filings cached for this case. Press [o] to open EDGAR or [c] for full Slinky MCP history.
          </Text>
        </Box>
      ) : (
        milestoneBlocks.map(({ m, idx, actionLines, motLine, gapAfter }) => {
          const items8k = m.eight_k_items.length > 0 ? ` · Items ${m.eight_k_items.join(', ')}` : '';
          const mLinkLabel = `SEC ${m.form}`;
          const mLink = m.sec_url ? formatOsc8Link(mLinkLabel, m.sec_url) : null;

          return (
            <Box key={`${m.date}-${idx}`} flexDirection="column" flexShrink={0}>
              <Box justifyContent="space-between">
                <Text wrap="truncate">
                  <Text color={COLORS.coral} bold>● </Text>
                  <Text bold color={COLORS.cream}>{formatFullDate(m.date)}</Text>
                  <Text color={COLORS.dim}> · </Text>
                  <Text color={COLORS.slate} bold>{m.form}</Text>
                  {items8k ? <Text color={COLORS.muted}>{items8k}</Text> : null}
                  {m.sec_url ? <Text color={COLORS.dim}>  [{idx + 1}]</Text> : null}
                </Text>
                {mLink ? <Text color={COLORS.slate} underline>{mLink}</Text> : null}
              </Box>
              {actionLines.map((ln, lIdx) => (
                <Text key={lIdx} color={COLORS.text} wrap="truncate">
                  {'  '}{ln}
                </Text>
              ))}
              {motLine ? (
                <Text color={COLORS.muted} wrap="truncate">
                  {'  '}{motLine}
                </Text>
              ) : null}
              {gapAfter ? <Text> </Text> : null}
            </Box>
          );
        })
      )}
    </TitledPanel>
  );
}
