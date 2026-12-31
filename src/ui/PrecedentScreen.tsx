import React from 'react';
import { Box, Text } from 'ink';
import {
  classifyMatchPredicates,
  cleanOptionalProse,
  formatCohortScopeLabel,
  formatCompactMoney,
  formatFullDate,
  formatOsc8Link,
  formatPrecedentLinkLabel,
  resolveCohortScope,
  wrapFullText,
  type ClassifiedPredicate
} from '../format.js';
import type { WireFeedItem, WireFinancialTable, WirePrecedent } from '../types.js';
import {
  COLORS,
  cohortScopeColor,
  filingFormColor,
  issuerStatusStyle,
  PREDICATE_STYLES
} from './colors.js';
import {
  buildProportionalTimelineStrip,
  buildScrollRail,
  buildTensionCardLines,
  SectionRule,
  TitledPanel
} from './primitives.js';

interface PrecedentScreenProps {
  item: WireFeedItem;
  precedent: WirePrecedent;
  precedentIndex: number;
  precedentTotal: number;
  scrollOffset: number;
  width: number;
  height: number;
}

function buildPredicatePillRows(
  preds: ClassifiedPredicate[],
  prefix: string,
  width: number
): React.ReactNode[] {
  if (preds.length === 0) return [];
  const rows: ClassifiedPredicate[][] = [];
  let cur: ClassifiedPredicate[] = [];
  let curLen = prefix.length;

  for (const p of preds) {
    const st = PREDICATE_STYLES[p.role];
    const chipLen = st.roleLabel.length + 1 + p.label.length + 2 + 3;
    if (cur.length > 0 && curLen + chipLen > width) {
      rows.push(cur);
      cur = [p];
      curLen = prefix.length + chipLen;
    } else {
      cur.push(p);
      curLen += chipLen;
    }
  }
  if (cur.length > 0) rows.push(cur);

  return rows.map((rowPreds, rIdx) => (
    <Box key={`mp-${rIdx}`} flexShrink={0}>
      <Text bold color={COLORS.muted}>
        {rIdx === 0 ? prefix : ' '.repeat(prefix.length)}
      </Text>
      {rowPreds.map((p, pIdx) => {
        const st = PREDICATE_STYLES[p.role];
        return (
          <React.Fragment key={`${p.role}-${p.label}-${pIdx}`}>
            {pIdx > 0 ? <Text>   </Text> : null}
            <Text color={st.fg} bold>{st.roleLabel} </Text>
            <Text backgroundColor={st.bg} color={st.fg} bold>{` ${p.label} `}</Text>
          </React.Fragment>
        );
      })}
    </Box>
  ));
}

function formatMetricChange(
  kind: 'money' | 'pct',
  values: Array<number | null>,
  revenueDeltaPct: number | null,
  showRevPct: boolean
): string {
  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) {
      if (firstIdx === -1) firstIdx = i;
      lastIdx = i;
    }
  }
  if (firstIdx === -1 || firstIdx === lastIdx) return '—';
  const diff = values[lastIdx]! - values[firstIdx]!;
  if (kind === 'pct') {
    const sign = diff > 0 ? '+' : '';
    return `${sign}${diff.toFixed(1)}pp`;
  }
  const sign = diff > 0 ? '+' : '';
  const dollar = `${sign}${formatCompactMoney(diff)}`;
  if (showRevPct && revenueDeltaPct !== null && Number.isFinite(revenueDeltaPct)) {
    const pctSign = revenueDeltaPct >= 0 ? '+' : '';
    return `${dollar} (${pctSign}${revenueDeltaPct.toFixed(0)}%)`;
  }
  return dollar;
}

