import { useMemo, useState } from 'react';
import { alivePeople, aliveBusinesses } from '../engine/core';
import type { Person, World } from '../engine/types';
import { useSim } from '../store/useSim';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  kind: 'home' | 'public' | 'civic' | 'firm';
  sub?: string;
}

const PLACES: Record<string, Box> = {
  oldgate: { x: 16, y: 16, w: 236, h: 132, label: 'Oldgate Terraces', kind: 'home' },
  amberhill: { x: 264, y: 16, w: 330, h: 132, label: 'Amber Hill', kind: 'home' },
  park: { x: 606, y: 16, w: 378, h: 132, label: 'Linden Park', kind: 'public' },
  assembly: { x: 16, y: 160, w: 168, h: 104, label: 'Assembly Hall', kind: 'civic' },
  bank: { x: 196, y: 160, w: 168, h: 104, label: 'Commons Bank', kind: 'civic' },
  square: { x: 376, y: 160, w: 248, h: 104, label: 'Founders’ Square', kind: 'public' },
  athenaeum: { x: 636, y: 160, w: 168, h: 104, label: 'The Athenaeum', kind: 'civic' },
  clinic: { x: 816, y: 160, w: 168, h: 104, label: 'St. Aldric Clinic', kind: 'civic' },
  lowmarket: { x: 16, y: 276, w: 236, h: 268, label: 'Lowmarket Rows', kind: 'home' },
  market: { x: 264, y: 276, w: 720, h: 268, label: 'The Market Quarter', kind: 'public' },
};

const COLS = 8;
const PW = 82;
const PH = 68;
const BASE_H = 560;
const BASE_ROWS = 3;
const firmBox = (slot: number, label: string, sub: string): Box => ({ x: 276 + (slot % COLS) * (PW + 6), y: 306 + Math.floor(slot / COLS) * (PH + 8), w: PW, h: PH, label, kind: 'firm', sub });

const STROKE = { home: 'var(--color-edge)', public: 'var(--color-edge)', civic: 'var(--color-gold-soft)', firm: 'var(--color-edge)' };

