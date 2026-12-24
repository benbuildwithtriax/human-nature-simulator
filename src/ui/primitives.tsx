import type { ReactNode } from 'react';
import { VIEWS, useSim } from '../store/useSim';
import type { EventCategory, Person, RelKind } from '../engine/types';

export const fmt = (n: number) => Math.round(n).toLocaleString('en-GB');
export const crowns = (n: number) => `${fmt(n)} cr`;

export const KIND_COLOR: Record<RelKind, string> = {
  acquaintance: 'var(--color-edge)',
  friendship: 'var(--color-s-aqua)',
  family: 'var(--color-s-amber)',
  kin: 'var(--color-gold)',
  romantic: 'var(--color-s-magenta)',
  partnership: 'var(--color-s-blue)',
  mentorship: 'var(--color-s-violet)',
  rivalry: 'var(--color-s-orange)',
  distrust: 'var(--color-mute)',
  hostility: 'var(--color-s-red)',
};
export const NEGATIVE: RelKind[] = ['rivalry', 'distrust', 'hostility'];

export const CATEGORY_COLOR: Record<EventCategory, string> = {
  economic: 'var(--color-s-amber)',
  social: 'var(--color-s-aqua)',
  political: 'var(--color-s-blue)',
  personal: 'var(--color-s-violet)',
  divine: 'var(--color-s-magenta)',
};

/**
 * A section of a page. It opens under a rule with a small-caps heading, like a column in a printed
 * almanac — not a card. `boxed` is for the few places that need a contained surface (forms, tables
 * of controls).
 */
export function Panel({ title, aside, children, className = '', pad = true, boxed }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; pad?: boolean; boxed?: boolean }) {
  if (boxed)
    return (
      <section className={`rounded-sm border border-line bg-panel ${className}`}>
        {title && (
          <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
            <h3 className="label !text-dim">{title}</h3>
            {aside && <div className="flex items-center gap-2 text-xs text-mute">{aside}</div>}
          </header>
        )}
        <div className={pad ? 'p-4' : ''}>{children}</div>
      </section>
    );
  return (
    <section className={`rule-top ${className}`}>
      {title && (
        <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 pt-2 pb-2.5">
          <h3 className="label !text-fg">{title}</h3>
          {aside && <div className="flex min-w-0 items-center gap-2 text-right text-xs text-mute">{aside}</div>}
        </header>
      )}
      <div className={title ? (pad ? 'pb-1' : '') : pad ? 'pt-3' : ''}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, children, aside }: { numeral?: string; title: string; children?: ReactNode; aside?: ReactNode }) {
  const view = useSim((s) => s.view);
  const numeral = VIEWS.find((v) => v.key === view)?.numeral;
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        {numeral && <div className="kicker mb-1.5">Section {numeral}</div>}
        <h1 className="font-display text-[44px] leading-[0.95] font-medium tracking-tight">{title}</h1>
        {children && <p className="mt-2.5 max-w-2xl text-[15px] leading-relaxed text-dim">{children}</p>}
      </div>
      {aside}
    </div>
  );
}

export function Btn({
  children,
  onClick,
  tone = 'default',
  active,
  disabled,
  title,
  className = '',
  small,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: 'default' | 'gold' | 'danger' | 'ghost';
  active?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
  small?: boolean;
}) {
  const tones = {
    default: 'border-line bg-raise text-fg hover:border-edge hover:bg-hover',
    gold: 'border-gold-soft bg-gold-deep text-gold hover:bg-gold-wash',
    danger: 'border-danger-line bg-danger text-warn hover:brightness-110',
    ghost: 'border-transparent text-dim hover:text-fg hover:bg-raise',
  };
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[3px] border ${small ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-[13px]'} font-medium whitespace-nowrap transition-colors disabled:opacity-40 ${
        active ? 'border-gold-soft bg-gold-deep text-gold' : tones[tone]
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function Chip({ children, color, onClick, active, title }: { children: ReactNode; color?: string; onClick?: () => void; active?: boolean; title?: string }) {
  const cls = `inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap transition-colors ${
    active === undefined ? 'border-line text-dim' : active ? 'border-edge bg-raise text-fg' : 'border-line text-mute hover:text-dim'
  } ${onClick ? 'cursor-pointer' : ''}`;
  const inner = (
    <>
      {color && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color, opacity: active === false ? 0.4 : 1 }} />}
      {children}
    </>
  );
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} title={title} aria-pressed={active}>
      {inner}
    </button>
  ) : (
    <span className={cls} title={title}>
      {inner}
    </span>
  );
}

