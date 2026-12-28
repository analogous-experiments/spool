import React from 'react';
import { Box, Text } from 'ink';
import {
  cleanOptionalProse,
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
  selectedPrecedentIndex: number;
  width: number;
  height: number;
}

export function DetailScreen({
  item,
  index,
  total,
  selectedPrecedentIndex,
  width,
  height
}: DetailScreenProps) {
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

  const actionMax = motivationText || expectedOutcomeText ? 2 : innerLines >= 30 ? 3 : 2;
  const motMax = motivationText ? 1 : 0;
  const expMax = expectedOutcomeText ? 1 : 0;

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
  const precs = item.precedents.slice(0, 4);

  // Dynamically fit summary + delta + gap inside exact vertical budget with zero clipping.
  const blocks: Array<{
    prec: WireFeedItem['precedents'][number];
    showSummary: boolean;
    showDelta: boolean;
    gapAfter: boolean;
  }> = [];

  const canShowSummaryAll = precs.length * 3 <= precBudget;
  let usedPrecLines = 0;
  for (let i = 0; i < precs.length; i++) {
    const prec = precs[i]!;
    const remainingSlots = precs.length - i - 1;
    const minReservedForRest = remainingSlots * 2;
    const avail = precBudget - usedPrecLines - minReservedForRest;

    const hasSummary = Boolean(cleanOptionalProse(prec.summary));
    const hasDelta = Boolean(formatFinancialDelta(prec.financial_delta));

    let showSummary = hasSummary && canShowSummaryAll && avail >= 3;
    let lines = 2 + (showSummary ? 1 : 0);
    let showDelta = hasDelta && avail >= lines + 1;
    if (showDelta) lines += 1;

    // On tight terminals, prefer summary over delta if only 3 lines fit for a row.
    if (!showSummary && hasSummary && avail >= 3) {
      showSummary = true;
      lines = 3;
      showDelta = false;
    }

    const gap =
      i < precs.length - 1 && usedPrecLines + lines + 1 + minReservedForRest <= precBudget ? 1 : 0;

    if (usedPrecLines + lines <= precBudget) {
      blocks.push({ prec, showSummary, showDelta, gapAfter: gap === 1 });
      usedPrecLines += lines + gap;
    } else if (usedPrecLines + 2 <= precBudget) {
      blocks.push({ prec, showSummary: false, showDelta: false, gapAfter: false });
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
              <Text color={COLORS.text}>
                {truncate(item.strategic_intent, Math.max(16, contentWidth - 52))}
              </Text>
            </>
          ) : item.strategic_intent ? (
            <>
              <Text color={COLORS.dim}> · </Text>
              <Text color={COLORS.text}>
                {truncate(item.strategic_intent, Math.max(12, contentWidth - 40))}
              </Text>
            </>
          ) : null}
        </Text>
        {filingLink ? (
          <Text color={COLORS.slate} underline>
            {filingLink}
          </Text>
        ) : null}
      </Box>

      {/* Live Filing Prose */}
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

      {/* Interactive Cross-Industry Historical Precedents */}
      <SectionRule
        label="HISTORICAL PRECEDENTS"
        rightTag={isCompact ? 'ENTER TO OPEN' : 'j/k SELECT · ENTER TO INSPECT'}
        rightColor={COLORS.coral}
        width={contentWidth}
      />

      {blocks.length === 0 ? (
        <Box flexShrink={0}>
          <Text color={COLORS.muted}>No matched historical precedents.</Text>
        </Box>
      ) : (
        blocks.map(({ prec: p, showSummary, showDelta, gapAfter }, idx) => {
          const isFocused = idx === selectedPrecedentIndex;
          const rowBg = isFocused ? COLORS.selectedBg : undefined;
          const rail = isFocused ? '▌ ' : '  ';
          const railColor = isFocused ? COLORS.coral : COLORS.dim;

          const st = issuerStatusStyle(p.issuer_status);
          const linkLabel = formatPrecedentLinkLabel(p.years);
          const formattedLink = p.edgar_url ? formatOsc8Link(linkLabel, p.edgar_url) : p.years ?? '';
          const rightBudget = st.label.length + 3 + linkLabel.length + 4;
          const nameMax = Math.max(18, contentWidth - rightBudget - 6);
          const labelName = `${p.company}${p.ticker ? ` (${p.ticker})` : ''}`;
          const isAdverse =
            p.episode_state.includes('Wind-Down') || p.episode_state.includes('Reversed');

          const sicCap = isCompact ? 20 : 38;
          const sicText = p.sic_industry ? truncate(p.sic_industry, sicCap) : '';
          const metaPrefixLen = 5 + p.domain.length + (sicText ? 3 + sicText.length : 0) + 3;
          const trajMax = Math.max(16, contentWidth - metaPrefixLen);
          const summaryClean = cleanOptionalProse(p.summary);

          return (
            <Box key={p.arc_id} flexDirection="column" flexShrink={0}>
              {/* Line 1: Focus Rail + Rank + Company + Status Pill + Formatted EDGAR Link */}
              <Box justifyContent="space-between">
                <Text backgroundColor={rowBg} wrap="truncate">
                  <Text backgroundColor={rowBg} color={railColor} bold>{rail}</Text>
                  <Text backgroundColor={rowBg} color={isFocused ? COLORS.coral : COLORS.muted} bold>
                    {idx + 1}.{' '}
                  </Text>
                  <Text backgroundColor={rowBg} bold color={isFocused ? COLORS.cream : COLORS.text}>
                    {truncate(labelName, nameMax)}
                  </Text>
                  <Text backgroundColor={rowBg}> </Text>
                  <Text backgroundColor={st.bg} color={st.fg} bold> {st.label} </Text>
                </Text>
                {p.edgar_url ? (
                  <Text backgroundColor={rowBg} color={COLORS.slate} underline>{formattedLink}</Text>
                ) : (
                  <Text backgroundColor={rowBg} color={COLORS.muted}>{formattedLink}</Text>
                )}
              </Box>

              {/* Line 2 (Optional): 1-line episode summary explaining WHAT this company actually did */}
              {showSummary && summaryClean ? (
                <Text backgroundColor={rowBg} wrap="truncate">
                  <Text backgroundColor={rowBg} color={railColor}>{rail}</Text>
                  <Text backgroundColor={rowBg} color={isFocused ? COLORS.text : COLORS.secondary}>
                    {'   '}{truncate(summaryClean, Math.max(20, contentWidth - 6))}
                  </Text>
                </Text>
              ) : null}

              {/* Line 3: Domain · SIC Industry · Trajectory & 8-K Milestones */}
              <Text backgroundColor={rowBg} wrap="truncate">
                <Text backgroundColor={rowBg} color={railColor}>{rail}</Text>
                <Text backgroundColor={rowBg} color={COLORS.muted}>   </Text>
                <Text
                  backgroundColor={rowBg}
                  color={p.domain === 'Outside-Industry' ? COLORS.slate : COLORS.amber}
                >
                  {p.domain}
                </Text>
                {sicText ? (
                  <Text backgroundColor={rowBg} color={COLORS.muted}> · {sicText}</Text>
                ) : null}
                <Text backgroundColor={rowBg} color={COLORS.dim}> · </Text>
                <Text
                  backgroundColor={rowBg}
                  color={isAdverse ? COLORS.coral : COLORS.secondary}
                >
                  {truncate(p.trajectory_and_milestones, trajMax)}
                </Text>
              </Text>

              {/* Line 4: Unpooled FY / Q Financial Delta */}
              {showDelta && p.financial_delta ? (
                <Box>
                  <Text backgroundColor={rowBg} color={railColor}>{rail}</Text>
                  <DeltaReadout delta={p.financial_delta} width={contentWidth - 2} />
                </Box>
              ) : null}

              {gapAfter ? <Text> </Text> : null}
            </Box>
          );
        })
      )}
    </TitledPanel>
  );
}
