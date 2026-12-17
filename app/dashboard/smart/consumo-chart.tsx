"use client";

import { useState } from "react";
import { trendAxis, type TrendPoint } from "@/lib/fuel";

// Pianifica → Auto e carburante: consumo di ogni tratto da pieno a pieno nel tempo, con la media.
// Un punto per pieno; i parziali entrano nel pieno dopo (il loro consumo da soli non si sa).
// Toccando un punto se ne leggono i dettagli nella riga sopra il grafico.

const dec = (n: number, digits = 1) => n.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: digits });
const dateIT = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "short" });
const dateLong = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });
const dayNum = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;

function vsText(p: TrendPoint): string {
  if (p.vsAverage == null || Math.abs(p.vsAverage) < 1) return "in media";
  return p.vsAverage > 0 ? `${dec(p.vsAverage, 0)}% meglio della media` : `${dec(-p.vsAverage, 0)}% peggio della media`;
}

export function ConsumoChart({ points, average, unit }: { points: TrendPoint[]; average: number; unit: string }) {
  const [sel, setSel] = useState<number | null>(null);
  if (points.length === 0) return null;
  const last = points[points.length - 1];

  if (points.length === 1) {
    return (
      <p className="text-xs text-muted-foreground">
        Il grafico del consumo pieno per pieno compare dal secondo pieno con i km.
      </p>
    );
  }

  const W = 320, H = 150, L = 30, R = 8, T = 10, B = 22;
  const { min, max } = trendAxis([...points.map(p => p.kmPerUnit), average]);
  const d0 = dayNum(points[0].date), d1 = dayNum(last.date);
  const x = (iso: string) => L + (d1 === d0 ? 0.5 : (dayNum(iso) - d0) / (d1 - d0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const ticks = [min, (min + max) / 2, max];
  const shown = sel != null ? points[sel] : last;
  const xs = points.map(p => x(p.date));

  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Consumo pieno per pieno</p>
        <p className="text-xs text-muted-foreground">media {dec(average)} km/{unit}</p>
      </div>
      <p className="text-sm min-h-10" aria-live="polite">
        <span className="text-muted-foreground">{sel != null ? `Pieno del ${dateLong(shown.date)}` : `Ultimo pieno (${dateIT(shown.date)})`}: </span>
        <span className="font-semibold tabular-nums">{dec(shown.kmPerUnit)} km/{unit}</span>
        <span className="text-muted-foreground"> · {vsText(shown)} · {dec(shown.km, 0)} km
          {shown.partials > 0 ? ` (con ${shown.partials} ${shown.partials === 1 ? "parziale" : "parziali"})` : ""}</span>
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto select-none touch-manipulation"
        role="img"
        aria-label={`Consumo di ${points.length} pieni, da ${dec(Math.min(...points.map(p => p.kmPerUnit)))} a ${dec(Math.max(...points.map(p => p.kmPerUnit)))} km/${unit}, media ${dec(average)}`}
        onMouseLeave={() => setSel(null)}
      >
        {/* griglia e asse */}
        {ticks.map(t => (
          <g key={t} className="text-muted-foreground">
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={0.15} strokeWidth={1} />
            <text x={L - 5} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10} fill="currentColor">{dec(t)}</text>
          </g>
        ))}
        {/* media */}
        <line x1={L} x2={W - R} y1={y(average)} y2={y(average)} stroke="currentColor" className="text-muted-foreground"
          strokeWidth={1.5} strokeDasharray="4 4" />
        {/* linea del consumo */}
        <polyline
          points={points.map((p, i) => `${xs[i].toFixed(1)},${y(p.kmPerUnit).toFixed(1)}`).join(" ")}
          fill="none" stroke="currentColor" className="text-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
        />
        {/* punti: anello del colore dello sfondo per staccarli dalla linea */}
        {points.map((p, i) => (
          <circle key={p.endId} cx={xs[i]} cy={y(p.kmPerUnit)} r={sel === i ? 6 : 4}
            fill="currentColor" className="text-primary" stroke="var(--background, white)" strokeWidth={2} />
        ))}
        {/* date: prima e ultima */}
        <g className="text-muted-foreground" fontSize={10} fill="currentColor">
          <text x={xs[0]} y={H - 6} textAnchor="start">{dateIT(points[0].date)}</text>
          <text x={xs[xs.length - 1]} y={H - 6} textAnchor="end">{dateIT(last.date)}</text>
        </g>
        {/* zone da toccare, più larghe dei punti */}
        {points.map((p, i) => {
          const left = i === 0 ? L : (xs[i - 1] + xs[i]) / 2;
          const right = i === points.length - 1 ? W - R : (xs[i] + xs[i + 1]) / 2;
          return (
            <rect key={`hit-${p.endId}`} x={left} y={0} width={Math.max(1, right - left)} height={H} fill="transparent"
              onMouseEnter={() => setSel(i)} onClick={() => setSel(i)}>
              <title>{`${dateLong(p.date)}: ${dec(p.kmPerUnit)} km/${unit}`}</title>
            </rect>
          );
        })}
      </svg>
      <p className="text-xs text-muted-foreground">
        Linea tratteggiata: la media. Più in alto vuol dire meno carburante per km. I rifornimenti parziali entrano nel pieno dopo.
      </p>
    </div>
  );
}
