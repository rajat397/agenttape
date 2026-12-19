// agenttape errors: one typed failure surface for the CLI contract.
// The envelope is the interface; a stack trace is an implementation detail
// that goes to stderr, never to stdout.

// Every code the CLI can emit; tests keep the thrown codes in this list.
export const CODES = [
  'USAGE',
  'UNVERIFIED',
  'MANIFEST_INVALID',
  'MANIFEST_ABSENT',
  'FFMPEG_MISSING',
  'FFMPEG_FAILED',
  'INTERNAL',
];

// Exit-code classes: 0 success, 1 failure, 2 usage, 3 unverified.
const EXIT_CODES = { USAGE: 2, UNVERIFIED: 3, MANIFEST_ABSENT: 3 };

export class AgentTapeError extends Error {
  constructor(code, message, { retryable = false, detail } = {}) {
    super(message);
    this.name = 'AgentTapeError';
    this.code = code;
    this.retryable = retryable;
    if (detail !== undefined) this.detail = detail;
  }
}

export function exitCode(error) {
  if (!error) return 0;
  return error instanceof AgentTapeError ? (EXIT_CODES[error.code] ?? 1) : 1;
}

// Fields stay flat next to the contract keys so existing consumers of the
// run summary keep working.
export function successEnvelope(command, data = {}) {
  return { contract: 1, ok: true, command, ...data };
}

export function errorEnvelope(command, error) {
  const typed =
    error instanceof AgentTapeError
      ? error
      : new AgentTapeError('INTERNAL', error?.message ?? String(error), { retryable: false });
  return {
    contract: 1,
    ok: false,
    command,
    error: {
      code: typed.code,
      message: typed.message,
      ...(typed.detail === undefined ? {} : { detail: typed.detail }),
      retryable: typed.retryable,
    },
  };
}
