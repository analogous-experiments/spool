import React from 'react';
import { Box, Text } from 'ink';
import {
  classifyMatchPredicates,
  cleanOptionalProse,
  formatCalendarDate,
  formatCohortScopeLabel,
  formatFilingLinkLabel,
  formatFinancialDelta,
  formatOsc8Link,
  formatPrecedentLinkLabel,
  fullKindLabel,
  getPrecedentCaseId,
  hasTensionCard,
  resolveCohortScope,
  truncate,
  wrapFullText,
  type ClassifiedPredicate
} from '../format.js';
import type { WireFeedItem } from '../types.js';
import {
  COLORS,
  cohortScopeColor,
  issuerStatusStyle,
  kindColor,
  PREDICATE_STYLES
} from './colors.js';
import {
  buildIssuerStatusRulerLines,
  buildPrecedentWindowTableLines,
  buildScrollRail,
  buildTensionCardLines,
  CohortBar,
  DeltaReadout,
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

function buildPredicateLines(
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
    <Box key={`pred-row-${rIdx}`} flexShrink={0}>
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

function pushLabeledWrapped(
  out: React.ReactNode[],
  keyPrefix: string,
  label: string,
  text: string,
  width: number,
  labelColor: string,
  bodyColor: string
): void {
  const prefix = `${label}: `;
  const lines = wrapFullText(`${prefix}${text}`, width);
  lines.forEach((line, idx) => {
    out.push(
      idx === 0 && line.startsWith(prefix) ? (
        <Text key={`${keyPrefix}-${idx}`}>
          <Text bold color={labelColor}>{prefix}</Text>
          <Text color={bodyColor}>{line.slice(prefix.length)}</Text>
        </Text>
      ) : (
        <Text key={`${keyPrefix}-${idx}`} color={bodyColor}>{line}</Text>
      )
    );
  });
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
  const fullContentWidth = Math.max(52, width - 4);
  const contentWidth = fullContentWidth - 2; // reserve 2 cols for right-edge scroll rail
  const isCompact = contentWidth < 88;

  const title = item.ticker ? `${item.ticker} · ${item.company}` : item.company;
  const items8k = item.eight_k_items.length > 0 ? ` · Items ${item.eight_k_items.join(', ')}` : '';
  const subtitle = `${item.form}${items8k} · ${formatCalendarDate(item.filing_date)}  (${index + 1}/${total})`;

  const fullType = fullKindLabel(item.situation_kind, item.type_label);
  const filingLinkLabel = formatFilingLinkLabel(item.form, item.filing_date);
  const filingLink = item.sec_url ? formatOsc8Link(filingLinkLabel, item.sec_url) : null;
  const motivationText = cleanOptionalProse(item.motivation);
  const expectedOutcomeText = cleanOptionalProse(item.expected_outcome);
  const cohortScope = resolveCohortScope(item);
  const cohortScopeLabel = formatCohortScopeLabel(cohortScope, item.cohort.cohort_scope_label);
  const scopeColor = cohortScopeColor(cohortScope);

  const precs = item.precedents.slice(0, 4);
  const itemTensionLines = buildTensionCardLines(item, contentWidth, { keyPrefix: 'item-tc' });
  const sharedPreds = classifyMatchPredicates(precs[0]?.match_basis);

  // Build flat exact-height virtual lines with ZERO prose truncation.
  const lines: React.ReactNode[] = [];

  // 1. Top meta row + formatted SEC link
  lines.push(
    <Box key="meta-top" justifyContent="space-between" width={contentWidth}>
      <Text>
        <Text bold color={COLORS.muted}>TYPE: </Text>
        <Text bold color={kindColor(item.situation_kind)}>{fullType}</Text>
        {item.strategic_intent ? (
          <>
            <Text color={COLORS.dim}>  ·  </Text>
            <Text bold color={COLORS.muted}>OBJECTIVE: </Text>
            <Text color={COLORS.text}>{item.strategic_intent}</Text>
          </>
        ) : null}
      </Text>
      {filingLink ? <Text color={COLORS.slate} underline>{filingLink}</Text> : null}
    </Box>
  );

  // 2. Concise headline when structured breakdown is present (full disclosure renders below precedents),
  //    or full untruncated ACTION / MOTIVATION / EXPECTED OUTCOME on fallback items without a breakdown.
  if (itemTensionLines.length > 0) {
    const headline = truncate(item.action, Math.max(20, contentWidth - 8));
    lines.push(
      <Text key="act-headline" wrap="truncate">
        <Text bold color={COLORS.cream}>ACTION: </Text>
        <Text color={COLORS.text}>{headline}</Text>
      </Text>
    );
    lines.push(<Text key="gap-1"> </Text>);
    lines.push(
      <SectionRule
        key="rule-breakdown"
        label="CASE BREAKDOWN"
        width={contentWidth}
      />
    );
    lines.push(...itemTensionLines);
    lines.push(<Text key="gap-tension"> </Text>);
  } else {
    pushLabeledWrapped(lines, 'act', 'ACTION', item.action, contentWidth, COLORS.cream, COLORS.text);
    if (motivationText) {
      pushLabeledWrapped(
        lines,
        'mot',
        'MOTIVATION',
        motivationText,
        contentWidth,
        COLORS.slate,
        COLORS.secondary
      );
    }
    if (expectedOutcomeText) {
      pushLabeledWrapped(
        lines,
        'exp',
        'EXPECTED OUTCOME',
        expectedOutcomeText,
        contentWidth,
        COLORS.sage,
        COLORS.secondary
      );
    }
    lines.push(<Text key="gap-1"> </Text>);
  }

  // 3. Full-bucket archive category ruler (companies.issuer_status ONLY — never drawn over 12 reranked matches).
  const archiveBucket = item.archive_bucket;
  const archiveRulerLines =
    archiveBucket && archiveBucket.total_arcs > 0
      ? buildIssuerStatusRulerLines(archiveBucket.issuer_status_counts, contentWidth, 'arch-isr')
      : [];
  const legacyFullCohort =
    itemTensionLines.length === 0 &&
    resolveCohortScope(item) === 'full_cohort' &&
    archiveRulerLines.length === 0;
  let cohortBarStart = -1;

  if (archiveRulerLines.length > 0 && archiveBucket) {
    lines.push(
      <SectionRule
        key="rule-archive"
        label={`ARCHIVE CATEGORY · ${archiveBucket.basis_label.toUpperCase()}`}
        rightTag={`${archiveBucket.total_arcs.toLocaleString('en-US')} CASES`}
        rightColor={COLORS.cream}
        width={contentWidth}
      />
    );
    lines.push(...archiveRulerLines);
    lines.push(<Text key="gap-2"> </Text>);
  } else if (legacyFullCohort) {
    lines.push(
      <SectionRule
        key="rule-cohort"
        label="ARCHIVE CATEGORY"
        rightTag={cohortScopeLabel}
        rightColor={scopeColor}
        width={contentWidth}
      />
    );
    if (sharedPreds.length > 0) {
      lines.push(...buildPredicateLines(sharedPreds, 'MATCHED ON: ', contentWidth));
    }
    cohortBarStart = lines.length;
    lines.push(<CohortBar key="cohort-bar-row" counts={item.cohort.episode_state_counts} width={contentWidth} />);
    lines.push(<Text key="gap-2"> </Text>);
  }

  // 4. Neutral multi-metric window context table + interactive closest precedents
  lines.push(
    <SectionRule
      key="rule-precs"
      label="CLOSEST PRECEDENTS"
      rightTag={isCompact ? 'ENTER TO OPEN' : 'j/k SELECT · ENTER TO INSPECT'}
      rightColor={COLORS.coral}
      width={contentWidth}
    />
  );

  if (precs.length > 0) {
    const tableLines = buildPrecedentWindowTableLines(
      precs,
      selectedPrecedentIndex,
      contentWidth,
      'prec-win-tbl'
    );
    if (tableLines.length > 0) {
      lines.push(...tableLines);
      lines.push(<Text key="gap-precs-tbl"> </Text>);
    }
  }

  const precRowRanges: Array<{ start: number; end: number }> = [];
  if (precs.length === 0) {
    lines.push(
      <Text key="no-precs" color={COLORS.muted}>No matched historical precedents.</Text>
    );
  } else {
    precs.forEach((p, idx) => {
      const start = lines.length;
      const isFocused = idx === selectedPrecedentIndex;
      const rowBg = isFocused ? COLORS.selectedBg : undefined;
      const rail = isFocused ? '▌ ' : '  ';
      const railColor = isFocused ? COLORS.coral : COLORS.dim;

      const st = issuerStatusStyle(p.issuer_status);
      const linkLabel = formatPrecedentLinkLabel(p.years);
      const formattedLink = p.edgar_url ? formatOsc8Link(linkLabel, p.edgar_url) : p.years ?? '';
      const labelName = `${p.company}${p.ticker ? ` (${p.ticker})` : ''}`;
      const isAdverse =
        p.episode_state.includes('Wind-Down') || p.episode_state.includes('Reversed');
      const summaryClean = cleanOptionalProse(p.summary);
      const precKey = `${getPrecedentCaseId(p) ?? p.company}-${idx}`;

      // Line 1: Rank + Company + Status Pill + EDGAR link
      lines.push(
        <Box key={`p-${precKey}-h`} justifyContent="space-between" width={contentWidth}>
          <Text backgroundColor={rowBg}>
            <Text backgroundColor={rowBg} color={railColor} bold>{rail}</Text>
            <Text backgroundColor={rowBg} color={isFocused ? COLORS.coral : COLORS.muted} bold>
              {idx + 1}.{' '}
            </Text>
            <Text backgroundColor={rowBg} bold color={isFocused ? COLORS.cream : COLORS.text}>
              {labelName}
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
      );

      const precTensionLines = buildTensionCardLines(p, contentWidth, {
        keyPrefix: `p-${precKey}-tc`,
        indent: '   ',
        rowBg,
        rail,
        railColor
      });
      const precHasTension = hasTensionCard(p);
      const precHasTensionTrajectory = Boolean(cleanOptionalProse(p.tension_trajectory));

      // Line 2+: Tension Card (wire_v2) or fallback wrapped episode summary (wire_v1)
      if (precTensionLines.length > 0) {
        lines.push(...precTensionLines);
      } else if (summaryClean) {
        const sumLines = wrapFullText(summaryClean, Math.max(20, contentWidth - 6));
        sumLines.forEach((sl, sIdx) => {
          lines.push(
            <Text key={`p-${precKey}-s-${sIdx}`} backgroundColor={rowBg}>
              <Text backgroundColor={rowBg} color={railColor}>{rail}</Text>
              <Text backgroundColor={rowBg} color={isFocused ? COLORS.text : COLORS.secondary}>
                {'   '}{sl}
              </Text>
            </Text>
          );
        });
      }

      // Line 3+: Domain · full SIC Industry (· full Trajectory when not already shown in Tension Card)
      const includeTrajectoryMeta = !precHasTension || !precHasTensionTrajectory;
      const metaFull = `${p.domain}${p.sic_industry ? ` · ${p.sic_industry}` : ''}${
        includeTrajectoryMeta && p.trajectory_and_milestones ? ` · ${p.trajectory_and_milestones}` : ''
      }`;
      const metaLines = wrapFullText(metaFull, Math.max(20, contentWidth - 6));
      metaLines.forEach((ml, mIdx) => {
        if (mIdx === 0 && ml.startsWith(p.domain)) {
          const rest = ml.slice(p.domain.length);
          lines.push(
            <Text key={`p-${precKey}-m-${mIdx}`} backgroundColor={rowBg}>
              <Text backgroundColor={rowBg} color={railColor}>{rail}</Text>
              <Text backgroundColor={rowBg}>{'   '}</Text>
              <Text
                backgroundColor={rowBg}
                color={p.domain === 'Outside-Industry' ? COLORS.slate : COLORS.amber}
              >
                {p.domain}
              </Text>
              <Text backgroundColor={rowBg} color={isAdverse ? COLORS.coral : COLORS.muted}>
                {rest}
              </Text>
            </Text>
          );
        } else {
          lines.push(
            <Text key={`p-${precKey}-m-${mIdx}`} backgroundColor={rowBg}>
              <Text backgroundColor={rowBg} color={railColor}>{rail}</Text>
              <Text backgroundColor={rowBg} color={isAdverse ? COLORS.coral : COLORS.muted}>
                {'   '}{ml}
              </Text>
            </Text>
          );
        }
      });

      // Line 4: Unpooled FY / Q financial delta
      if (p.financial_delta && formatFinancialDelta(p.financial_delta)) {
        lines.push(
          <Box key={`p-${precKey}-d`} width={contentWidth}>
            <Text backgroundColor={rowBg} color={railColor}>{rail}</Text>
            <DeltaReadout delta={p.financial_delta} width={contentWidth - 2} />
          </Box>
        );
      }

      const end = lines.length - 1;
      precRowRanges.push({ start, end });
      if (idx < precs.length - 1) {
        lines.push(<Text key={`p-${precKey}-gap`}> </Text>);
      }
    });
  }

  // 5. Full untruncated filing prose below precedents when CASE BREAKDOWN leads above the fold
  if (itemTensionLines.length > 0) {
    lines.push(<Text key="gap-disclosure"> </Text>);
    lines.push(
      <SectionRule
        key="rule-disclosure"
        label="FILING DISCLOSURE"
        rightTag={filingLinkLabel}
        rightColor={COLORS.slate}
        width={contentWidth}
      />
    );
    pushLabeledWrapped(lines, 'act-full', 'ACTION', item.action, contentWidth, COLORS.cream, COLORS.text);
    if (motivationText) {
      pushLabeledWrapped(
        lines,
        'mot-full',
        'MOTIVATION',
        motivationText,
        contentWidth,
        COLORS.slate,
        COLORS.secondary
      );
    }
    if (expectedOutcomeText) {
      pushLabeledWrapped(
        lines,
        'exp-full',
        'EXPECTED OUTCOME',
        expectedOutcomeText,
        contentWidth,
        COLORS.sage,
        COLORS.secondary
      );
    }
  }

  // Exact visual row count accounting for legacy CohortBar occupying 2 rows when rendered
  const rowHeightOf = (idx: number) => (idx === cohortBarStart ? 2 : 1);
  const prefixVisualY: number[] = [];
  let totalVisualLines = 0;
  for (let i = 0; i < lines.length; i++) {
    prefixVisualY.push(totalVisualLines);
    totalVisualLines += rowHeightOf(i);
  }

  // Auto-scroll smoothly so the focused precedent is ALWAYS 100% visible while starting at top (0) when possible.
  // When focusing the last precedent, reveal trailing FILING DISCLOSURE without pushing that precedent off the top.
  let scrollVisualStart = 0;
  const focusedRange = precRowRanges[selectedPrecedentIndex];
  if (totalVisualLines > innerLines && focusedRange) {
    const focusBottom = prefixVisualY[focusedRange.end]! + rowHeightOf(focusedRange.end);
    const focusTop = prefixVisualY[focusedRange.start]!;
    if (focusBottom > innerLines) {
      scrollVisualStart = Math.min(
        Math.max(0, totalVisualLines - innerLines),
        Math.max(0, focusBottom - innerLines)
      );
    }
    if (selectedPrecedentIndex === precs.length - 1 && totalVisualLines > focusBottom) {
      const trailing = totalVisualLines - focusBottom;
      const maxWithoutHidingFocus = Math.max(scrollVisualStart, focusTop);
      scrollVisualStart = Math.min(
        Math.max(0, totalVisualLines - innerLines),
        Math.min(scrollVisualStart + trailing, maxWithoutHidingFocus)
      );
    }
    if (focusTop < scrollVisualStart) {
      scrollVisualStart = focusTop;
    }
  }

  // Slice nodes fitting cleanly inside innerLines
  const visibleNodes: React.ReactNode[] = [];
  let usedVis = 0;
  for (let i = 0; i < lines.length; i++) {
    const y = prefixVisualY[i]!;
    const h = rowHeightOf(i);
    if (y + h <= scrollVisualStart) continue;
    if (usedVis + h > innerLines) break;
    visibleNodes.push(lines[i]);
    usedVis += h;
  }

  const scrollRail = buildScrollRail(totalVisualLines, innerLines, scrollVisualStart, innerLines);

  return (
    <TitledPanel title={title} subtitle={subtitle} width={width} height={height} accent>
      <Box flexDirection="row" flexShrink={0}>
        <Box flexDirection="column" width={contentWidth} flexShrink={0}>
          {visibleNodes}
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
