# Contributing to Spool

Thanks for your interest in contributing to Spool.

## Local Development

Requires Node.js >= 20.

```bash
npm install
npm run typecheck
npm test
npm run build
npm start
```

## Guidelines

- Keep runtime dependencies minimal (`ink` and `react` only unless strongly justified).
- Test terminal layout changes at both standard (`124x36`) and compact (`80x26`) sizes.
- Run `npm run typecheck && npm test && npm run build` before opening a pull request.
- Open an issue before starting large UI or CLI surface changes so we can align on scope.
