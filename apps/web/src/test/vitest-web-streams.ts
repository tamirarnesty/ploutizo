import {
  ByteLengthQueuingStrategy,
  CountQueuingStrategy,
  ReadableStream,
  TransformStream,
  WritableStream,
} from 'node:stream/web';

/**
 * Vitest's `vmForks` pool runs each file in a VM that lacks Node's Web Streams
 * globals. TanStack Start reads `ByteLengthQueuingStrategy` at import time.
 */
Object.assign(globalThis, {
  ByteLengthQueuingStrategy,
  CountQueuingStrategy,
  ReadableStream,
  TransformStream,
  WritableStream,
});
