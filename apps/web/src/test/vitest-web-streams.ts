import {
  ByteLengthQueuingStrategy,
  CountQueuingStrategy,
  ReadableStream,
  TransformStream,
  WritableStream,
} from 'node:stream/web';

/**
 * `pool: 'vmForks'` isolates files in a VM that does not inherit Node's
 * Web Streams globals. TanStack Start reads `ByteLengthQueuingStrategy`
 * at import time.
 */
const webStreams = {
  ByteLengthQueuingStrategy,
  CountQueuingStrategy,
  ReadableStream,
  TransformStream,
  WritableStream,
} as const;

for (const [name, value] of Object.entries(webStreams)) {
  if (typeof globalThis[name as keyof typeof webStreams] === 'undefined') {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
  }
}
