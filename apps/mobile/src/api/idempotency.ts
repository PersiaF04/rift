import type { IdempotencyKey } from './types.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isIdempotencyKey(value: string): value is IdempotencyKey {
  return uuid.test(value);
}

// The source of randomness is injected (expo-crypto's randomUUID in the app, node:crypto in tests).
// Call it once when the player starts an action and reuse the key for every retry of it.
export function createKeyFactory(randomUUID: () => string): () => IdempotencyKey {
  return () => {
    const key = randomUUID();
    if (!isIdempotencyKey(key)) throw new Error('randomUUID must return a v4 UUID');
    return key;
  };
}
