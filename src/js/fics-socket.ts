import { Capacitor } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { nativeFicsSocket } from './fics-socket-plugin';

// Only the transport changes on Android. Session and Parser use this same
// interface on the web, Electron, and Android.
export interface FicsSocket {
  readonly readyState: number;
  onopen: (event?: any) => void;
  onmessage: (event: { data: Blob }) => void | Promise<void>;
  onerror: (event?: any) => void;
  onclose: (event: { code: number; reason: string; wasClean: boolean }) => void;
  authenticated?(): void;
  send(data: ArrayBuffer): void;
  close(): void;
}

let nextId = 0;

class AndroidFicsSocket implements FicsSocket {
  readyState = 0;
  onopen: FicsSocket['onopen'];
  onmessage: FicsSocket['onmessage'];
  onerror: FicsSocket['onerror'];
  onclose: FicsSocket['onclose'];
  private readonly id = `${Date.now()}-${++nextId}`;
  private listener: PluginListenerHandle;
  private operations: Promise<void>;
  private draining = false;
  private needsDrain = false;

  constructor() {
    this.operations = this.start().catch(() => this.fail());
  }

  private async start() {
    this.listener = await nativeFicsSocket.addListener('available', ({ id }) => {
      if(id === this.id) void this.drain();
    });
    await nativeFicsSocket.connect({ id: this.id });
    // Also drain after connect so early native events cannot be lost.
    await this.drain();
  }

  authenticated() {
    if(this.readyState !== 1) return;
    this.operations = this.operations.then(() => nativeFicsSocket.authenticated({ id: this.id }))
      .catch(() => this.fail());
  }

  send(data: ArrayBuffer) {
    if(this.readyState === 0) throw new DOMException('Socket is connecting', 'InvalidStateError');
    if(this.readyState !== 1) return;
    const bytes = new Uint8Array(data);
    let binary = '';
    for(const byte of bytes) binary += String.fromCharCode(byte);
    const encoded = btoa(binary);
    this.operations = this.operations.then(() => nativeFicsSocket.send({ id: this.id, data: encoded }))
      .catch(() => this.fail());
  }

  close() {
    if(this.readyState >= 2) return;
    this.readyState = 2;
    this.operations = this.operations.then(() => nativeFicsSocket.close({ id: this.id }))
      .catch(() => this.fail());
  }

  private async drain() {
    this.needsDrain = true;
    if(this.draining || this.readyState === 3) return;
    this.draining = true;
    try {
      while(this.needsDrain && this.readyState !== 3) {
        this.needsDrain = false;
        const batch = await nativeFicsSocket.drain({ id: this.id });
        this.needsDrain ||= batch.more;
        for(const event of batch.events) {
          if(this.readyState === 3) break;
          switch(event.type) {
            case 'open':
              if(this.readyState === 0) {
                this.readyState = 1;
                this.onopen?.();
              }
              break;
            case 'message': {
              const bytes = Uint8Array.from(atob(event.data), c => c.charCodeAt(0));
              // Await Blob decoding/parser work to preserve buffered message order.
              await this.onmessage?.({ data: new Blob([bytes]) });
              break;
            }
            case 'error':
              this.onerror?.();
              break;
            case 'close':
              this.finish(event.code, event.reason, event.wasClean);
              break;
          }
        }
      }
    } catch {
      this.fail();
    } finally {
      this.draining = false;
    }
  }

  private fail() {
    if(this.readyState === 3) return;
    this.onerror?.();
    this.finish(1006, 'Native connection failed', false);
  }

  private finish(code: number, reason: string, wasClean: boolean) {
    this.readyState = 3;
    void this.listener?.remove().catch(() => { /* Already torn down. */ });
    void nativeFicsSocket.dispose({ id: this.id }).catch(() => { /* Bridge may have been destroyed. */ });
    this.onclose?.({ code, reason, wasClean });
  }
}

export function createFicsSocket(): FicsSocket {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
    ? new AndroidFicsSocket()
    : new WebSocket('wss://www.freechess.org:5001');
}
