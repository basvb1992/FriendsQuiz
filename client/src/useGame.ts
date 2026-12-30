import { HubConnectionBuilder, HubConnectionState } from '@microsoft/signalr';
import { useEffect, useRef, useState } from 'react';
import { ApiError, errorMessage, readRoom, type Game } from './api';
import { isReactionKind, type ReactionEvent } from './Reactions';
import { setScreenLanguage } from './language';

export type Snapshot = { game: Game; observedAt: number };

export function useGame(code: string, token: string, screen = false) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const [reaction, setReaction] = useState<ReactionEvent | null>(null);
  const reactionSequence = useRef(0);
  const refresh = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    if (!token) return;
    let active = true;
    let subscribed = false;
    let reading = false;
    let refreshRequested = false;
    // A failed read must keep retrying even while the live connection is up, otherwise the phone stays frozen behind its error.
    let failing = false;
    const controller = new AbortController();
    const connection = new HubConnectionBuilder()
      .withUrl('/live')
      .withAutomaticReconnect([0, 1_000, 2_000, 4_000])
      .build();

    async function read() {
      if (!active) return;
      if (reading) {
        refreshRequested = true;
        return;
      }
      reading = true;
      try {
        do {
          refreshRequested = false;
          try {
            const game = await readRoom(code, token, controller.signal);
            if (active) {
              if (screen) setScreenLanguage(game.quizLanguage ?? 'nl');
              setSnapshot({ game, observedAt: performance.now() });
              setError('');
              setErrorStatus(null);
              failing = false;
            }
          } catch (reason) {
            if (active) {
              failing = !(reason instanceof ApiError) || reason.status >= 500;
              if (reason instanceof ApiError) {
                setErrorStatus(reason.status);
                if ([401, 403, 404].includes(reason.status)) setSnapshot(null);
              } else {
                setErrorStatus(null);
              }
              setError(errorMessage(reason));
            }
          }
        } while (active && refreshRequested);
      } finally {
        reading = false;
      }
    }

    function disconnected() {
      subscribed = false;
      if (active) setLive(false);
    }

    async function subscribe() {
      try {
        await connection.invoke('Subscribe', code, token);
        subscribed = connection.state === HubConnectionState.Connected;
        if (active) setLive(subscribed);
      } catch {
        disconnected();
      }
      await read();
    }

    async function reconnect() {
      if (connection.state === HubConnectionState.Disconnected) {
        try {
          await connection.start();
        } catch {
          disconnected();
          return;
        }
      }
      if (active && !subscribed && connection.state === HubConnectionState.Connected) await subscribe();
    }

    function onVisibilityChange() {
      if (!document.hidden) void read();
    }

    refresh.current = read;
    connection.on('GameChanged', read);
    connection.on('Reaction', (kind: unknown) => {
      if (active && isReactionKind(kind)) setReaction({ kind, sequence: ++reactionSequence.current });
    });
    connection.onreconnecting(disconnected);
    connection.onclose(disconnected);
    connection.onreconnected(subscribe);
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', onVisibilityChange);
    void read().then(() => { if (active) void reconnect(); });
    const recovery = window.setInterval(() => {
      if (!subscribed || failing) void read();
      if (!subscribed) void reconnect();
    }, 3_000);

    return () => {
      active = false;
      controller.abort();
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(recovery);
      refresh.current = async () => {};
      void connection.stop();
      if (screen) setScreenLanguage();
    };
  }, [code, token, screen]);

  return { snapshot, error, errorStatus, live, refresh, reaction };
}

export function useCountdown(snapshot: Snapshot | null, refresh: () => void) {
  const [now, setNow] = useState(() => performance.now());
  const deadline = snapshot?.game.deadlineUtc;
  const observedAt = snapshot?.observedAt ?? 0;
  const serverNow = snapshot?.game.serverNow ?? '';
  const left = deadline
    ? Math.max(0, Math.ceil((Date.parse(deadline) - Date.parse(serverNow) - Math.max(0, now - observedAt)) / 1_000))
    : null;

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(timer);
  }, [deadline]);

  useEffect(() => {
    if (deadline && left === 0) refresh();
  }, [deadline, left, refresh]);

  return left;
}
