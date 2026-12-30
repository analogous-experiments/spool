import React from 'react';
import { Box, Text } from 'ink';
import { formatCalendarDate, fullKindLabel, truncate, wrapText } from '../format.js';
import type { WireFeedItem } from '../types.js';
import { COLORS, kindColor } from './colors.js';
import { buildScrollRail, TitledPanel } from './primitives.js';

interface ListScreenProps {
  items: WireFeedItem[];
  selectedIndex: number;
  width: number;
  height: number;
  activeFilterLabel: string | null;
  searchQuery: string;
  searchActive: boolean;
}

export const LIST_FORM_COLUMN_WIDTH = 9;

export interface ListColumnWidths {
  isCompact: boolean;
  dateW: number;
  tickerW: number;
  formW: number;
  typeW: number;
  precColW: number;
  fixedLeftW: number;
  actionColW: number;
}

export function computeListColumnWidths(listWidth: number): ListColumnWidths {
  const isCompact = listWidth < 94;
  // Responsive column widths (clean down to 80-col terminals)
  const dateW = isCompact ? 7 : 8;
  const tickerW = isCompact ? 7 : 8;
  const formW = LIST_FORM_COLUMN_WIDTH; // fits SC 13D/A (8 chars) + 1 trailing spacer col
  const typeW = isCompact ? 13 : 17;
  const precColW = isCompact ? 7 : 10;
  const fixedLeftW = 2 + dateW + tickerW + formW + typeW;
  const actionColW = Math.max(18, listWidth - fixedLeftW - precColW - 1);
  return { isCompact, dateW, tickerW, formW, typeW, precColW, fixedLeftW, actionColW };
}

export function formatListFormCell(form: string, formW: number = LIST_FORM_COLUMN_WIDTH): string {
  return truncate(form, formW - 1).padEnd(formW);
}

function precedentCountLabel(item: WireFeedItem): string {
  const count = item.cohort.matched_cases || item.precedents.length;
  return count > 0 ? count.toLocaleString('en-US') : '—';
}