export function TownMap({ w }: { w: World }) {
  const select = useSim((s) => s.select);
  const selectedId = useSim((s) => s.selectedId);
  const [hover, setHover] = useState<Person | null>(null);

  const { boxes, pos, H } = useMemo(() => {
    const firms = aliveBusinesses(w);
    // The Market Quarter grows a row at a time as the town founds more enterprises than it was drawn for.
    const rows = Math.max(BASE_ROWS, Math.ceil((Math.max(-1, ...firms.map((b) => b.slot)) + 1) / COLS));
    const extra = (rows - BASE_ROWS) * (PH + 8);
    const boxes: Record<string, Box> = { ...PLACES, lowmarket: { ...PLACES.lowmarket, h: PLACES.lowmarket.h + extra }, market: { ...PLACES.market, h: PLACES.market.h + extra } };
    for (const b of firms) boxes[b.id] = firmBox(b.slot, b.name, b.kind);
    const groups = new Map<string, Person[]>();
    for (const p of alivePeople(w)) {
      const loc = boxes[p.location] ? p.location : boxes[p.home] ? p.home : 'square';
      const g = groups.get(loc) ?? [];
      g.push(p);
      groups.set(loc, g);
    }
    const pos = new Map<string, { x: number; y: number }>();
    for (const [loc, people] of groups) {
      const b = boxes[loc];
      const firm = b.kind === 'firm';
      const top = firm ? 30 : loc === 'market' ? b.h - 22 : 34;
      // A crowd closes up rather than spilling out of the place it is in.
      let pitch = firm ? 13 : 16;
      const fits = (q: number) => Math.max(1, Math.floor((b.w - 16) / q)) * (Math.floor(Math.max(0, b.h - top - 8) / q) + 1);
      while (pitch > 7 && fits(pitch) < people.length) pitch--;
      const perRow = Math.max(1, Math.floor((b.w - 16) / pitch));
      people
        .sort((a, c) => (a.id < c.id ? -1 : 1))
        .forEach((p, i) => {
          pos.set(p.id, { x: b.x + 14 + (i % perRow) * pitch, y: b.y + top + Math.floor(i / perRow) * pitch });
        });
    }
    return { boxes, pos, H: BASE_H + extra };
    // The world is mutated in place, so recompute each simulated day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, w.day, w.nextId]);

  const people = alivePeople(w);
  // Those something notable happened to today: the map shows where the day's news is.
  const news = new Set<string>();
  for (let i = w.events.length - 1; i >= 0 && w.events[i].day === w.day; i--) if (w.events[i].importance >= 2) for (const id of w.events[i].actors.slice(0, 3)) news.add(id);
  const residents = new Map<string, number>();
  for (const p of people) residents.set(p.home, (residents.get(p.home) ?? 0) + 1);
  const hp = hover ? pos.get(hover.id) : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 1000 ${H}`} className="block h-auto w-full" role="img" aria-label={`Map of ${w.name} showing where each resident is today`}>
        <defs>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-line)" strokeWidth="2" />
          </pattern>
        </defs>
        {Object.entries(boxes).map(([id, b]) => (
          <g key={id}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.kind === 'firm' ? 3 : 5} fill={b.kind === 'public' && id !== 'market' ? 'url(#hatch)' : 'var(--color-well)'} stroke={STROKE[b.kind]} strokeWidth="1" />
            {b.kind === 'firm' ? (
              <>
                <title>{`${b.label} — ${b.sub}`}</title>
                <text x={b.x + 6} y={b.y + 13} fontSize="8.5" fill="var(--color-dim)" fontFamily="var(--font-sans)" fontWeight="500">
                  {b.label.length > 17 ? b.label.slice(0, 16) + '…' : b.label}
                </text>
                <text x={b.x + 6} y={b.y + 23} fontSize="7" fill="var(--color-mute)" fontFamily="var(--font-mono)" letterSpacing="0.06em">
                  {b.sub!.toUpperCase()}
                </text>
              </>
            ) : (
              <>
                <text x={b.x + 10} y={b.y + 18} fontSize="9.5" fill={b.kind === 'civic' ? 'var(--color-gold-soft)' : 'var(--color-mute)'} fontFamily="var(--font-mono)" letterSpacing="0.14em">
                  {b.label.toUpperCase()}
                </text>
                {b.kind === 'home' && (
                  <text x={b.x + b.w - 10} y={b.y + 18} fontSize="9" textAnchor="end" fill="var(--color-mute)" fontFamily="var(--font-mono)" opacity="0.7">
                    {residents.get(id) ?? 0} live here
                  </text>
                )}
              </>
            )}
          </g>
        ))}
        {people.map((p) => {
          const at = pos.get(p.id);
          if (!at) return null;
          const sel = p.id === selectedId;
          const mood = p.mood.happiness;
          return (
            <g key={p.id} className="map-dot cursor-pointer" style={{ transform: `translate(${at.x}px, ${at.y}px)` }} onClick={() => select(p.id)} onPointerEnter={() => setHover(p)} onPointerLeave={() => setHover((h) => (h === p ? null : h))}>
              <circle r="9" fill="transparent" />
              {news.has(p.id) && <circle className="ring-out" r="5" fill="none" stroke="var(--color-gold)" strokeWidth="1.2" />}
              <circle r={sel || hover === p ? 6.5 : 5} style={{ fill: `hsl(${p.hue} ${Math.round(6 + mood * 0.5)}% var(--dot-l))` }} stroke={p.office ? 'var(--color-gold)' : sel ? 'var(--color-fg)' : 'var(--color-ink)'} strokeWidth={p.office || sel ? 1.8 : 1.2} />
              {p.hardship > 0 && <circle r="1.6" fill="var(--color-bad)" />}
            </g>
          );
        })}
      </svg>
      {hover && hp && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded border border-edge bg-raise px-2.5 py-1.5 whitespace-nowrap shadow-lg" style={{ left: `${(hp.x / 1000) * 100}%`, top: `calc(${(hp.y / H) * 100}% - 10px)` }}>
          <div className="text-[13px] font-medium">{hover.name}</div>
          <div className="text-[11px] text-dim">{hover.activity}</div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-mute">
        <span className="flex items-center gap-1.5">
          <svg width="10" height="10">
            <circle cx="5" cy="5" r="4" fill="var(--color-mute)" />
          </svg>
          one resident — more vivid when happier
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="12" height="12">
            <circle cx="6" cy="6" r="4" fill="var(--color-mute)" stroke="var(--color-gold)" strokeWidth="1.8" />
          </svg>
          the Steward
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="10" height="10">
            <circle cx="5" cy="5" r="4" fill="var(--color-mute)" />
            <circle cx="5" cy="5" r="1.6" fill="var(--color-bad)" />
          </svg>
          in hardship
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="14" height="14">
            <circle cx="7" cy="7" r="3" fill="var(--color-mute)" />
            <circle cx="7" cy="7" r="6" fill="none" stroke="var(--color-gold)" strokeWidth="1" />
          </svg>
          in today’s news
        </span>
        <span>Hover for today’s activity · click for the dossier</span>
      </div>
    </div>
  );
}
