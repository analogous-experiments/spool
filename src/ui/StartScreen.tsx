import React, { useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import { formatOsc8Link } from '../format.js';
import { COLORS } from './colors.js';
import { KeyCap } from './primitives.js';

interface StartScreenProps {
  width: number;
  height: number;
  loading: boolean;
  loggingIn: boolean;
  loginUrl: string | null;
  errorMsg: string | null;
}

const SPINNER = ['◐', '◓', '◑', '◒'] as const;

const SPOOL_MARK = [
  '  ╭─────────╮',
  '  │ ◉ ─── ◉ │   S P O O L',
  '  ╰─────────╯'
] as const;

export function StartScreen({
  width,
  height,
  loading,
  loggingIn,
  loginUrl,
  errorMsg
}: StartScreenProps) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!loading && !loggingIn) return;
    const timer = setInterval(() => setTick((t) => (t + 1) % SPINNER.length), 140);
    return () => clearInterval(timer);
  }, [loading, loggingIn]);

  const cardW = Math.min(64, Math.max(40, width - 6));
  const spin = SPINNER[tick];

  return (
    <Box
      width={width}
      height={height}
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
    >
      <Box
        width={cardW}
        flexDirection="column"
        borderStyle="round"
        borderColor={COLORS.borderActive}
        paddingX={3}
        paddingY={2}
      >
        {/* Spool tactile mark + quiet byline */}
        <Box flexDirection="column" alignItems="flex-start">
          <Text color={COLORS.coral}>{SPOOL_MARK[0]}</Text>
          <Text>
            <Text color={COLORS.coral}>  │ </Text>
            <Text color={COLORS.cream} bold>◉</Text>
            <Text color={COLORS.rule}> ─── </Text>
            <Text color={COLORS.cream} bold>◉</Text>
            <Text color={COLORS.coral}> │   </Text>
            <Text color={COLORS.text} bold>S P O O L</Text>
          </Text>
          <Text>
            <Text color={COLORS.coral}>{SPOOL_MARK[2]}</Text>
            <Text color={COLORS.muted}>   by Slinky</Text>
          </Text>
        </Box>

        <Box marginTop={1}>
          <Text color={COLORS.rule}>{'─'.repeat(Math.max(10, cardW - 8))}</Text>
        </Box>

        <Box marginTop={1} flexDirection="column" gap={1}>
          <Text color={COLORS.secondary}>
            Recent SEC filings paired with cross-industry historical precedents.
          </Text>

          {errorMsg ? (
            <Box flexDirection="column" marginTop={1}>
              <Text color={COLORS.coral} bold>{errorMsg}</Text>
              <Box marginTop={1} gap={2}>
                <KeyCap k="r" label="retry" />
                <KeyCap k="l" label="account" />
                <KeyCap k="q" label="quit" />
              </Box>
            </Box>
          ) : loggingIn ? (
            <Box flexDirection="column" marginTop={1}>
              <Text color={COLORS.cream}>
                {spin} Waiting for browser sign-in…
              </Text>
              {loginUrl ? (
                <Text color={COLORS.slate} underline>
                  {formatOsc8Link('Open sign-in page in browser', loginUrl)}
                </Text>
              ) : null}
            </Box>
          ) : (
            <Box marginTop={1}>
              <Text color={COLORS.cream}>{spin} Unspooling recent filings…</Text>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}
