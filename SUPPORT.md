# Support

- **Questions, bugs, feature requests**: open an issue at
  https://github.com/rajat397/agenttape/issues
- **Security reports**: do not open a public issue; use GitHub's private
  vulnerability reporting on the repository (Security tab -> Report a
  vulnerability).
- **Docs**: `README.md`, `AGENTS.md` (agent contract), `docs/CI.md` (GitHub
  Action), `docs/design/` (design docs), `docs/LEARNINGS.md` (what works and
  what was rejected).

## When you report a bug, include

1. The command you ran (the actions file if it can be shared, secrets removed).
2. The full JSON summary the run printed (`sync`, `plan`, `coverage`,
   `dropped`, `verify`).
3. `node --version`, `ffmpeg -version | head -1`, and the agenttape version
   (`package.json`).

## Expectations

This is an open-source project maintained on a best-effort basis; there is no
service-level agreement. Reproducible reports with the summary JSON are
triaged first.
