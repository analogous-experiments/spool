import React from 'react';
import { Box, Text } from 'ink';
import { formatOsc8Link, fullKindLabel } from '../format.js';
import type { StoredCredentials, WireFilterOption, WireMePayload } from '../types.js';
import { COLORS, kindColor } from './colors.js';
import { KeyCap } from './primitives.js';

export function FilterModal({
  options,
  countsByKind,
  totalCount,
  activeIdx,
  cursorIdx,
  width,
  height
}: {
  options: WireFilterOption[];
  countsByKind: Record<string, number>;
  totalCount: number;
  activeIdx: number | null;
  cursorIdx: number; // 0 = All Filings, 1..8 = options[idx - 1]
  width: number;
  height: number;
}) {
  const cardW = Math.min(52, Math.max(38, width - 10));

  const rows: Array<{
    keyNum: number;
    label: string;
    count: number;
    color: string;
    isActive: boolean;
  }> = [
    {
      keyNum: 0,
      label: 'All Filings',
      count: totalCount,
      color: COLORS.cream,
      isActive: activeIdx === null
    },
    ...options.slice(0, 8).map((opt, idx) => ({
      keyNum: idx + 1,
      label: fullKindLabel(opt.key, opt.label),
      count: countsByKind[opt.key] ?? 0,
      color: kindColor(opt.key),
      isActive: activeIdx === idx
    }))
  ];

  return (
    <Box width={width} height={height} alignItems="center" justifyContent="center">
      <Box
        width={cardW}
        flexDirection="column"
        borderStyle="round"
        borderColor={COLORS.borderActive}
        paddingX={2}
        paddingY={1}
      >
        <Box justifyContent="space-between" marginBottom={1}>
          <Text bold color={COLORS.cream}>FILTER BY TYPE</Text>
          <Text color={COLORS.muted}>0–8 or Enter</Text>
        </Box>

        {rows.map((row, idx) => {
          const isCursor = idx === cursorIdx;
          const rowBg = isCursor ? COLORS.selectedBg : undefined;
          const labelCol = row.label.padEnd(cardW - 16);
          return (
            <Box key={row.keyNum} justifyContent="space-between">
              <Text backgroundColor={rowBg}>
                <Text backgroundColor={rowBg} color={isCursor ? COLORS.coral : COLORS.dim} bold>
                  {isCursor ? '▌ ' : '  '}
                </Text>
                <Text backgroundColor={rowBg} color={COLORS.muted}>{row.keyNum}  </Text>
                <Text backgroundColor={rowBg} color={row.color} bold={isCursor || row.isActive}>
                  {labelCol}
                </Text>
                <Text backgroundColor={rowBg} color={row.isActive ? COLORS.sage : COLORS.muted}>
                  {row.isActive ? '● ' : '  '}
                </Text>
                <Text backgroundColor={rowBg} color={COLORS.muted}>
                  {String(row.count).padStart(3)}
                </Text>
              </Text>
            </Box>
          );
        })}

        <Box marginTop={1} gap={2}>
          <KeyCap k="Enter" label="select" />
          <KeyCap k="Esc" label="cancel" />
        </Box>
      </Box>
    </Box>
  );
}

export function AccountModal({
  creds,
  me,
  loggingIn,
  loginUrl,
  width,
  height
}: {
  creds: StoredCredentials | null;
  me: WireMePayload | null;
  loggingIn: boolean;
  loginUrl: string | null;
  width: number;
  height: number;
}) {
  const cardW = Math.min(56, Math.max(42, width - 10));
  const rawTier = me?.user.tier ?? creds?.user_tier ?? '';
  const tierLabel = rawTier ? rawTier.charAt(0).toUpperCase() + rawTier.slice(1) : 'Free';

  return (
    <Box width={width} height={height} alignItems="center" justifyContent="center">
      <Box
        width={cardW}
        flexDirection="column"
        borderStyle="round"
        borderColor={COLORS.borderActive}
        paddingX={3}
        paddingY={1}
      >
        <Box justifyContent="space-between" marginBottom={1}>
          <Text bold color={COLORS.cream}>ACCOUNT</Text>
          <Text color={COLORS.muted}>Spool</Text>
        </Box>

        {creds ? (
          <Box flexDirection="column" flexShrink={0}>
            <Text>
              <Text bold color={COLORS.muted}>Email      </Text>
              <Text bold color={COLORS.text}>{me?.user.email ?? creds.user_email ?? 'Signed in'}</Text>
            </Text>
            <Text>
              <Text bold color={COLORS.muted}>Plan       </Text>
              <Text color={COLORS.cream}>{tierLabel}</Text>
            </Text>
            {me ? (
              <Text>
                <Text bold color={COLORS.muted}>Refreshes  </Text>
                <Text color={COLORS.sage}>{me.usage.used} / {me.usage.limit} today</Text>
              </Text>
            ) : null}
            <Text>
              <Text bold color={COLORS.muted}>Session    </Text>
              <Text color={COLORS.secondary}>Active until {creds.expires_at.slice(0, 10)}</Text>
            </Text>
          </Box>
        ) : (
          <Box flexDirection="column" flexShrink={0}>
            <Text bold color={COLORS.coral}>Not signed in</Text>
            <Text color={COLORS.secondary}>Press [s] to sign in to Spool in your browser.</Text>
            {loggingIn && loginUrl ? (
              <Box marginTop={1} flexDirection="column">
                <Text color={COLORS.cream}>Waiting for browser sign-in…</Text>
                <Text color={COLORS.slate} underline>
                  {formatOsc8Link('Open sign-in page in browser', loginUrl)}
                </Text>
              </Box>
            ) : null}
          </Box>
        )}

        <Box gap={2} marginTop={2} flexShrink={0}>
          <KeyCap k="s" label={creds ? 'Switch account' : 'Sign in'} />
          {creds ? <KeyCap k="x" label="Sign out" /> : null}
          <KeyCap k="Esc" label="Close" />
        </Box>
      </Box>
    </Box>
  );
}
