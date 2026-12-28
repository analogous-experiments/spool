import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import { fetchWireFeed, fetchWireMe, logoutWireSession, WireApiError } from '../api.js';
import { runLoopbackLogin } from '../auth.js';
import { clearCredentials, getApiBaseUrl, getWebBaseUrl, loadCredentials } from '../config.js';
import {
  buildAgentPrompt,
  buildPrecedentCard,
  buildPrecedentCaseCard,
  buildPrecedentCasePrompt,
  copyToClipboard,
  fullKindLabel,
  openHttpsUrl,
  truncate
} from '../format.js';
import type { StoredCredentials, WireFeedItem, WireFeedPayload, WireMePayload } from '../types.js';
import { COLORS, kindColor } from './colors.js';
import { DetailScreen } from './DetailScreen.js';
import { ListScreen } from './ListScreen.js';
import { AccountModal, FilterModal } from './Modals.js';
import { PrecedentScreen } from './PrecedentScreen.js';
import { KeyCap } from './primitives.js';
import { StartScreen } from './StartScreen.js';

type ActiveScreen = 'start' | 'list' | 'detail' | 'precedent';
type ActiveOverlay = 'none' | 'filter' | 'account';

interface AppProps {
  initialCredentials: StoredCredentials | null;
}

export function App({ initialCredentials }: AppProps) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const columns = Math.max(76, stdout.columns || 124);
  const rows = Math.max(24, stdout.rows || 36);
  const compactFooter = columns < 104;

  const [creds, setCreds] = useState<StoredCredentials | null>(initialCredentials);
  const [feed, setFeed] = useState<WireFeedPayload | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [me, setMe] = useState<WireMePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loggingIn, setLoggingIn] = useState<boolean>(false);
  const [loginUrl, setLoginUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [screen, setScreen] = useState<ActiveScreen>('start');
  const [overlay, setOverlay] = useState<ActiveOverlay>('none');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [selectedPrecedentIndex, setSelectedPrecedentIndex] = useState<number>(0);
  const [precedentScroll, setPrecedentScroll] = useState<number>(0);
  const [activeFilterIdx, setActiveFilterIdx] = useState<number | null>(null);
  const [filterCursor, setFilterCursor] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchActive, setSearchActive] = useState<boolean>(false);

  const loadFeed = useCallback(
    async (activeCreds: StoredCredentials | null, currentEtag?: string | null) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const result = await fetchWireFeed(activeCreds?.access_token ?? null, {
          etag: currentEtag ?? null,
          apiBaseUrl: activeCreds?.api_base_url || getApiBaseUrl()
        });
        if (result.notModified) {
          setToastMsg('Up to date');
        } else {
          setFeed(result.payload);
          setEtag(result.etag);
          setScreen((cur) => (cur === 'start' ? 'list' : cur));
          setToastMsg(null);
        }
      } catch (err: unknown) {
        if (err instanceof WireApiError && err.status === 401 && activeCreds) {
          clearCredentials();
          setCreds(null);
          setMe(null);
          try {
            const fallback = await fetchWireFeed(null, { apiBaseUrl: getApiBaseUrl() });
            if (!fallback.notModified) {
              setFeed(fallback.payload);
              setEtag(fallback.etag);
              setScreen((cur) => (cur === 'start' ? 'list' : cur));
              setToastMsg('Session expired · press l to sign in');
              return;
            }
          } catch {
            // Fall through to error state below.
          }
        }
        const msg = err instanceof Error ? err.message : 'Unable to load filings.';
        setErrorMsg(msg);
        setToastMsg(msg);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loadAccount = useCallback(async (activeCreds: StoredCredentials) => {
    try {
      const info = await fetchWireMe(
        activeCreds.access_token,
        activeCreds.api_base_url || getApiBaseUrl()
      );
      setMe(info);
    } catch {
      setMe(null);
    }
  }, []);

  const triggerLogin = useCallback(async () => {
    if (loggingIn) return;
    setLoggingIn(true);
    setErrorMsg(null);
    try {
      const nextCreds = await runLoopbackLogin({
        apiBaseUrl: getApiBaseUrl(),
        webBaseUrl: getWebBaseUrl(),
        onLoginUrl: (url) => setLoginUrl(url)
      });
      setCreds(nextCreds);
      setLoginUrl(null);
      setOverlay('none');
      await Promise.all([loadFeed(nextCreds, null), loadAccount(nextCreds)]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setErrorMsg(msg);
      setToastMsg(msg);
    } finally {
      setLoggingIn(false);
    }
  }, [loadAccount, loadFeed, loggingIn]);

  const triggerLogout = useCallback(async () => {
    if (!creds) return;
    await logoutWireSession(creds.access_token, creds.api_base_url || getApiBaseUrl());
    clearCredentials();
    setCreds(null);
    setMe(null);
    setOverlay('none');
    setToastMsg('Signed out');
  }, [creds]);

  useEffect(() => {
    void loadFeed(initialCredentials, null);
    if (initialCredentials) {
      void loadAccount(initialCredentials);
    }
  }, [initialCredentials, loadAccount, loadFeed]);

  const filterOptions = feed?.filters ?? [];
  const activeFilter = activeFilterIdx !== null ? filterOptions[activeFilterIdx] ?? null : null;
  const activeFilterLabel = activeFilter ? fullKindLabel(activeFilter.key, activeFilter.label) : null;

  const countsByKind = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of feed?.items ?? []) {
      counts[item.situation_kind] = (counts[item.situation_kind] ?? 0) + 1;
    }
    return counts;
  }, [feed]);

  const filteredItems: WireFeedItem[] = useMemo(() => {
    const all = feed?.items ?? [];
    const byKind = activeFilter
      ? all.filter((item) => item.situation_kind === activeFilter.key)
      : all;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byKind;
    return byKind.filter((item) => {
      const haystack = [
        item.ticker ?? '',
        item.company,
        item.form,
        fullKindLabel(item.situation_kind, item.type_label),
        item.strategic_intent ?? '',
        item.action
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [feed, activeFilter, searchQuery]);

  useEffect(() => {
    if (selectedIndex >= filteredItems.length) {
      setSelectedIndex(Math.max(0, filteredItems.length - 1));
    }
  }, [filteredItems.length, selectedIndex]);

  const selectedItem = filteredItems[selectedIndex] ?? null;
  const itemPrecedents = selectedItem?.precedents.slice(0, 4) ?? [];

  useEffect(() => {
    if (selectedPrecedentIndex >= itemPrecedents.length) {
      setSelectedPrecedentIndex(Math.max(0, itemPrecedents.length - 1));
    }
  }, [itemPrecedents.length, selectedPrecedentIndex]);

  const selectedPrecedent = itemPrecedents[selectedPrecedentIndex] ?? null;

  const applyFilterChoice = useCallback(
    (choice: number) => {
      if (choice === 0) {
        setActiveFilterIdx(null);
        setSelectedIndex(0);
        setSelectedPrecedentIndex(0);
        setToastMsg(null);
      } else {
        const idx = choice - 1;
        if (filterOptions[idx]) {
          setActiveFilterIdx(idx);
          setSelectedIndex(0);
          setSelectedPrecedentIndex(0);
          setToastMsg(null);
        }
      }
      setOverlay('none');
    },
    [filterOptions]
  );

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit();
      return;
    }

    // 1. Overlays take input priority
    if (overlay === 'account') {
      if (key.escape || input === 'q' || input === 'l') {
        setOverlay('none');
      } else if (input === 's') {
        void triggerLogin();
      } else if (input === 'x' && creds) {
        void triggerLogout();
      }
      return;
    }

    if (overlay === 'filter') {
      const maxRow = Math.min(8, filterOptions.length);
      if (key.escape || input === 'f' || input === 'q') {
        setOverlay('none');
      } else if (input === 'j' || key.downArrow) {
        setFilterCursor((c) => Math.min(c + 1, maxRow));
      } else if (input === 'k' || key.upArrow) {
        setFilterCursor((c) => Math.max(c - 1, 0));
      } else if (key.return) {
        applyFilterChoice(filterCursor);
      } else if (/^[0-8]$/.test(input)) {
        const num = Number(input);
        if (num <= maxRow) applyFilterChoice(num);
      }
      return;
    }

    // 2. Inline search input on List screen
    if (screen === 'list' && searchActive) {
      if (key.escape) {
        setSearchQuery('');
        setSearchActive(false);
        setSelectedIndex(0);
      } else if (key.return) {
        setSearchActive(false);
      } else if (key.backspace || key.delete) {
        setSearchQuery((q) => q.slice(0, -1));
        setSelectedIndex(0);
      } else if (input && !key.ctrl && !key.meta && input.length === 1 && input >= ' ') {
        setSearchQuery((q) => (q.length < 40 ? q + input : q));
        setSelectedIndex(0);
      }
      return;
    }

    // 3. Start Screen (loading / error)
    if (screen === 'start') {
      if (input === 'q') {
        exit();
      } else if (input === 'l') {
        setOverlay('account');
      } else if (input === 'r') {
        void loadFeed(creds, null);
      }
      return;
    }

    // 4. Global keys across List / Detail / Precedent
    if (input === 'q') {
      exit();
      return;
    }
    if (input === 'l') {
      setOverlay('account');
      if (creds) void loadAccount(creds);
      return;
    }
    if (input === 'r') {
      const latest = creds ?? loadCredentials();
      setCreds(latest);
      setToastMsg('Refreshing…');
      void loadFeed(latest, etag);
      if (latest) void loadAccount(latest);
      return;
    }

    // 5. Level 3 — Precedent Case Dossier screen (j/k scrolls full wrapped text, [/] cycles cases)
    if (screen === 'precedent') {
      if (key.escape || key.backspace || key.delete || input === 'h') {
        setPrecedentScroll(0);
        setScreen('detail');
        return;
      }
      if (input === 'j' || key.downArrow) {
        setPrecedentScroll((s) => s + 1);
        return;
      }
      if (input === 'k' || key.upArrow) {
        setPrecedentScroll((s) => Math.max(0, s - 1));
        return;
      }
      if (input === 'd' || key.pageDown) {
        setPrecedentScroll((s) => s + 8);
        return;
      }
      if (input === 'u' || key.pageUp) {
        setPrecedentScroll((s) => Math.max(0, s - 8));
        return;
      }
      if (input === ']') {
        setSelectedPrecedentIndex((p) => Math.min(p + 1, Math.max(0, itemPrecedents.length - 1)));
        setPrecedentScroll(0);
        return;
      }
      if (input === '[') {
        setSelectedPrecedentIndex((p) => Math.max(p - 1, 0));
        setPrecedentScroll(0);
        return;
      }
      if (input === 'o' && selectedPrecedent) {
        const ok = openHttpsUrl(selectedPrecedent.edgar_url);
        setToastMsg(
          ok
            ? `Opened ${selectedPrecedent.ticker ?? selectedPrecedent.company}`
            : 'No EDGAR link'
        );
        return;
      }
      if (/^[1-4]$/.test(input) && selectedPrecedent) {
        const m = (selectedPrecedent.timeline ?? [])[Number(input) - 1];
        if (m?.sec_url) {
          const ok = openHttpsUrl(m.sec_url);
          setToastMsg(ok ? `Opened ${m.form} (${m.date})` : 'Unable to open link');
        }
        return;
      }
      if (input === 's' && selectedItem && selectedPrecedent) {
        void copyToClipboard(buildPrecedentCaseCard(selectedItem, selectedPrecedent)).then((ok) =>
          setToastMsg(
            ok
              ? `Copied case card for ${selectedPrecedent.ticker ?? selectedPrecedent.company}`
              : 'Clipboard unavailable'
          )
        );
        return;
      }
      if (input === 'c' && selectedItem && selectedPrecedent) {
        void copyToClipboard(buildPrecedentCasePrompt(selectedItem, selectedPrecedent)).then((ok) =>
          setToastMsg(
            ok
              ? `Copied MCP prompt for ${selectedPrecedent.ticker ?? selectedPrecedent.company}`
              : 'Clipboard unavailable'
          )
        );
      }
      return;
    }

    // 6. Level 2 — Filing Dossier screen (j/k selects precedents, [/] steps filings, Enter drills down)
    if (screen === 'detail') {
      if (key.escape || key.backspace || key.delete || input === 'h') {
        setScreen('list');
        return;
      }
      if (input === 'j' || key.downArrow) {
        setSelectedPrecedentIndex((p) => Math.min(p + 1, Math.max(0, itemPrecedents.length - 1)));
        return;
      }
      if (input === 'k' || key.upArrow) {
        setSelectedPrecedentIndex((p) => Math.max(p - 1, 0));
        return;
      }
      if (input === ']') {
        setSelectedIndex((prev) => Math.min(prev + 1, Math.max(0, filteredItems.length - 1)));
        setSelectedPrecedentIndex(0);
        return;
      }
      if (input === '[') {
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
        setSelectedPrecedentIndex(0);
        return;
      }
      if (/^[1-4]$/.test(input)) {
        const target = Number(input) - 1;
        if (itemPrecedents[target]) {
          setSelectedPrecedentIndex(target);
        }
        return;
      }
      if (key.return && selectedPrecedent) {
        setPrecedentScroll(0);
        setScreen('precedent');
        return;
      }
      if (input === 'o' && selectedItem) {
        const ok = openHttpsUrl(selectedItem.sec_url);
        setToastMsg(ok ? `Opened ${selectedItem.ticker ?? selectedItem.company}` : 'No EDGAR link');
        return;
      }
      if (input === 's' && selectedItem) {
        void copyToClipboard(buildPrecedentCard(selectedItem)).then((ok) =>
          setToastMsg(
            ok
              ? `Copied card for ${selectedItem.ticker ?? selectedItem.company}`
              : 'Clipboard unavailable'
          )
        );
        return;
      }
      if (input === 'c' && selectedItem) {
        void copyToClipboard(buildAgentPrompt(selectedItem)).then((ok) =>
          setToastMsg(
            ok
              ? `Copied MCP prompt for ${selectedItem.ticker ?? selectedItem.company}`
              : 'Clipboard unavailable'
          )
        );
      }
      return;
    }

    // 7. Level 1 — List screen
    if (input === 'j' || key.downArrow) {
      setSelectedIndex((prev) => Math.min(prev + 1, Math.max(0, filteredItems.length - 1)));
      return;
    }
    if (input === 'k' || key.upArrow) {
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
      return;
    }
    if (input === 'o' && selectedItem) {
      const ok = openHttpsUrl(selectedItem.sec_url);
      setToastMsg(ok ? `Opened ${selectedItem.ticker ?? selectedItem.company}` : 'No EDGAR link');
      return;
    }
    if (input === 's' && selectedItem) {
      void copyToClipboard(buildPrecedentCard(selectedItem)).then((ok) =>
        setToastMsg(
          ok
            ? `Copied card for ${selectedItem.ticker ?? selectedItem.company}`
            : 'Clipboard unavailable'
        )
      );
      return;
    }
    if (input === 'c' && selectedItem) {
      void copyToClipboard(buildAgentPrompt(selectedItem)).then((ok) =>
        setToastMsg(
          ok
            ? `Copied MCP prompt for ${selectedItem.ticker ?? selectedItem.company}`
            : 'Clipboard unavailable'
        )
      );
      return;
    }
    if (input === '/') {
      setSearchActive(true);
      return;
    }
    if (key.escape && searchQuery) {
      setSearchQuery('');
      setSelectedIndex(0);
      return;
    }
    if (key.return && selectedItem) {
      setSelectedPrecedentIndex(0);
      setScreen('detail');
      return;
    }
    if (input === 'f') {
      setFilterCursor(activeFilterIdx === null ? 0 : activeFilterIdx + 1);
      setOverlay('filter');
      return;
    }
    if (input === '0' && activeFilterIdx !== null) {
      setActiveFilterIdx(null);
      setSelectedIndex(0);
      setToastMsg(null);
    }
  });

  if (screen === 'start' && overlay === 'none') {
    return (
      <StartScreen
        width={columns}
        height={Math.max(20, rows - 1)}
        loading={loading}
        loggingIn={loggingIn}
        loginUrl={loginUrl}
        errorMsg={errorMsg}
      />
    );
  }

  const bodyHeight = Math.max(16, rows - 2);

  return (
    <Box flexDirection="column" width={columns}>
      {/* Clean Minimal Top Bar */}
      <Box justifyContent="space-between" width={columns}>
        <Box gap={1}>
          <Text backgroundColor={COLORS.coral} color={COLORS.darkInk} bold> SPOOL </Text>
          {activeFilter && activeFilterLabel ? (
            <Text backgroundColor={kindColor(activeFilter.key)} color={COLORS.darkInk} bold>
              {' '}{activeFilterLabel} ×{' '}
            </Text>
          ) : (
            <Text color={COLORS.muted}>by Slinky</Text>
          )}
          {searchQuery && !searchActive ? (
            <Text backgroundColor={COLORS.cream} color={COLORS.darkInk} bold>
              {' '}/{truncate(searchQuery, 18)} ×{' '}
            </Text>
          ) : null}
          {toastMsg ? (
            <Text color={errorMsg ? COLORS.coral : COLORS.sage}>
              · {truncate(toastMsg, Math.max(14, columns - 54))}
            </Text>
          ) : null}
        </Box>
        <Box>
          {creds ? (
            <Text color={COLORS.sage}>
              ● <Text color={COLORS.muted}>{truncate(creds.user_email ?? 'signed in', 24)}</Text>
            </Text>
          ) : null}
        </Box>
      </Box>

      {/* Main View or Centered Modal */}
      {overlay === 'account' ? (
        <AccountModal
          creds={creds}
          me={me}
          loggingIn={loggingIn}
          loginUrl={loginUrl}
          width={columns}
          height={bodyHeight}
        />
      ) : overlay === 'filter' ? (
        <FilterModal
          options={filterOptions}
          countsByKind={countsByKind}
          totalCount={feed?.items.length ?? 0}
          activeIdx={activeFilterIdx}
          cursorIdx={filterCursor}
          width={columns}
          height={bodyHeight}
        />
      ) : screen === 'precedent' && selectedItem && selectedPrecedent ? (
        <PrecedentScreen
          item={selectedItem}
          precedent={selectedPrecedent}
          precedentIndex={selectedPrecedentIndex}
          precedentTotal={itemPrecedents.length}
          scrollOffset={precedentScroll}
          width={columns}
          height={bodyHeight}
        />
      ) : screen === 'detail' && selectedItem ? (
        <DetailScreen
          item={selectedItem}
          index={selectedIndex}
          total={filteredItems.length}
          selectedPrecedentIndex={selectedPrecedentIndex}
          width={columns}
          height={bodyHeight}
        />
      ) : (
        <ListScreen
          items={filteredItems}
          selectedIndex={selectedIndex}
          width={columns}
          height={bodyHeight}
          activeFilterLabel={activeFilterLabel}
          searchQuery={searchQuery}
          searchActive={searchActive}
        />
      )}

      {/* Context-Aware Keycap Footer */}
      <Box justifyContent="space-between" paddingX={1} width={columns}>
        <Box gap={1}>
          {overlay === 'filter' ? (
            <>
              <KeyCap k="j/k" label="move" />
              <KeyCap k="0–8" label="pick" />
              <KeyCap k="Enter" label="apply" />
              <KeyCap k="Esc" label="cancel" />
            </>
          ) : overlay === 'account' ? (
            <>
              <KeyCap k="s" label={creds ? 'switch account' : 'sign in'} />
              {creds ? <KeyCap k="x" label="sign out" /> : null}
              <KeyCap k="Esc" label="close" />
            </>
          ) : searchActive ? (
            <>
              <KeyCap k="Enter" label="apply" />
              <KeyCap k="Esc" label="clear" />
            </>
          ) : screen === 'precedent' ? (
            <>
              <KeyCap k="Esc" label="back" />
              <KeyCap k="j/k" label="scroll" />
              <KeyCap k="[/]" label="case" />
              <KeyCap k="o" label="EDGAR" />
              {!compactFooter ? <KeyCap k="1–4" label="filing" /> : null}
              <KeyCap k="s" label="share" />
              <KeyCap k="c" label="MCP" />
              <KeyCap k="q" label="quit" />
            </>
          ) : screen === 'detail' ? (
            <>
              <KeyCap k="Esc" label="back" />
              <KeyCap k="j/k" label="precedent" />
              <KeyCap k="Enter" label="drill in" />
              {!compactFooter ? <KeyCap k="[/]" label="filing" /> : null}
              <KeyCap k="o" label="EDGAR" />
              <KeyCap k="s" label="share" />
              <KeyCap k="c" label="MCP" />
              <KeyCap k="q" label="quit" />
            </>
          ) : (
            <>
              <KeyCap k="j/k" label="move" />
              <KeyCap k="Enter" label="open" />
              <KeyCap k="/" label="search" />
              <KeyCap k="f" label="filter" />
              <KeyCap k="s" label="share" />
              {!compactFooter ? (
                <>
                  <KeyCap k="o" label="EDGAR" />
                  <KeyCap k="c" label="MCP" />
                  <KeyCap k="l" label="account" />
                  <KeyCap k="r" label="refresh" />
                </>
              ) : null}
              <KeyCap k="q" label="quit" />
            </>
          )}
        </Box>
        {!compactFooter ? <Text color={COLORS.dim}>slinky.so</Text> : null}
      </Box>
    </Box>
  );
}