function buildFinancialTableRows(
  table: WireFinancialTable,
  width: number
): React.ReactNode[] {
  const cols: Array<{
    title: string;
    win: NonNullable<WireFinancialTable['pre']>;
  }> = [];
  if (table.pre) cols.push({ title: `PRE (${table.pre.period_label})`, win: table.pre });
  if (table.during) cols.push({ title: `DURING (${table.during.period_label})`, win: table.during });
  if (table.post) cols.push({ title: `POST (${table.post.period_label})`, win: table.post });
  if (cols.length === 0) return [];

  const isCompact = width < 84;
  const labelW = isCompact ? 15 : 18;
  const colW = isCompact ? 13 : 16;
  const deltaW = 14;

  const metrics: Array<{
    label: string;
    key: 'revenue' | 'operating_income' | 'operating_margin_pct' | 'fcf' | 'cash' | 'debt';
    kind: 'money' | 'pct';
    showRevPct?: boolean;
  }> = [
    { label: 'Revenue', key: 'revenue', kind: 'money', showRevPct: true },
    { label: 'Op. Income', key: 'operating_income', kind: 'money' },
    { label: isCompact ? 'Op. Margin' : 'Op. Margin %', key: 'operating_margin_pct', kind: 'pct' },
    { label: isCompact ? 'FCF' : 'Free Cash Flow', key: 'fcf', kind: 'money' },
    { label: 'Cash', key: 'cash', kind: 'money' },
    { label: 'Debt', key: 'debt', kind: 'money' }
  ];

  const activeRows = metrics.filter((m) => cols.some((c) => c.win[m.key] !== null));
  if (activeRows.length === 0) return [];

  const showChange = cols.length >= 2;

  const rows: React.ReactNode[] = [
    <Box key="fin-hdr" flexShrink={0}>
      <Text bold color={COLORS.muted}>{'METRIC'.padEnd(labelW)}</Text>
      {cols.map((c) => (
        <Text key={c.title} bold color={COLORS.muted}>
          {c.title.slice(0, colW - 1).padEnd(colW)}
        </Text>
      ))}
      {showChange ? (
        <Text bold color={COLORS.muted}>{'CHANGE'.padStart(deltaW)}</Text>
      ) : null}
    </Box>
  ];

  activeRows.forEach((m) => {
    const vals = cols.map((c) => c.win[m.key]);
    const changeTxt = showChange
      ? formatMetricChange(m.kind, vals, table.revenue_delta_pct, Boolean(m.showRevPct))
      : '';
    rows.push(
      <Box key={`fin-${m.key}`} flexShrink={0}>
        <Text color={COLORS.secondary}>{m.label.padEnd(labelW)}</Text>
        {cols.map((c) => {
          const val = c.win[m.key];
          const txt =
            val === null
              ? '—'
              : m.kind === 'pct'
                ? `${val.toFixed(1)}%`
                : formatCompactMoney(val);
          return (
            <Text key={c.title} color={val !== null ? COLORS.text : COLORS.dim}>
              {txt.padEnd(colW)}
            </Text>
          );
        })}
        {showChange ? (
          <Text color={changeTxt === '—' ? COLORS.dim : COLORS.cream}>
            {changeTxt.padStart(deltaW)}
          </Text>
        ) : null}
      </Box>
    );
  });

  return rows;
}

