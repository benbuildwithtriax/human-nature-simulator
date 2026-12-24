import { useEffect, useMemo, useRef, useState } from 'react';
import { alivePeople } from '../engine/core';
import { liveRels } from '../engine/metrics';
import { REL_LABEL, avgTrust, strength } from '../engine/relationships';
import type { Person, RelKind, Relationship } from '../engine/types';
import { useSim, useWorld } from '../store/useSim';
import { useWidth } from '../ui/charts';
import { Btn, Chip, Empty, KIND_COLOR, NEGATIVE, PageHeader, Panel, Sigil, Who } from '../ui/primitives';

const KINDS: RelKind[] = ['friendship', 'family', 'kin', 'romantic', 'partnership', 'mentorship', 'rivalry', 'distrust', 'hostility', 'acquaintance'];
const H = 640;

interface Pt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fixed?: boolean;
}

/** A small force-directed layout: allies pull together, enemies push apart. */
function useLayout(nodes: Person[], edges: Relationship[], width: number) {
  const pts = useRef(new Map<string, Pt>());
  const alpha = useRef(1);
  const [, setFrame] = useState(0);
  const sig = `${nodes.length}:${edges.length}:${width}`;

  useEffect(() => {
    alpha.current = Math.max(alpha.current, 0.35);
  }, [sig]);

  useEffect(() => {
    if (!width) return;
    let raf = 0;
    const tick = () => {
      const P = pts.current;
      const cx = width / 2;
      const cy = H / 2;
      nodes.forEach((n, i) => {
        if (!P.has(n.id)) {
          const a = (i / Math.max(1, nodes.length)) * Math.PI * 2;
          P.set(n.id, { x: cx + Math.cos(a) * width * 0.3, y: cy + Math.sin(a) * H * 0.33, vx: 0, vy: 0 });
        }
      });
      const live = new Set(nodes.map((n) => n.id));
      for (const id of P.keys()) if (!live.has(id)) P.delete(id);

      if (alpha.current > 0.012) {
        const a = alpha.current;
        const list = nodes.map((n) => P.get(n.id)!);
        const k = Math.sqrt((width * H) / Math.max(1, nodes.length)) * 0.78;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          for (let j = i + 1; j < list.length; j++) {
            const q = list[j];
            let dx = p.x - q.x;
            let dy = p.y - q.y;
            const d2 = dx * dx + dy * dy || 1;
            const d = Math.sqrt(d2);
            const f = ((k * k) / d2) * a * 0.9;
            dx /= d;
            dy /= d;
            p.vx += dx * f;
            p.vy += dy * f;
            q.vx -= dx * f;
            q.vy -= dy * f;
          }
          p.vx += (cx - p.x) * 0.006 * a;
          p.vy += (cy - p.y) * 0.012 * a;
        }
        for (const e of edges) {
          const p = P.get(e.a);
          const q = P.get(e.b);
          if (!p || !q) continue;
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const neg = e.affinity < -15;
          const want = neg ? k * 2.1 : k * (1.35 - Math.min(0.8, strength(e) / 125));
          const f = ((d - want) / d) * (neg ? 0.012 : 0.045) * a;
          p.vx += dx * f;
          p.vy += dy * f;
          q.vx -= dx * f;
          q.vy -= dy * f;
        }
        for (const p of list) {
          if (p.fixed) {
            p.vx = p.vy = 0;
            continue;
          }
          p.vx *= 0.82;
          p.vy *= 0.82;
          p.x = Math.max(34, Math.min(width - 34, p.x + p.vx));
          p.y = Math.max(26, Math.min(H - 30, p.y + p.vy));
        }
        alpha.current *= 0.985;
        setFrame((f) => f + 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, sig]);

  return {
    pts: pts.current,
    reheat: (v = 0.5) => {
      alpha.current = Math.max(alpha.current, v);
    },
  };
}

export function Relationships() {
  const w = useWorld();
  const openDossier = useSim((s) => s.select);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [shown, setShown] = useState<Set<RelKind>>(() => new Set(KINDS.filter((k) => k !== 'acquaintance')));
  const [minStrength, setMinStrength] = useState(30);
  const [focus, setFocus] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const drag = useRef<{ id: string; moved: boolean } | null>(null);

  const people = alivePeople(w);
  const rels = liveRels(w);
  const counts = useMemo(() => {
    const c = {} as Record<RelKind, number>;
    for (const k of KINDS) c[k] = 0;
    for (const r of rels) c[r.kind]++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w.day, w.nextId, rels.length]);
  const edges = rels.filter((r) => shown.has(r.kind) && strength(r) >= minStrength);
  const { pts, reheat } = useLayout(people, edges, width);

  const focusP = focus ? w.people[focus] : null;
  useEffect(() => {
    if (focus && !w.people[focus]?.alive) setFocus(null);
  }, [focus, w, w.day]);
  const neighbours = useMemo(() => {
    const s = new Set<string>();
    const id = hover ?? focus;
    if (!id) return s;
    for (const e of edges) {
      if (e.a === id) s.add(e.b);
      if (e.b === id) s.add(e.a);
    }
    return s;
  }, [edges, focus, hover]);
  const lit = hover ?? focus;
  const focusEdges = focus
    ? rels
        .filter((r) => (r.a === focus || r.b === focus) && r.kind !== 'acquaintance')
        .sort((a, b) => strength(b) - strength(a))
    : [];

  const toggle = (k: RelKind) =>
    setShown((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <div>
      <PageHeader numeral="III" title="Relationships">
        The living social network of {w.name}. Allies are drawn together and enemies pushed apart. Select anyone to inspect their connections; drag to rearrange.
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Relationship types shown">
          {KINDS.map((k) => (
            <Chip key={k} color={KIND_COLOR[k]} active={shown.has(k)} onClick={() => toggle(k)} title={`${shown.has(k) ? 'Hide' : 'Show'} ${REL_LABEL[k].toLowerCase()} ties`}>
              {REL_LABEL[k]} <span className="num text-mute">{counts[k]}</span>
            </Chip>
          ))}
        </div>
        <label className="flex items-center gap-3 text-xs text-dim">
          <span className="label">Min. strength</span>
          <input type="range" min={0} max={90} step={5} value={minStrength} onChange={(e) => setMinStrength(Number(e.target.value))} className="!w-32" />
          <span className="num w-6">{minStrength}</span>
        </label>
        <span className="num text-xs text-mute">
          {edges.length} of {rels.length} ties shown
        </span>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel boxed pad={false} className="overflow-hidden">
          <div ref={ref} className="relative">
            <svg
              width={width || '100%'}
              height={H}
              className="block touch-none select-none"
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d) return;
                const r = e.currentTarget.getBoundingClientRect();
                const p = pts.get(d.id);
                if (!p) return;
                p.x = e.clientX - r.left;
                p.y = e.clientY - r.top;
                p.fixed = true;
                d.moved = true;
                reheat(0.25);
              }}
              onPointerUp={() => {
                const d = drag.current;
                if (d) {
                  const p = pts.get(d.id);
                  if (p) p.fixed = false;
                  if (!d.moved) setFocus((f) => (f === d.id ? null : d.id));
                }
                drag.current = null;
              }}
              onPointerLeave={() => {
                if (drag.current) {
                  const p = pts.get(drag.current.id);
                  if (p) p.fixed = false;
                }
                drag.current = null;
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setFocus(null);
              }}
              role="img"
              aria-label="Network graph of relationships"
            >
              {edges.map((e) => {
                const p = pts.get(e.a);
                const q = pts.get(e.b);
                if (!p || !q) return null;
                const s = strength(e);
                const on = !lit || e.a === lit || e.b === lit;
                return (
                  <line
                    key={e.a + e.b}
                    x1={p.x}
                    y1={p.y}
                    x2={q.x}
                    y2={q.y}
                    stroke={KIND_COLOR[e.kind]}
                    strokeWidth={0.6 + (s / 100) * 2.6}
                    strokeDasharray={NEGATIVE.includes(e.kind) ? '5 4' : undefined}
                    opacity={on ? (lit ? 0.95 : 0.3 + (s / 100) * 0.5) : 0.05}
                    strokeLinecap="round"
                  />
                );
              })}
              {people.map((n) => {
                const p = pts.get(n.id);
                if (!p) return null;
                const on = !lit || n.id === lit || neighbours.has(n.id);
                const r = 6 + (n.influence / 100) * 11;
                return (
                  <g
                    key={n.id}
                    transform={`translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`}
                    opacity={on ? 1 : 0.18}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      drag.current = { id: n.id, moved: false };
                    }}
                    onPointerEnter={() => !drag.current && setHover(n.id)}
                    onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
                    onDoubleClick={() => openDossier(n.id)}
                  >
                    <circle r={r + 5} fill="transparent" />
                    <circle r={r} style={{ fill: `hsl(${n.hue} 22% var(--node-l))` }} stroke={n.id === focus ? 'var(--color-gold)' : n.office ? 'var(--color-gold-soft)' : `hsl(${n.hue} 24% 58%)`} strokeWidth={n.id === focus ? 2.5 : 1.3} />
                    <text y={r + 11} textAnchor="middle" fontSize="10" fill={n.id === lit ? 'var(--color-fg)' : 'var(--color-dim)'} fontFamily="var(--font-sans)" stroke="var(--color-panel)" strokeWidth="3" paintOrder="stroke">
                      {n.first}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-mute">Node size = influence · line weight = strength · dashed = adversarial · double-click for dossier</div>
          </div>
        </Panel>

        <div className="space-y-5">
          <Panel title={focusP ? 'Selected individual' : 'Inspect a connection'}>
            {!focusP ? (
              <Empty>Click a node to see who they are tied to, and how.</Empty>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <Sigil person={focusP} size={44} ring />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-xl leading-tight font-semibold">{focusP.name}</div>
                    <div className="truncate text-xs text-dim">
                      {focusP.occupation} · influence {Math.round(focusP.influence)} · reputation {Math.round(focusP.reputation)}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex gap-2">
                  <Btn small tone="gold" onClick={() => openDossier(focusP.id)}>
                    Open dossier
                  </Btn>
                  <Btn small tone="ghost" onClick={() => setFocus(null)}>
                    Clear
                  </Btn>
                </div>
                <div className="label mt-4 mb-2">
                  {focusEdges.length} significant {focusEdges.length === 1 ? 'tie' : 'ties'}
                </div>
                <ul className="-mx-1 max-h-[410px] space-y-0.5 overflow-y-auto pr-1">
                  {focusEdges.map((r) => {
                    const o = w.people[r.a === focus ? r.b : r.a];
                    return (
                      <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded px-1 py-1.5 hover:bg-raise" onPointerEnter={() => setHover(o.id)} onPointerLeave={() => setHover(null)}>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: KIND_COLOR[r.kind] }} />
                            <button type="button" className="truncate text-[13px] hover:text-gold" onClick={() => setFocus(o.id)}>
                              {o.name}
                            </button>
                          </div>
                          <div className="num pl-4 text-[10.5px] text-mute">
                            {r.bond === 'married' ? 'Married' : r.bond === 'dating' ? 'Courting' : REL_LABEL[r.kind]} · affinity {Math.round(r.affinity)} · trust {Math.round(avgTrust(r))}
                          </div>
                        </div>
                        <span className="num text-[13px]">{strength(r)}</span>
                      </li>
                    );
                  })}
                  {!focusEdges.length && <Empty>No significant ties yet.</Empty>}
                </ul>
              </>
            )}
          </Panel>
          <Panel title="Reading the network">
            <ul className="space-y-1.5 text-xs leading-snug text-dim">
              <li>
                <span className="text-fg">Affinity</span> runs from −100 to +100 and is shared; <span className="text-fg">trust</span> runs 0–100 and is held separately by each side.
              </li>
              <li>Friendships fade without contact. Betrayals are remembered, and gossip carries them to the victim’s friends.</li>
              <li>
                A tie becomes <span className="text-fg">family-like</span> only after long acquaintance, deep affinity and high mutual trust.
              </li>
            </ul>
            {(() => {
              const top = [...rels].sort((a, b) => strength(b) - strength(a))[0];
              return top ? (
                <p className="mt-3 border-t border-line pt-3 text-xs text-mute">
                  Strongest tie in town: <Who person={w.people[top.a]} /> &amp; <Who person={w.people[top.b]} /> ({REL_LABEL[top.kind].toLowerCase()}, {strength(top)}).
                </p>
              ) : null;
            })()}
          </Panel>
        </div>
      </div>
    </div>
  );
}
