// W3C Trace Context header factory for mobile API calls (E17.R2).
// Randomness is injected (expo-crypto in the app, node:crypto in tests).

const HEX32 = /^[0-9a-f]{32}$/;
const HEX16 = /^[0-9a-f]{16}$/;
const ZERO = /^0+$/;

export function createTraceparentFactory(randomHex: (bytes: number) => string): () => string {
  return () => {
    const traceId = randomHex(16).toLowerCase();
    const spanId = randomHex(8).toLowerCase();
    if (!HEX32.test(traceId) || ZERO.test(traceId)) throw new Error('traceId must be 16 non-zero random bytes');
    if (!HEX16.test(spanId) || ZERO.test(spanId)) throw new Error('spanId must be 8 non-zero random bytes');
    return `00-${traceId}-${spanId}-01`;
  };
}

export function traceHeaders(traceparent: string): Record<string, string> {
  return { traceparent };
}