export function ListScreen({
  items,
  selectedIndex,
  width,
  height,
  activeFilterLabel,
  searchQuery,
  searchActive
}: ListScreenProps) {
  const innerLines = Math.max(8, height - 2);
  const contentWidth = Math.max(52, width - 4);
  const listWidth = contentWidth - 2; // reserve 2 cols for right-edge scroll rail
  const { isCompact, dateW, tickerW, formW, typeW, precColW, fixedLeftW, actionColW } =
    computeListColumnWidths(listWidth);

  const headerRows = searchActive ? 3 : 2;
  // 2 lines per filing + 1 blank breathing divider = 3 lines per slot
  const rowSlotLines = 3;
  const maxVisibleRows = Math.max(2, Math.floor((innerLines - headerRows) / rowSlotLines));

  const scrollStart = Math.max(
    0,
    Math.min(
      selectedIndex - Math.floor(maxVisibleRows / 2),
      Math.max(0, items.length - maxVisibleRows)
    )
  );
  const visibleItems = items.slice(scrollStart, scrollStart + maxVisibleRows);
  const railHeight = Math.max(3, innerLines - headerRows);
  const scrollRail = buildScrollRail(items.length, maxVisibleRows, scrollStart, railHeight);

  const panelTitle = activeFilterLabel ? activeFilterLabel.toUpperCase() : 'FILINGS';
  const posSubtitle = items.length > 0 ? `${selectedIndex + 1}/${items.length}` : '0';

  return (
    <TitledPanel title={panelTitle} subtitle={posSubtitle} width={width} height={height} accent>
      {/* Inline search bar when '/' is active */}
      {searchActive ? (
        <Box justifyContent="space-between" flexShrink={0}>
          <Text wrap="truncate">
            <Text bold color={COLORS.coral}>/ </Text>
            <Text color={COLORS.text}>{searchQuery}</Text>
            <Text backgroundColor={COLORS.cream} color={COLORS.darkInk}> </Text>
            {!searchQuery ? (
              <Text color={COLORS.dim}> type ticker, company, or keyword…</Text>
            ) : null}
          </Text>
          <Text color={COLORS.muted}>Enter apply · Esc clear</Text>
        </Box>
      ) : null}

      {/* Spacious named column header */}
      <Box flexShrink={0}>
        <Text color={COLORS.dim}>{'  '}</Text>
        <Text bold color={COLORS.muted}>{'DATE'.padEnd(dateW)}</Text>
        <Text bold color={COLORS.muted}>{'TICKER'.padEnd(tickerW)}</Text>
        <Text bold color={COLORS.muted}>{'FORM'.padEnd(formW)}</Text>
        <Text bold color={COLORS.muted}>{'TYPE'.padEnd(typeW)}</Text>
        <Text bold color={COLORS.muted}>{'DISCLOSURE'.padEnd(actionColW + 1)}</Text>
        <Text bold color={COLORS.muted}>
          {(isCompact ? 'CASES' : 'PRECEDENTS').padStart(precColW)}
        </Text>
      </Box>
      <Box flexShrink={0}>
        <Text color={COLORS.rule}>{'─'.repeat(contentWidth)}</Text>
      </Box>

      {visibleItems.length === 0 ? (
        <Box marginTop={2} flexShrink={0}>
          <Text color={COLORS.muted}>
            {searchQuery
              ? `No filings match "${searchQuery}". Press Esc to clear search.`
              : 'No filings match this filter. Press [0] to clear.'}
          </Text>
        </Box>
      ) : (
        <Box flexDirection="row" flexShrink={0}>
          <Box flexDirection="column" width={listWidth} flexShrink={0}>
            {visibleItems.map((item, offset) => {
              const idx = scrollStart + offset;
              const isSelected = idx === selectedIndex;
              const rowBg = isSelected ? COLORS.selectedBg : undefined;

              const dateCol = truncate(formatCalendarDate(item.filing_date), dateW - 1).padEnd(dateW);
              const rawSym = truncate(item.ticker ?? '—', tickerW - 2);
              const formCol = formatListFormCell(item.form, formW);
              const fullType = fullKindLabel(item.situation_kind, item.type_label);
              const typeCol = truncate(fullType, typeW - 1).padEnd(typeW);
              const tColor = kindColor(item.situation_kind);
              const actionLines = wrapText(item.action, actionColW, 2);
              const precText = precedentCountLabel(item).padStart(precColW);

              return (
                <Box key={item.id} flexDirection="column" flexShrink={0}>
                  {/* Line 1 */}
                  <Box>
                    <Text backgroundColor={rowBg} color={isSelected ? COLORS.coral : COLORS.dim} bold>
                      {isSelected ? '▌ ' : '  '}
                    </Text>
                    <Text backgroundColor={rowBg} color={isSelected ? COLORS.cream : COLORS.muted}>
                      {dateCol}
                    </Text>
                    {isSelected ? (
                      <>
                        <Text backgroundColor={COLORS.cream} color={COLORS.darkInk} bold>
                          {` ${rawSym} `}
                        </Text>
                        <Text backgroundColor={rowBg}>
                          {' '.repeat(Math.max(0, tickerW - rawSym.length - 2))}
                        </Text>
                      </>
                    ) : (
                      <Text backgroundColor={rowBg} color={COLORS.cream} bold>
                        {rawSym.padEnd(tickerW)}
                      </Text>
                    )}
                    <Text backgroundColor={rowBg} color={COLORS.slate}>{formCol}</Text>
                    <Text backgroundColor={rowBg} color={tColor} bold={isSelected}>{typeCol}</Text>
                    <Text backgroundColor={rowBg} color={isSelected ? COLORS.text : COLORS.secondary}>
                      {(actionLines[0] ?? '').padEnd(actionColW + 1)}
                    </Text>
                    <Text backgroundColor={rowBg} color={isSelected ? COLORS.slate : COLORS.muted}>
                      {precText}
                    </Text>
                  </Box>

                  {/* Line 2 */}
                  <Box>
                    <Text backgroundColor={rowBg} color={isSelected ? COLORS.coral : COLORS.dim}>
                      {isSelected ? '▌' : ' '}
                    </Text>
                    <Text backgroundColor={rowBg}>{' '.repeat(fixedLeftW - 1)}</Text>
                    <Text backgroundColor={rowBg} color={isSelected ? COLORS.text : COLORS.muted}>
                      {(actionLines[1] ?? '').padEnd(actionColW + 1 + precColW)}
                    </Text>
                  </Box>

                  {/* Subtle row breathing room */}
                  <Box>
                    <Text color={COLORS.dim}> </Text>
                  </Box>
                </Box>
              );
            })}
          </Box>

          {/* Right-edge scroll rail */}
          <Box flexDirection="column" width={2} alignItems="flex-end" flexShrink={0}>
            {scrollRail.slice(0, visibleItems.length * rowSlotLines).map((glyph, i) => (
              <Text key={i} color={glyph === '┃' ? COLORS.coral : COLORS.dim}>
                {glyph}
              </Text>
            ))}
          </Box>
        </Box>
      )}
    </TitledPanel>
  );
}
