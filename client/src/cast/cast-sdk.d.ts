// Minimal typings for the parts of the Google Cast Web Sender and Web Receiver (CAF) SDKs that Roundmates uses.
// Both SDKs are loaded from gstatic at runtime; nothing here is bundled.

interface CastSenderSession {
  getCastDevice(): { friendlyName: string };
  sendMessage(namespace: string, message: object | string): Promise<unknown>;
  addMessageListener(namespace: string, listener: (namespace: string, message: string) => void): void;
  removeMessageListener(namespace: string, listener: (namespace: string, message: string) => void): void;
}

interface CastSenderContext {
  setOptions(options: { receiverApplicationId: string; autoJoinPolicy: string }): void;
  requestSession(): Promise<unknown>;
  getCurrentSession(): CastSenderSession | null;
  endCurrentSession(stopCasting: boolean): void;
  addEventListener(type: string, handler: (event: { sessionState: string }) => void): void;
  removeEventListener(type: string, handler: (event: { sessionState: string }) => void): void;
}

interface CastSenderFramework {
  CastContext: { getInstance(): CastSenderContext };
  CastContextEventType: { SESSION_STATE_CHANGED: string };
  SessionState: { SESSION_STARTED: string; SESSION_RESUMED: string; SESSION_ENDED: string };
}

interface CastReceiverMessage { data: unknown; senderId?: string }
interface CastReceiverSenderEvent { senderId?: string }

interface CastReceiverContext {
  setLoggerLevel(level: number): void;
  addCustomMessageListener(namespace: string, listener: (event: CastReceiverMessage) => void): void;
  addEventListener(type: string, handler: (event: CastReceiverSenderEvent) => void): void;
  sendCustomMessage(namespace: string, senderId: string | undefined, message: object): void;
  getSenders(): { id: string }[];
  start(options?: CastReceiverOptions): unknown;
  stop(): void;
}

interface CastReceiverOptions {
  customNamespaces?: Record<string, string>;
  disableIdleTimeout?: boolean;
  skipPlayersLoad?: boolean;
  statusText?: string;
}

interface CastReceiverFramework {
  CastReceiverContext: { getInstance(): CastReceiverContext };
  CastReceiverOptions: new () => CastReceiverOptions;
  LoggerLevel: { ERROR: number };
  system: {
    EventType: { READY: string; SENDER_CONNECTED: string; SENDER_DISCONNECTED: string };
    MessageType: { JSON: string };
  };
}

interface Window {
  __onGCastApiAvailable?: (available: boolean) => void;
  cast?: { framework?: Partial<CastSenderFramework> & Partial<CastReceiverFramework> };
  chrome?: { cast?: { AutoJoinPolicy?: { PAGE_SCOPED?: string } } };
  __roundmatesCastPair?: (message: { room: string; code: string }) => Promise<boolean>;
  // Set by the inline script of cast-receiver/index.html on a Chromium that is too old for the quiz view.
  __castUnsupported?: boolean;
}
