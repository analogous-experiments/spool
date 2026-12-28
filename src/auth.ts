import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { exchangeWireAuthCode } from './api.js';
import { getApiBaseUrl, getWebBaseUrl, saveCredentials } from './config.js';
import type { StoredCredentials } from './types.js';

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string; state: string } {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  const state = randomBytes(24).toString('base64url');
  return { codeVerifier, codeChallenge, state };
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function buildLoginUrl(params: {
  webBaseUrl: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
}): string {
  const url = new URL('/wire/auth', params.webBaseUrl);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', params.state);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('client_name', 'Spool');
  return url.toString();
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderLoopbackHtml(title: string, badge: string, body: string, ok: boolean): string {
  const accent = ok ? '#C9CBA3' : '#E26D5C';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)} — Spool</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  :root { color-scheme: light dark; --bg:#FAF8F4; --surface:#FDFBF7; --rule:#E2DCD4; --ink:#472D30; --muted:#615153; --accent:#723D46; --grid:rgba(71,45,48,0.045); }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#171213; --surface:#211A1B; --rule:#3A2E30; --ink:#F5F0EA; --muted:#CFC5C2; --accent:#E29AA3; --grid:rgba(245,240,234,0.045); }
  }
  html, body { height:100%; margin:0; }
  body { display:flex; align-items:center; justify-content:center; padding:24px;
         background-color:var(--bg);
         background-image:linear-gradient(to right,var(--grid) 1px,transparent 1px),linear-gradient(to bottom,var(--grid) 1px,transparent 1px);
         background-size:48px 48px;
         color:var(--ink); font-family:"IBM Plex Sans",system-ui,sans-serif; }
  .wrap { max-width:440px; width:100%; }
  .brand { display:flex; justify-content:space-between; align-items:baseline; margin-bottom:14px; font-size:12px; color:var(--muted); }
  .brand strong { font-family:Georgia,serif; font-size:18px; font-weight:600; color:var(--ink); letter-spacing:-.02em; }
  .card { background:var(--surface); border:1px solid var(--rule);
          border-top:2px solid var(--accent); border-radius:3px; padding:28px; }
  .badge { display:inline-block; font:500 11px/1 "IBM Plex Mono",ui-monospace,monospace; text-transform:uppercase;
           letter-spacing:.08em; padding:4px 8px; border-radius:2px; background:${accent}; color:#1E1718; }
  h1 { font-family:Georgia,serif; font-size:28px; font-weight:500; margin:14px 0 8px; letter-spacing:-.02em; }
  p { margin:0; font-size:14px; line-height:1.55; color:var(--muted); }
</style>
</head>
<body>
  <div class="wrap">
    <div class="brand"><strong>Spool</strong><span style="font-family:ui-monospace,monospace">by Slinky</span></div>
    <main class="card">
      <span class="badge">${escapeHtml(badge)}</span>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(body)}</p>
    </main>
  </div>
</body>
</html>`;
}

export function openBrowserUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    return false;
  }

  try {
    if (process.platform === 'win32') {
      const child = spawn('rundll32', ['url.dll,FileProtocolHandler', parsed.toString()], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.unref();
      return true;
    }
    const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
    const child = spawn(opener, [parsed.toString()], { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export interface LoopbackLoginOptions {
  apiBaseUrl?: string;
  webBaseUrl?: string;
  timeoutMs?: number;
  openBrowser?: boolean;
  onLoginUrl?: (url: string) => void;
}

export async function runLoopbackLogin(
  options: LoopbackLoginOptions = {}
): Promise<StoredCredentials> {
  const apiBaseUrl = options.apiBaseUrl ?? getApiBaseUrl();
  const webBaseUrl = options.webBaseUrl ?? getWebBaseUrl();
  const timeoutMs = options.timeoutMs ?? 180000;
  const shouldOpenBrowser = options.openBrowser !== false;
  const { codeVerifier, codeChallenge, state } = generatePkcePair();

  return await new Promise<StoredCredentials>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      server.close(() => cb());
    };

    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (req.method !== 'GET' || reqUrl.pathname !== '/callback') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      const returnedState = reqUrl.searchParams.get('state') ?? '';
      const returnedCode = reqUrl.searchParams.get('code') ?? '';

      if (!returnedState || !safeEqualStrings(returnedState, state)) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderLoopbackHtml(
            'Sign-in mismatch',
            'Error',
            'This sign-in link does not match your terminal session. Close this tab and try again.',
            false
          )
        );
        finish(() => reject(new Error('Sign-in state validation failed.')));
        return;
      }

      if (!returnedCode.startsWith('slc_')) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderLoopbackHtml(
            'Sign-in incomplete',
            'Error',
            'No sign-in code was received. Close this tab and try again from Spool.',
            false
          )
        );
        finish(() => reject(new Error('Missing authorization code in callback.')));
        return;
      }

      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const redirectUri = `http://127.0.0.1:${port}/callback`;

      exchangeWireAuthCode(
        { code: returnedCode, code_verifier: codeVerifier, redirect_uri: redirectUri },
        apiBaseUrl
      )
        .then((exchanged) => {
          const creds: StoredCredentials = {
            access_token: exchanged.access_token,
            token_type: 'bearer',
            scope: exchanged.scope,
            policy_id: exchanged.policy_id,
            expires_at: exchanged.expires_at,
            api_base_url: apiBaseUrl,
            user_email: exchanged.user.email,
            user_tier: exchanged.user.tier
          };
          saveCredentials(creds);
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          res.end(
            renderLoopbackHtml(
              "You're signed in",
              'Signed in',
              `Signed in${creds.user_email ? ` as ${creds.user_email}` : ''}. Return to Spool in your terminal.`,
              true
            )
          );
          finish(() => resolve(creds));
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : 'Sign-in failed.';
          res.writeHead(400, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          res.end(renderLoopbackHtml('Sign-in failed', 'Error', message, false));
          finish(() => reject(new Error(message)));
        });
    });

    server.on('error', (err) => {
      finish(() => reject(err));
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        finish(() => reject(new Error('Failed to bind local callback port.')));
        return;
      }
      const redirectUri = `http://127.0.0.1:${addr.port}/callback`;
      const loginUrl = buildLoginUrl({ webBaseUrl, redirectUri, codeChallenge, state });
      options.onLoginUrl?.(loginUrl);
      if (shouldOpenBrowser) {
        openBrowserUrl(loginUrl);
      }
      timer = setTimeout(() => {
        finish(() => reject(new Error('Sign-in timed out waiting for browser.')));
      }, timeoutMs);
    });
  });
}