export function PrecedentScreen({
  item,
  precedent: p,
  precedentIndex,
  precedentTotal,
  scrollOffset,
  width,
  height
}: PrecedentScreenProps) {
  const innerLines = Math.max(12, height - 2);
  const fullContentWidth = Math.max(52, width - 4);
  const contentWidth = fullContentWidth - 2; // reserve 2 cols for right-edge scroll rail

  const title = p.ticker ? `${p.ticker} · ${p.company}` : p.company;
  const subtitle = `Precedent ${precedentIndex + 1}/${precedentTotal}${p.years ? ` · ${p.years}` : ''}`;

  const st = issuerStatusStyle(p.issuer_status);
  const edgarLabel = formatPrecedentLinkLabel(p.years);
  const edgarLink = p.edgar_url ? formatOsc8Link(edgarLabel, p.edgar_url) : null;
  const subjectLabel = item.ticker ? `${item.ticker} (${item.form})` : item.company;
  const predicates = classifyMatchPredicates(p.match_basis);
  const tensionLines = buildTensionCardLines(p, contentWidth, { keyPrefix: 'prec-tc' });
  const hasTensionTrajectory = Boolean(cleanOptionalProse(p.tension_trajectory));
  const cohortScope = resolveCohortScope(item, p);
  const cohortScopeLabel = formatCohortScopeLabel(cohortScope, item.cohort.cohort_scope_label);
  const scopeColor = cohortScopeColor(cohortScope);
  const summaryClean = cleanOptionalProse(p.summary);
  const isAdverse =
    p.episode_state.includes('Wind-Down') || p.episode_state.includes('Reversed');

  // Build flat 1-line-per-element document with ZERO text truncation.
  const lines: React.ReactNode[] = [];

  // 1. Status pill + Domain + full untruncated SIC Industry + EDGAR link
  const leftMetaLen = st.label.length + 3 + p.domain.length + (p.sic_industry ? 3 + p.sic_industry.length : 0);
  const rightMetaLen = edgarLink ? edgarLabel.length + 2 : 0;
  if (leftMetaLen + rightMetaLen <= contentWidth) {
    lines.push(
      <Box key="top-meta" justifyContent="space-between" width={contentWidth}>
        <Text>
          <Text backgroundColor={st.bg} color={st.fg} bold> {st.label} </Text>
          <Text> </Text>
          <Text color={p.domain === 'Outside-Industry' ? COLORS.slate : COLORS.amber} bold>
            {p.domain}
          </Text>
          {p.sic_industry ? <Text color={COLORS.muted}> · {p.sic_industry}</Text> : null}
        </Text>
        {edgarLink ? <Text color={COLORS.slate} underline>{edgarLink}</Text> : null}
      </Box>
    );
  } else {
    lines.push(
      <Box key="top-meta-a" justifyContent="space-between" width={contentWidth}>
        <Text>
          <Text backgroundColor={st.bg} color={st.fg} bold> {st.label} </Text>
          <Text> </Text>
          <Text color={p.domain === 'Outside-Industry' ? COLORS.slate : COLORS.amber} bold>
            {p.domain}
          </Text>
        </Text>
        {edgarLink ? <Text color={COLORS.slate} underline>{edgarLink}</Text> : null}
      </Box>
    );
    if (p.sic_industry) {
      wrapFullText(p.sic_industry, contentWidth).forEach((sl, sIdx) => {
        lines.push(<Text key={`top-sic-${sIdx}`} color={COLORS.muted}>{sl}</Text>);
      });
    }
  }

  // 2. Primary Dossier Block: plain-English structured breakdown (fallback to predicate pills when absent)
  lines.push(<Text key="gap-top"> </Text>);
  lines.push(
    <SectionRule
      key="rule-match"
      label={`MATCHED TO ${subjectLabel.toUpperCase()}`}
      rightTag={cohortScope === 'full_cohort' ? cohortScopeLabel : undefined}
      rightColor={scopeColor}
      width={contentWidth}
    />
  );
  if (tensionLines.length > 0) {
    lines.push(...tensionLines);
  } else if (predicates.length > 0) {
    lines.push(...buildPredicatePillRows(predicates, '', contentWidth));
  }

  // 3. Full Wrapped Episode Summary + Path / State
  if (summaryClean) {
    const prefix = 'CASE: ';
    wrapFullText(`${prefix}${summaryClean}`, contentWidth).forEach((ln, idx) => {
      lines.push(
        idx === 0 && ln.startsWith(prefix) ? (
          <Text key={`case-${idx}`}>
            <Text bold color={COLORS.cream}>{prefix}</Text>
            <Text color={COLORS.text}>{ln.slice(prefix.length)}</Text>
          </Text>
        ) : (
          <Text key={`case-${idx}`} color={COLORS.text}>{ln}</Text>
        )
      );
    });
  }

  const stateTag = `${p.episode_state}${p.situation_count ? ` · ${p.situation_count} filings` : ''}`;
  if (tensionLines.length > 0 && hasTensionTrajectory) {
    lines.push(<Text key="state-sub" color={COLORS.muted}>{stateTag}</Text>);
  } else {
    const pathText = `PATH: ${p.trajectory_and_milestones}`;
    if (pathText.length + stateTag.length + 3 <= contentWidth) {
      lines.push(
        <Box key="path-row" justifyContent="space-between" width={contentWidth}>
          <Text>
            <Text bold color={COLORS.muted}>PATH: </Text>
            <Text color={isAdverse ? COLORS.coral : COLORS.text}>{p.trajectory_and_milestones}</Text>
          </Text>
          <Text color={COLORS.muted}>{stateTag}</Text>
        </Box>
      );
    } else {
      wrapFullText(pathText, contentWidth).forEach((ln, idx) => {
        lines.push(
          idx === 0 && ln.startsWith('PATH: ') ? (
            <Text key={`path-${idx}`}>
              <Text bold color={COLORS.muted}>PATH: </Text>
              <Text color={isAdverse ? COLORS.coral : COLORS.text}>{ln.slice(6)}</Text>
            </Text>
          ) : (
            <Text key={`path-${idx}`} color={isAdverse ? COLORS.coral : COLORS.text}>{ln}</Text>
          )
        );
      });
      lines.push(<Text key="state-sub" color={COLORS.muted}>{stateTag}</Text>);
    }
  }

  lines.push(<Text key="gap-fin"> </Text>);

  // 4. Pre -> During -> Post Financials Table (neutral company-wide concurrent context)
  const finTable = p.financial_table ?? null;
  const finRows = finTable ? buildFinancialTableRows(finTable, contentWidth) : [];
  if (finTable && finRows.length > 0) {
    lines.push(
      <SectionRule
        key="rule-fin"
        label="FINANCIALS"
        rightTag={`${finTable.basis_label.toUpperCase()} · COMPANY-WIDE`}
        rightColor={COLORS.cream}
        width={contentWidth}
      />
    );
    lines.push(...finRows);
    lines.push(<Text key="gap-tl"> </Text>);
  }

  // 5. Proportional Filing Timeline Strip + Form-Color-Guttered Disclosures
  const timeline = (p.timeline ?? []).slice(0, 4);
  const strip = buildProportionalTimelineStrip(timeline, contentWidth, 'prec-tl-strip');
  const countLabel = `${timeline.length} KEY ${timeline.length === 1 ? 'DISCLOSURE' : 'DISCLOSURES'}`;
  lines.push(
    <SectionRule
      key="rule-tl"
      label="FILING TIMELINE"
      rightTag={
        timeline.length > 0
          ? strip.spanTag
            ? `${strip.spanTag} · ${countLabel}`
            : countLabel
          : 'EDGAR'
      }
      rightColor={COLORS.slate}
      width={contentWidth}
    />
  );

  if (strip.lines.length > 0) {
    lines.push(...strip.lines);
    lines.push(<Text key="tl-strip-gap"> </Text>);
  }

  if (timeline.length === 0) {
    lines.push(
      <Text key="tl-empty" color={COLORS.muted}>
        No milestone filings cached for this case. Press [o] for EDGAR or [c] for Slinky MCP.
      </Text>
    );
  } else {
    timeline.forEach((m, idx) => {
      const formColor = filingFormColor(m.form);
      const items8k = m.eight_k_items.length > 0 ? ` · Items ${m.eight_k_items.join(', ')}` : '';
      const mLinkLabel = `SEC ${m.form}`;
      const mLink = m.sec_url ? formatOsc8Link(mLinkLabel, m.sec_url) : null;

      lines.push(
        <Box key={`tl-h-${idx}`} justifyContent="space-between" width={contentWidth}>
          <Text>
            <Text color={formColor} bold>▌ </Text>
            <Text bold color={COLORS.cream}>{formatFullDate(m.date)}</Text>
            <Text color={COLORS.dim}> · </Text>
            <Text color={formColor} bold>{m.form}</Text>
            {items8k ? <Text color={COLORS.muted}>{items8k}</Text> : null}
            {m.sec_url ? <Text color={COLORS.dim}>  [{idx + 1}]</Text> : null}
          </Text>
          {mLink ? <Text color={COLORS.slate} underline>{mLink}</Text> : null}
        </Box>
      );

      // Form-colored left gutter beside every wrapped disclosure paragraph
      wrapFullText(m.action, Math.max(20, contentWidth - 2)).forEach((al, aIdx) => {
        lines.push(
          <Text key={`tl-a-${idx}-${aIdx}`}>
            <Text color={formColor}>│ </Text>
            <Text color={COLORS.text}>{al}</Text>
          </Text>
        );
      });

      const motClean = cleanOptionalProse(m.motivation);
      if (motClean) {
        wrapFullText(`Motivation: ${motClean}`, Math.max(20, contentWidth - 2)).forEach((ml, mIdx) => {
          lines.push(
            <Text key={`tl-m-${idx}-${mIdx}`}>
              <Text color={formColor}>│ </Text>
              <Text color={COLORS.muted}>{ml}</Text>
            </Text>
          );
        });
      }

      const expClean = cleanOptionalProse(m.expected_outcome);
      if (expClean) {
        wrapFullText(`Expected outcome: ${expClean}`, Math.max(20, contentWidth - 2)).forEach((el, eIdx) => {
          lines.push(
            <Text key={`tl-e-${idx}-${eIdx}`}>
              <Text color={formColor}>│ </Text>
              <Text color={COLORS.muted}>{el}</Text>
            </Text>
          );
        });
      }

      if (idx < timeline.length - 1) {
        lines.push(<Text key={`tl-gap-${idx}`}> </Text>);
      }
    });
  }

  const maxScroll = Math.max(0, lines.length - innerLines);
  const clampedScroll = Math.min(Math.max(0, scrollOffset), maxScroll);
  const visibleLines = lines.slice(clampedScroll, clampedScroll + innerLines);
  const scrollRail = buildScrollRail(lines.length, innerLines, clampedScroll, innerLines);

  return (
    <TitledPanel title={title} subtitle={subtitle} width={width} height={height} accent>
      <Box flexDirection="row" flexShrink={0}>
        <Box flexDirection="column" width={contentWidth} flexShrink={0}>
          {visibleLines}
        </Box>
        <Box flexDirection="column" width={2} alignItems="flex-end" flexShrink={0}>
          {scrollRail.map((glyph, i) => (
            <Text key={i} color={glyph === '┃' ? COLORS.coral : COLORS.dim}>
              {glyph}
            </Text>
          ))}
        </Box>
      </Box>
    </TitledPanel>
  );
}
