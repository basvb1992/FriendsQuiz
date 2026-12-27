/// <reference types="vite/client" />
import { pairScreen } from '../api';
import { setScreenLanguage } from '../language';
import { CAST_NAMESPACE, parsePairMessage, type ReceiverState } from './protocol';

export const CAST_RECEIVER_SDK_URL = 'https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js';

export type ReceiverView =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'waiting'; failed: boolean }
  | { kind: 'pairing' }
  | { kind: 'live'; room: string; generation: number };

// The TV keeps showing the quiz for this long after the last host disconnects (a refresh or a short network drop),
// then returns to the waiting screen and forgets the screen token.
export const SENDER_GRACE_MS = 30_000;
// With nobody connected for this much longer the receiver app closes itself so the TV returns to its home screen.
export const IDLE_STOP_MS = 10 * 60_000;
const SDK_TIMEOUT_MS = 20_000;
const screenTokenPrefix = 'friendsquiz:screen:';

// The quiz view stores its screen token in sessionStorage. A receiver must keep it in memory only, so the real
// storage is replaced by a memory-only one; if that is not possible the keys are removed again afterwards.
class MemoryStorage implements Storage {
  readonly #values = new Map<string, string>();
  get length() { return this.#values.size; }
  clear() { this.#values.clear(); }
  getItem(key: string) { return this.#values.get(key) ?? null; }
  key(index: number) { return [...this.#values.keys()][index] ?? null; }
  removeItem(key: string) { this.#values.delete(key); }
  setItem(key: string, value: string) { this.#values.set(key, String(value)); }
  [name: string]: unknown;
}

function installMemorySessionStorage() {
  try {
    const storage = new MemoryStorage();
    Object.defineProperty(window, 'sessionStorage', { configurable: true, get: () => storage });
    return storage;
  } catch {
    return null;
  }
}

function forgetScreenTokens() {
  try {
    for (const key of Object.keys(window.sessionStorage)) if (key.startsWith(screenTokenPrefix)) window.sessionStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}

// Test mode lets Playwright drive the receiver without a Chromecast; it is never available on a public host.
export const testModeEnabled = () => new URLSearchParams(location.search).get('test') === '1' &&
  (import.meta.env.DEV || location.hostname === '127.0.0.1' || location.hostname === 'localhost');

type SdkHandle = { context: CastReceiverContext; framework: CastReceiverFramework };

function loadReceiverSdk(): Promise<SdkHandle> {
  return new Promise((resolve, reject) => {
    const ready = () => {
      const framework = window.cast?.framework as CastReceiverFramework | undefined;
      return framework?.CastReceiverContext ? framework : null;
    };
    const existing = ready();
    if (existing) return resolve({ framework: existing, context: existing.CastReceiverContext.getInstance() });
    const script = document.createElement('script');
    const timer = window.setTimeout(() => reject(new Error('timeout')), SDK_TIMEOUT_MS);
    script.src = CAST_RECEIVER_SDK_URL;
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      const framework = ready();
      if (framework) resolve({ framework, context: framework.CastReceiverContext.getInstance() });
      else reject(new Error('missing'));
    };
    script.onerror = () => { window.clearTimeout(timer); reject(new Error('blocked')); };
    document.head.append(script);
  });
}

export class CastReceiver {
  private view: ReceiverView = { kind: 'loading' };
  private readonly listeners = new Set<() => void>();
  private readonly senders = new Set<string>();
  private context: CastReceiverContext | null = null;
  private storage: Storage | null = null;
  private graceTimer = 0;
  private idleTimer = 0;
  private generation = 0;
  private pairing = false;
  private started = false;

  getView = () => this.view;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private set(view: ReceiverView) {
    this.view = view;
    this.listeners.forEach(listener => listener());
  }

  start() {
    if (this.started) return;
    this.started = true;
    const test = testModeEnabled();
    this.storage = installMemorySessionStorage();
    // A reload on the TV must never resume a screen token: drop anything left in the address bar.
    const clean = location.pathname + (test ? '?test=1' : '');
    if (location.pathname + location.search + location.hash !== clean) history.replaceState(null, '', clean);
    window.addEventListener('pagehide', this.forget);
    if (test) {
      window.__roundmatesCastPair = message => this.pair(message);
      this.set({ kind: 'waiting', failed: false });
      return;
    }
    loadReceiverSdk().then(sdk => this.attach(sdk), () => this.set({ kind: 'unavailable' }));
  }

  private attach({ context, framework }: SdkHandle) {
    this.context = context;
    const events = framework.system.EventType;
    try { context.setLoggerLevel(framework.LoggerLevel.ERROR); } catch { /* logging stays at its default */ }
    let registered = false;
    // The framework may refuse listeners until it is ready, so registration is retried on READY.
    const register = () => {
      if (registered) return;
      try {
        context.addCustomMessageListener(CAST_NAMESPACE, event => void this.onMessage(event));
        registered = true;
      } catch { /* retried on READY */ }
    };
    register();
    context.addEventListener(events.READY, () => {
      register();
      context.getSenders().forEach(sender => this.senders.add(sender.id));
    });
    context.addEventListener(events.SENDER_CONNECTED, event => {
      this.senders.add(event.senderId ?? '');
      this.cancelTimers();
      this.reply(this.view.kind === 'live' ? 'paired' : 'waiting', event.senderId);
    });
    context.addEventListener(events.SENDER_DISCONNECTED, event => {
      this.senders.delete(event.senderId ?? '');
      const remaining = new Set([...this.senders, ...context.getSenders().map(sender => sender.id)]);
      remaining.delete(event.senderId ?? '');
      if (remaining.size === 0) this.senderGone();
    });
    const options = new framework.CastReceiverOptions();
    options.customNamespaces = { [CAST_NAMESPACE]: framework.system.MessageType.JSON };
    // A quiz can run for far longer than the default five-minute idle timeout of a receiver that plays no media.
    options.disableIdleTimeout = true;
    options.skipPlayersLoad = true;
    options.statusText = 'Roundmates';
    this.set({ kind: 'waiting', failed: false });
    try {
      context.start(options);
    } catch {
      this.set({ kind: 'unavailable' });
    }
  }

  private async onMessage(event: CastReceiverMessage) {
    const message = parsePairMessage(event.data);
    if (!message) return;
    const paired = await this.pair(message);
    this.reply(paired ? 'paired' : 'error', event.senderId);
  }

  // Exchanges the single-use pairing code for a screen token (memory only) and shows the read-only quiz screen.
  async pair({ room, code }: { room: string; code: string }): Promise<boolean> {
    const message = parsePairMessage({ type: 'pair', room, code });
    if (!message || this.pairing) return false;
    // Already showing this room: keep the current screen instead of using up another paired-screen slot.
    if (this.view.kind === 'live' && this.view.room === message.room) return true;
    this.pairing = true;
    const previous = this.view;
    if (previous.kind !== 'live') this.set({ kind: 'pairing' });
    try {
      const { token } = await pairScreen(message.room, message.code);
      this.cancelTimers();
      this.storage?.clear();
      history.replaceState(null, '', `/cast-receiver/?screen=${message.room}#${token}`);
      this.set({ kind: 'live', room: message.room, generation: ++this.generation });
      return true;
    } catch {
      if (previous.kind !== 'live') this.set({ kind: 'waiting', failed: true });
      return false;
    } finally {
      this.pairing = false;
    }
  }

  private reply(state: ReceiverState, senderId?: string) {
    try { this.context?.sendCustomMessage(CAST_NAMESPACE, senderId, { type: 'status', state }); } catch { /* sender is gone */ }
  }

  private senderGone() {
    this.cancelTimers();
    this.graceTimer = window.setTimeout(() => {
      this.forget();
      setScreenLanguage();
      this.set({ kind: 'waiting', failed: false });
      this.idleTimer = window.setTimeout(() => {
        try { this.context?.stop(); } catch { /* the app keeps showing the waiting screen */ }
      }, IDLE_STOP_MS);
    }, SENDER_GRACE_MS);
  }

  private cancelTimers() {
    window.clearTimeout(this.graceTimer);
    window.clearTimeout(this.idleTimer);
  }

  private forget = () => {
    this.storage?.clear();
    forgetScreenTokens();
    history.replaceState(null, '', location.pathname);
  };
}
