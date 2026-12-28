#!/usr/bin/env node
import React from 'react';
import { render } from 'ink';
import { fetchWireFeed, fetchWireMe, logoutWireSession } from './api.js';
import { runLoopbackLogin } from './auth.js';
import { clearCredentials, getApiBaseUrl, getWebBaseUrl, loadCredentials } from './config.js';
import { formatFeedMarkdown } from './format.js';
import { App } from './ui/App.js';

const VERSION = '0.1.0';

function printHelp(): void {
  console.log(`Spool v${VERSION} (by Slinky) — TUI for SEC filings & historical precedents

Usage:
  spool              Launch Spool
  spool --json       Output current filings feed as JSON
  spool --markdown   Output current filings feed as Markdown
  spool login        Sign in to Slinky (--no-open to print link only)
  spool status       Show signed-in account
  spool logout       Sign out and remove local credentials
  spool --help       Show this help message
  spool --version    Show version

Custom tickers & agents: https://mcp.slinky.so/mcp (https://slinky.so)`);
}

async function main(): Promise<void> {
  const arg = process.argv[2]?.trim();

  if (arg === '--help' || arg === '-h') {
    printHelp();
    return;
  }
  if (arg === '--version' || arg === '-v') {
    console.log(VERSION);
    return;
  }
  if (arg === '--json' || arg === '--markdown' || arg === '--md') {
    const creds = loadCredentials();
    const res = await fetchWireFeed(creds?.access_token ?? null, {
      apiBaseUrl: creds?.api_base_url || getApiBaseUrl()
    });
    if (res.notModified) return;
    if (arg === '--json') {
      console.log(JSON.stringify(res.payload, null, 2));
    } else {
      console.log(formatFeedMarkdown(res.payload.items));
    }
    return;
  }
  if (arg === 'login') {
    const noOpen =
      process.argv.includes('--no-open') ||
      process.env.SPOOL_NO_BROWSER === '1' ||
      process.env.SLINKY_WIRE_NO_BROWSER === '1';
    const creds = await runLoopbackLogin({
      apiBaseUrl: getApiBaseUrl(),
      webBaseUrl: getWebBaseUrl(),
      openBrowser: !noOpen,
      onLoginUrl: (url) => {
        console.log(noOpen ? 'Open this URL to sign in to Spool:' : 'Opening browser to sign in to Spool…');
        console.log(noOpen ? url : `If your browser does not open automatically, visit:\n  ${url}\n`);
      }
    });
    console.log(`Signed in${creds.user_email ? ` as ${creds.user_email}` : ''}.`);
    return;
  }
  if (arg === 'logout') {
    const creds = loadCredentials();
    if (creds) {
      await logoutWireSession(creds.access_token, creds.api_base_url || getApiBaseUrl());
    }
    clearCredentials();
    console.log('Signed out.');
    return;
  }
  if (arg === 'status') {
    const creds = loadCredentials();
    if (!creds) {
      console.log('Not signed in. Run `spool login`.');
      process.exitCode = 1;
      return;
    }
    const me = await fetchWireMe(creds.access_token, creds.api_base_url || getApiBaseUrl());
    console.log(`Account:   ${me.user.email ?? 'Signed in'}`);
    console.log(`Plan:      ${me.user.tier}`);
    console.log(`Refreshes: ${me.usage.used}/${me.usage.limit} today`);
    console.log(`Expires:   ${me.session.expires_at.slice(0, 10)}`);
    return;
  }

  const initialCredentials = loadCredentials();
  render(React.createElement(App, { initialCredentials }));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
