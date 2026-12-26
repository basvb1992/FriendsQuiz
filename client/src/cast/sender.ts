import { buildPairMessage, CAST_NAMESPACE, parseCastConfig, parseReceiverStatus, type CastConfig } from './protocol';

export const CAST_SENDER_URL = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';

export type CastFailure = 'unavailable' | 'nodevice' | 'pairing' | 'receiver';
export type CastUiState =
  | { kind: 'idle' }
  | { kind: 'connecting' }
  | { kind: 'connected'; device: string }
  | { kind: 'error'; reason: CastFailure };

export class CastUnavailableError extends Error {
  constructor() { super('The Google Cast sender is not available in this browser.'); }
}

// The Cast web sender only exists in Chromium-based desktop and Android browsers, on secure origins.
export function isCastCapableBrowser(userAgent = navigator.userAgent, secureContext = window.isSecureContext) {
  if (!secureContext) return false;
  if (/iPhone|iPad|iPod|CriOS|EdgiOS|FxiOS|Firefox|SamsungBrowser|OPiOS|; wv\)/.test(userAgent)) return false;
  return /Chrom(e|ium)\//.test(userAgent);
}

// Never throws: a missing, failing or invalid configuration simply means "no Chromecast".
export async function fetchCastConfig(signal?: AbortSignal): Promise<CastConfig | null> {
  try {
    const response = await fetch('/api/cast/config', { signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    return response.ok ? parseCastConfig(await response.json()) : null;
  } catch {
    return null;
  }
}

let loading: Promise<CastSenderFramework> | null = null;

// Loads Google's sender script on demand. A blocked or failing script rejects and can be retried.
export function loadCastFramework(url = CAST_SENDER_URL, timeoutMs = 10_000): Promise<CastSenderFramework> {
  const existing = window.cast?.framework;
  if (existing?.CastContext) return Promise.resolve(existing as CastSenderFramework);
  loading ??= new Promise<CastSenderFramework>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      window.clearTimeout(timer);
      script.remove();
      loading = null;
      reject(new CastUnavailableError());
    };
    const timer = window.setTimeout(fail, timeoutMs);
    window.__onGCastApiAvailable = available => {
      const framework = window.cast?.framework;
      if (available && framework?.CastContext) {
        window.clearTimeout(timer);
        resolve(framework as CastSenderFramework);
      } else fail();
    };
    script.src = url;
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

export type CastStartOptions = {
  applicationId: string;
  room: string;
  // Creates a single-use TV pairing code for the room; called once per (re)pairing.
  createCode: () => Promise<string>;
};

export class CastSender {
  private state: CastUiState = { kind: 'idle' };
  private readonly listeners = new Set<() => void>();
  private context: CastSenderContext | null = null;
  private framework: CastSenderFramework | null = null;
  private session: CastSenderSession | null = null;
  private options: CastStartOptions | null = null;
  private pairedOnce = false;
  private repairedAt = 0;

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private set(state: CastUiState) {
    this.state = state;
    this.listeners.forEach(listener => listener());
  }

  // Opens Chrome's device picker, then hands the TV a single-use pairing code. Only ever called from a user action.
  async start(options: CastStartOptions) {
    if (this.state.kind === 'connecting' || this.state.kind === 'connected') return;
    this.set({ kind: 'connecting' });
    this.options = options;
    this.pairedOnce = false;
    try {
      const framework = await loadCastFramework();
      const context = framework.CastContext.getInstance();
      context.setOptions({
        receiverApplicationId: options.applicationId,
        autoJoinPolicy: window.chrome?.cast?.AutoJoinPolicy?.PAGE_SCOPED ?? 'page_scoped',
      });
      try {
        await context.requestSession();
      } catch (reason) {
        // Closing the device picker is not an error.
        if (reason === 'cancel') { this.set({ kind: 'idle' }); return; }
        this.set({ kind: 'error', reason: reason === 'receiver_unavailable' ? 'nodevice' : reason === 'session_error' || reason === 'timeout' ? 'receiver' : 'unavailable' });
        return;
      }
      const session = context.getCurrentSession();
      if (!session) throw new CastUnavailableError();
      this.framework = framework;
      this.context = context;
      this.session = session;
      session.addMessageListener(CAST_NAMESPACE, this.onMessage);
      context.addEventListener(framework.CastContextEventType.SESSION_STATE_CHANGED, this.onSessionState);
      try {
        await this.pair();
      } catch {
        this.end(true);
        this.set({ kind: 'error', reason: 'pairing' });
        return;
      }
      // The receiver may already have rejected the code, or the session ended, while the message was in flight.
      if (this.session !== session) return;
      this.set({ kind: 'connected', device: session.getCastDevice().friendlyName });
    } catch (reason) {
      this.end(false);
      this.set({ kind: 'error', reason: reason instanceof CastUnavailableError ? 'unavailable' : 'pairing' });
    }
  }

  stop() {
    this.end(true);
    this.set({ kind: 'idle' });
  }

  private async pair() {
    if (!this.options || !this.session) return;
    const code = await this.options.createCode();
    await this.session.sendMessage(CAST_NAMESPACE, buildPairMessage(this.options.room, code));
  }

  private onMessage = (_namespace: string, message: string) => {
    const status = parseReceiverStatus(message);
    if (!status) return;
    if (status.state === 'paired') this.pairedOnce = true;
    if (status.state === 'error') {
      this.end(true);
      this.set({ kind: 'error', reason: 'pairing' });
    } else if (status.state === 'waiting' && this.pairedOnce && Date.now() - this.repairedAt > 5_000) {
      // The receiver restarted while this host stayed connected: give it a fresh single-use code.
      this.repairedAt = Date.now();
      void this.pair().catch(() => {
        this.end(true);
        this.set({ kind: 'error', reason: 'pairing' });
      });
    }
  };

  private onSessionState = (event: { sessionState: string }) => {
    if (event.sessionState === this.framework?.SessionState.SESSION_ENDED) {
      this.end(false);
      this.set({ kind: 'idle' });
    }
  };

  private end(stopCasting: boolean) {
    const { context, session, framework } = this;
    this.context = this.framework = this.session = null;
    this.pairedOnce = false;
    session?.removeMessageListener(CAST_NAMESPACE, this.onMessage);
    if (context && framework) {
      context.removeEventListener(framework.CastContextEventType.SESSION_STATE_CHANGED, this.onSessionState);
      if (stopCasting) context.endCurrentSession(true);
    }
  }
}

export const castSender = new CastSender();
