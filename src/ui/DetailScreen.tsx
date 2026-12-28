import React from 'react';
import { Box, Text } from 'ink';
import {
  formatCalendarDate,
  formatFilingLinkLabel,
  formatFinancialDelta,
  formatOsc8Link,
  formatPrecedentLinkLabel,
  fullKindLabel,
  truncate
} from '../format.js';
import type { WireFeedItem } from '../types.js';
import { COLORS, issuerStatusStyle, kindColor } from './colors.js';
import {
  CohortBar,
  DeltaReadout,
  DomainBar,
  LabeledText,
  SectionRule,
  TitledPanel
} from './primitives.js';

interface DetailScreenProps {
  item: WireFeedItem;
  index: number;
  total: number;
  width: number;
  height: number;
}

function cleanOptionalProse(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^(?:null|none|n\/?a|undefined|-+)$/i.test(trimmed)) return null;
  return trimmed;
}

export function DetailScreen({ item, index, total, width, height }: DetailScreenProps) {
  const innerLines = Math.max(12, height - 2);
  const contentWidth = Math.max(52, width - 4);
  const isCompact = contentWidth < 90;

  const title = item.ticker ? `${item.ticker} · ${item.company}` : item.company;
  const items8k = item.eight_k_items.length > 0 ? ` · Items ${item.eight_k_items.join(', ')}` : '';
  const subtitle = `${item.form}${items8k} · ${formatCalendarDate(item.filing_date)}  (${index + 1}/${total})`;

  const fullType = fullKindLabel(item.situation_kind, item.type_label);
  const filingLinkLabel = formatFilingLinkLabel(item.form, item.filing_date);
  const filingLink = item.sec_url ? formatOsc8Link(filingLinkLabel, item.sec_url) : null;
  const motivationText = cleanOptionalProse(item.motivation);
  const expectedOutcomeText = cleanOptionalProse(item.expected_outcome);

  const actionMax = innerLines >= 30 ? 3 : 2;
  const motMax = motivationText ? (innerLines >= 32 ? 2 : 1) : 0;
  const expMax = expectedOutcomeText ? (innerLines >= 34 ? 2 : 1) : 0;

  const usedHeaderLines =
    1 + // TYPE + OBJECTIVE + formatted filing link
    actionMax +
    motMax +
    expMax +
    1 + // blank breather
    1 + // COHORT rule
    2 + // CohortBar
    1 + // DomainBar
    1 + // blank breather
    1;  // PRECEDENTS rule

  const precBudget = Math.max(0, innerLines - usedHeaderLines);
  const blocks: Array<{
    prec: WireFeedItem['precedents'][number];
    showDelta: boolean;
    gapAfter: boolean;
  }> = [];
  let usedPrecLines = 0;
  const precs = item.precedents.slice(0, 4);

  for (let i = 0; i < precs.length; i++) {
    const prec = precs[i]!;
    const hasDelta = Boolean(formatFinancialDelta(prec.financial_delta));
    const lines = 2 + (hasDelta ? 1 : 0);
    const gap = i < precs.length - 1 && usedPrecLines + lines + 1 <= precBudget ? 1 : 0;
    if (usedPrecLines + lines <= precBudget) {
      blocks.push({ prec, showDelta: hasDelta, gapAfter: gap === 1 });
      usedPrecLines += lines + gap;
    } else if (usedPrecLines + 2 <= precBudget) {
      blocks.push({ prec, showDelta: false, gapAfter: false });
      usedPrecLines += 2;
    }
  }

  const scopeColor = item.cohort.cohort_scope === 'full_cohort' ? COLORS.sage : COLORS.cream;

  return (
    <TitledPanel title={title} subtitle={subtitle} width={width} height={height} accent>
      {/* Top Disclosure Meta Row + Formatted Clickable SEC Link */}
      <Box justifyContent="space-between" flexShrink={0}>
        <Text wrap="truncate">
          <Text bold color={COLORS.muted}>TYPE: </Text>
          <Text bold color={kindColor(item.situation_kind)}>{fullType}</Text>
          {item.strategic_intent && !isCompact ? (
            <>
              <Text color={COLORS.dim}>   ·   </Text>
              <Text bold color={COLORS.muted}>OBJECTIVE: </Text>
              <Text color={COLORS.text}>{truncate(item.strategic_intent, Math.max(16, contentWidth - 52))}</Text>
            </>
          ) : item.strategic_intent ? (
            <>
              <Text color={COLORS.dim}> · </Text>
              <Text color={COLORS.text}>{truncate(item.strategic_intent, Math.max(12, contentWidth - 40))}</Text>
            </>
          ) : null}
        </Text>
        {filingLink ? (
          <Text color={COLORS.slate} underline>
            {filingLink}
          </Text>
        ) : null}
      </Box>

      {/* Full Live Filing Prose */}
      <LabeledText
        label="ACTION"
        text={item.action}
        width={contentWidth}
        maxLines={actionMax}
        labelColor={COLORS.cream}
        bodyColor={COLORS.text}
      />

      {motivationText ? (
        <LabeledText
          label="MOTIVATION"
          text={motivationText}
          width={contentWidth}
          maxLines={motMax}
          labelColor={COLORS.slate}
          bodyColor={COLORS.secondary}
        />
      ) : null}

      {expectedOutcomeText ? (
        <LabeledText
          label="EXPECTED OUTCOME"
          text={expectedOutcomeText}
          width={contentWidth}
          maxLines={expMax}
          labelColor={COLORS.sage}
          bodyColor={COLORS.secondary}
        />
      ) : null}

      <Box flexShrink={0}><Text> </Text></Box>

      {/* Structural Cohort Visual */}
      <SectionRule
        label="COHORT"
        rightTag={item.cohort.cohort_scope_label}
        rightColor={scopeColor}
        width={contentWidth}
      />
      <CohortBar counts={item.cohort.episode_state_counts} width={contentWidth} />
      <DomainBar cohort={item.cohort} width={contentWidth} />

      <Box flexShrink={0}><Text> </Text></Box>

      {/* Cross-Industry Historical Precedents */}
      <SectionRule
        label="HISTORICAL PRECEDENTS"
        rightTag="OUTSIDE-INDUSTRY"
        rightColor={COLORS.slate}
        width={contentWidth}
      />

      {blocks.length === 0 ? (
        <Box flexShrink={0}>
          <Text color={COLORS.muted}>No matched historical precedents.</Text>
        </Box>
      ) : (
        blocks.map(({ prec: p, showDelta, gapAfter }, idx) => {
          const st = issuerStatusStyle(p.issuer_status);
          const linkLabel = formatPrecedentLinkLabel(p.years);
          const formattedLink = p.edgar_url ? formatOsc8Link(linkLabel, p.edgar_url) : p.years ?? '';
          const rightBudget = st.label.length + 3 + linkLabel.length + 3;
          const nameMax = Math.max(20, contentWidth - rightBudget - 6);
          const labelName = `${p.company}${p.ticker ? ` (${p.ticker})` : ''}`;
          const isAdverse =
            p.episode_state.includes('Wind-Down') || p.episode_state.includes('Reversed');
          const sicCap = isCompact ? 22 : 42;
          const sicText = p.sic_industry ? truncate(p.sic_industry, sicCap) : '';
          const metaPrefixLen = 3 + p.domain.length + (sicText ? 3 + sicText.length : 0) + 3;
          const trajMax = Math.max(16, contentWidth - metaPrefixLen);

          return (
            <Box key={p.arc_id} flexDirection="column" flexShrink={0}>
              {/* Line 1: Rank + Company + Status Pill + Formatted Clickable EDGAR Link */}
              <Box justifyContent="space-between">
                <Text wrap="truncate">
                  <Text color={COLORS.coral} bold>▸ {idx + 1}. </Text>
                  <Text bold color={COLORS.text}>{truncate(labelName, nameMax)}</Text>
                  <Text> </Text>
                  <Text backgroundColor={st.bg} color={st.fg} bold> {st.label} </Text>
                </Text>
                {p.edgar_url ? (
                  <Text color={COLORS.slate} underline>{formattedLink}</Text>
                ) : (
                  <Text color={COLORS.muted}>{formattedLink}</Text>
                )}
              </Box>

              {/* Line 2: Domain · SIC Industry · Full Trajectory & 8-K Milestones */}
              <Text wrap="truncate">
                <Text color={COLORS.muted}>   </Text>
                <Text color={p.domain === 'Outside-Industry' ? COLORS.slate : COLORS.amber}>
                  {p.domain}
                </Text>
                {sicText ? (
                  <Text color={COLORS.muted}> · {sicText}</Text>
                ) : null}
                <Text color={COLORS.dim}> · </Text>
                <Text color={isAdverse ? COLORS.coral : COLORS.secondary}>
                  {truncate(p.trajectory_and_milestones, trajMax)}
                </Text>
              </Text>

              {/* Line 3: Unpooled FY / Q Financial Delta */}
              {showDelta && p.financial_delta ? (
                <DeltaReadout delta={p.financial_delta} width={contentWidth} />
              ) : null}

              {gapAfter ? <Text> </Text> : null}
            </Box>
          );
        })
      )}
    </TitledPanel>
  );
}
