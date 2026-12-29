// Shared by the Cast sender (host page) and the Cast receiver (TV). Pure functions only.

export const CAST_NAMESPACE = 'urn:x-cast:app.roundmates.pairing';

const applicationIdPattern = /^[A-Za-z0-9]{8}$/;
const roomPattern = /^[A-Z0-9]{6}$/;
const pairingPattern = /^[A-Z0-9]{8}$/;
const maxMessageLength = 256;

export type PairMessage = { type: 'pair'; room: string; code: string };
export type ReceiverState = 'waiting' | 'paired' | 'error' | 'unsupported';
export type ReceiverStatus = { type: 'status'; state: ReceiverState };
export type CastConfig = { applicationId: string; namespace: string };

export const isCastApplicationId = (value: unknown): value is string =>
  typeof value === 'string' && applicationIdPattern.test(value);

// Accepts the /api/cast/config response; anything but a fully valid, enabled configuration means "no Chromecast".
export function parseCastConfig(value: unknown): CastConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const { enabled, applicationId, namespace } = value as Record<string, unknown>;
  if (enabled !== true || !isCastApplicationId(applicationId) || namespace !== CAST_NAMESPACE) return null;
  return { applicationId, namespace };
}

export function buildPairMessage(room: string, code: string): PairMessage {
  const message = { type: 'pair' as const, room: room.trim().toUpperCase(), code: code.trim().toUpperCase() };
  if (!roomPattern.test(message.room) || !pairingPattern.test(message.code)) throw new Error('Invalid pairing message.');
  return message;
}

function parseJson(data: unknown): Record<string, unknown> | null {
  let value = data;
  if (typeof value === 'string') {
    if (value.length > maxMessageLength) return null;
    try { value = JSON.parse(value); } catch { return null; }
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

// The receiver accepts exactly one message type. Anything else is ignored.
export function parsePairMessage(data: unknown): { room: string; code: string } | null {
  const message = parseJson(data);
  if (message?.type !== 'pair' || typeof message.room !== 'string' || typeof message.code !== 'string') return null;
  const room = message.room.trim().toUpperCase();
  const code = message.code.trim().toUpperCase();
  return roomPattern.test(room) && pairingPattern.test(code) ? { room, code } : null;
}

export function parseReceiverStatus(data: unknown): ReceiverStatus | null {
  const message = parseJson(data);
  const state = message?.state;
  return message?.type === 'status' && (state === 'waiting' || state === 'paired' || state === 'error' || state === 'unsupported')
    ? { type: 'status', state } : null;
}