/** A thin 0–100 meter. `mid` draws a tick at 50 for traits that are relative to the average. */
export function Meter({ value, color = 'var(--color-gold)', mid, height = 3 }: { value: number; color?: string; mid?: boolean; height?: number }) {
  return (
    <div className="relative w-full overflow-hidden rounded-full bg-line" style={{ height }} role="meter" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
      {mid && <div className="absolute top-0 left-1/2 h-full w-px bg-ink" />}
    </div>
  );
}

export function MeterRow({ label, value, color, mid }: { label: string; value: number; color?: string; mid?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_2.2rem] items-center gap-x-3">
      <div>
        <div className="mb-1 text-xs text-dim">{label}</div>
        <Meter value={value} color={color} mid={mid} />
      </div>
      <div className="num self-end text-right text-xs">{Math.round(value)}</div>
    </div>
  );
}

/** A generated emblem: every individual gets a unique geometric sigil. */
export function Sigil({ person, size = 40, ring }: { person: Person; size?: number; ring?: boolean }) {
  const s = person.sigil;
  const n = 3 + (s % 5);
  const rot = (s >> 3) % 360;
  const inner = 0.28 + ((s >> 5) % 30) / 100;
  const style = (s >> 9) % 3;
  const col = `hsl(${person.hue} 28% var(--figure-l))`;
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? 0.78 : style === 0 ? 0.78 * inner : style === 1 ? 0.5 : 0.78;
    const a = ((i * 180) / n + rot) * (Math.PI / 180);
    pts.push(`${(50 + Math.cos(a) * r * 50).toFixed(1)},${(50 + Math.sin(a) * r * 50).toFixed(1)}`);
  }
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className="shrink-0" style={{ opacity: person.alive ? 1 : 0.45 }} aria-hidden>
      <circle cx="50" cy="50" r="48" fill="var(--color-well)" stroke={ring ? 'var(--color-gold)' : 'var(--color-edge)'} strokeWidth={ring ? 3 : 2} />
      <polygon points={pts.join(' ')} fill="none" style={{ stroke: col }} strokeWidth="2.5" strokeLinejoin="round" opacity="0.55" />
      <text x="50" y="51" textAnchor="middle" dominantBaseline="central" fontFamily="var(--font-display)" fontSize="34" fontWeight="600" style={{ fill: col }}>
        {person.first[0]}
        {person.last[0]}
      </text>
    </svg>
  );
}

/** A person's name that opens their dossier. */
export function Who({ person, className = '', full = true }: { person: Person | undefined; className?: string; full?: boolean }) {
  const select = useSim((s) => s.select);
  if (!person) return <span className="text-mute">someone</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        select(person.id);
      }}
      className={`text-left underline decoration-line decoration-1 underline-offset-[3px] transition-colors hover:text-gold hover:decoration-gold-soft ${person.alive ? '' : 'text-mute'} ${className}`}
    >
      {full ? person.name : person.first}
    </button>
  );
}

export function Delta({ value, invert, suffix = '' }: { value: number; invert?: boolean; suffix?: string }) {
  if (!Number.isFinite(value) || Math.abs(value) < 0.05) return <span className="num text-[11px] text-mute">— steady</span>;
  const good = invert ? value < 0 : value > 0;
  return (
    <span className="num text-[11px]" style={{ color: good ? 'var(--color-good)' : 'var(--color-bad)' }}>
      {value > 0 ? '▲' : '▼'} {Math.abs(value) >= 100 ? fmt(Math.abs(value)) : Math.abs(value).toFixed(1)}
      {suffix}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-6 text-center text-sm text-mute italic">{children}</div>;
}
