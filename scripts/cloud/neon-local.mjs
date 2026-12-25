// Lets the Neon driver, which only speaks WebSocket, reach plain Postgres on localhost.
// Its socket URL is wss://<database host>/v2.
import net from 'node:net';

class LocalSocket extends EventTarget {
  readyState = 0;
  binaryType = 'arraybuffer';

  constructor() {
    super();
    this.tcp = net.connect(5432, '127.0.0.1');
    this.tcp.setNoDelay(true);
    this.tcp.on('connect', () => {
      this.readyState = 1;
      this.emit(new Event('open'));
    });
    this.tcp.on('data', (bytes) => {
      const data = new Uint8Array(bytes).buffer;
      this.emit(new MessageEvent('message', { data }));
    });
    this.tcp.on('error', (error) => {
      const { message } = error;
      this.emit(Object.assign(new Event('error'), { message, error }));
    });
    this.tcp.on('close', () => {
      this.readyState = 3;
      this.emit(new Event('close'));
    });
  }

  emit(event) {
    this.dispatchEvent(event);
    this[`on${event.type}`]?.(event);
  }

  send(data) {
    this.tcp.write(typeof data === 'string' ? data : new Uint8Array(data));
  }

  close() {
    this.readyState = 2;
    this.tcp.end();
  }
}

globalThis.WebSocket = new Proxy(globalThis.WebSocket, {
  construct(target, args) {
    const url = new URL(args[0]);
    return url.hostname === 'localhost' && url.pathname === '/v2'
      ? new LocalSocket()
      : new target(...args);
  },
});
