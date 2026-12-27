import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Game } from './api';
import { tr } from './language';
import { prefersReducedMotion } from './RevealStage';

const transitionKey = 'roundmates:screen-transitions';

export function useRoomTransitions(game: Game | undefined, target: RefObject<HTMLDivElement | null>) {
  const [enabled, setEnabled] = useState(() => localStorage.getItem(transitionKey) === '1');
  const previous = useRef('');
  const key = game ? JSON.stringify([game.phase, game.questionNumber, game.reviewAnswer?.number,
    game.reviewPage, game.highlightIndex, game.conversation?.id]) : '';

  useEffect(() => {
    const old = previous.current;
    previous.current = key;
    if (!old || !key || old === key || !enabled || prefersReducedMotion() || !target.current?.animate) return;
    const animation = target.current.animate([
      { opacity: 0, transform: 'translateY(18px) scale(.97) rotate(-.35deg)' },
      { opacity: 1, transform: 'translateY(-2px) scale(1.005) rotate(.08deg)', offset: 0.7 },
      { opacity: 1, transform: 'translateY(0) scale(1) rotate(0)' },
    ], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
    return () => animation.cancel();
  }, [enabled, key, target]);

  return {
    enabled,
    toggle() {
      setEnabled(current => {
        localStorage.setItem(transitionKey, current ? '0' : '1');
        return !current;
      });
    },
  };
}

type Cue = 'preview' | 'question' | 'reveal' | 'round' | 'standings' | 'finale';
const notes: Record<Cue, number[]> = {
  preview: [523, 659], question: [440, 554], reveal: [523, 659, 784],
  round: [392, 523], standings: [494, 587, 659], finale: [523, 659, 784, 1047],
};

function playCue(audio: AudioContext, cue: Cue) {
  const start = audio.currentTime;
  for (const [index, frequency] of notes[cue].entries()) {
    const time = start + index * 0.12;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(frequency, time);
    volume.gain.setValueAtTime(0.001, time);
    volume.gain.exponentialRampToValueAtTime(0.1, time + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    tone.connect(volume).connect(audio.destination);
    tone.start(time);
    tone.stop(time + 0.19);
    tone.onended = () => { tone.disconnect(); volume.disconnect(); };
  }
}

function cueFor(phase: Game['phase'] | undefined): Cue | undefined {
  switch (phase) {
    case 'RoundIntroduction': return 'round';
    case 'QuestionActive': return 'question';
    case 'ResultsRevealed': return 'reveal';
    case 'Leaderboard': return 'standings';
    case 'BonusFinale':
    case 'GameFinished': return 'finale';
  }
}

export function useRoomSound(game: Game | undefined) {
  const context = useRef<AudioContext | null>(null);
  const enabledRef = useRef(false);
  const starting = useRef(false);
  const previous = useRef('');
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const phase = game?.phase;
  const number = game?.questionNumber;

  useEffect(() => {
    const key = phase ? `${number}:${phase}` : '';
    const old = previous.current;
    previous.current = key;
    const cue = cueFor(phase);
    const audio = context.current;
    if (old && key && old !== key && enabledRef.current && audio?.state === 'running' && cue) playCue(audio, cue);
  }, [number, phase]);

  useEffect(() => () => {
    enabledRef.current = false;
    if (context.current) void context.current.close();
  }, []);

  const toggle = useCallback(async () => {
    if (starting.current) return;
    if (enabledRef.current) {
      enabledRef.current = false;
      setEnabled(false);
      setError('');
      return;
    }
    starting.current = true;
    setBusy(true);
    setError('');
    try {
      const Constructor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Constructor) throw new Error('AudioContext unavailable');
      const audio = !context.current || context.current.state === 'closed'
        ? context.current = new Constructor() : context.current;
      audio.onstatechange = () => {
        if (enabledRef.current && audio.state !== 'running') {
          enabledRef.current = false;
          setEnabled(false);
          setError(tr('Geluid is onderbroken. Zet geluidseffecten opnieuw aan op dit apparaat.',
            'Sound was interrupted. Turn sound effects on again on this device.',
            'El sonido se ha interrumpido. Vuelve a activar los efectos en este dispositivo.'));
        }
      };
      let timeout: number | undefined;
      try {
        await Promise.race([
          audio.resume(),
          new Promise<never>((_, reject) => {
            timeout = window.setTimeout(() => reject(new Error('AudioContext resume timed out')), 4000);
          }),
        ]);
      } finally {
        window.clearTimeout(timeout);
      }
      if (audio.state !== 'running') throw new Error('AudioContext not running');
      playCue(audio, 'preview');
      enabledRef.current = true;
      setEnabled(true);
    } catch {
      setError(tr('Geluid kon niet starten. Controleer het volume en tik opnieuw op dit apparaat.',
        'Sound could not start. Check the volume and try again on this device.',
        'No se pudo iniciar el sonido. Comprueba el volumen y vuelve a intentarlo en este dispositivo.'));
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }, []);

  return { enabled, busy, error, toggle };
}
