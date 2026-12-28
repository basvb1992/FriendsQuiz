import type { CSSProperties } from 'react';
import { Mark } from './Mark';
import { cast, Face, Phone } from './promoStage';

type SocialStageProps = {
  label: string;
  eyebrow: string;
  mood: string;
  text: string;
  hint: string;
  dock: string;
  title: string;
  note: string;
  caption: string;
};

const index = (value: number) => ({ '--i': value }) as CSSProperties;

/** The hero of the social page: the TV shows a ritual instead of a question and the phone shows its title. */
export function SocialStageMock({ label, eyebrow, mood, text, hint, dock, title, note, caption }: SocialStageProps) {
  return (
    <figure className="promo-stage">
      <div className="promo-stage-art" role="img" aria-label={label}>
        <div className="promo-tv" aria-hidden="true">
          <div className="promo-tv-screen">
            <div className="promo-tv-top">
              <Mark title="" className="promo-tv-mark" />
              <span>{eyebrow}</span>
              <span className="borrel-chip">{mood}</span>
            </div>
            <p className="borrel-ritual-text">{text}</p>
            <p className="borrel-ritual-hint">{hint}</p>
            <div className="promo-tv-dock">
              <ul>{cast.map((player, position) => <li key={player.id} style={index(position)}><Face index={position} /></li>)}</ul>
              <span>{dock}</span>
            </div>
          </div>
        </div>
        <Phone className="promo-stage-phone">
          <div className="promo-phone-top"><Mark title="" className="promo-phone-mark" /><span>18+</span></div>
          <p className="borrel-phone-eyebrow">{mood}</p>
          <p className="promo-phone-q">{title}</p>
          <p className="promo-phone-note">{note}</p>
        </Phone>
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** A small phone for the step overview: a ritual with its title and a reminder that passing is fine. */
export function RitualScreen({ mood, title, note }: { mood: string; title: string; note: string }) {
  return (
    <Phone className="promo-phone-mini">
      <div className="promo-phone-top"><Mark title="" className="promo-phone-mark" /><span>18+</span></div>
      <p className="borrel-phone-eyebrow">{mood}</p>
      <p className="promo-phone-q">{title}</p>
      <p className="promo-phone-note">{note}</p>
    </Phone>
  );
}
