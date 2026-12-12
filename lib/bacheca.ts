// Riassunto per la Bacheca di Marco (GET /api/bacheca, progetto Bacheca su Cloudflare): gli stessi
// numeri della card del saldo e di "In arrivo" in dashboard, per i suoi riquadri. Li calcolano
// lib/hero-numbers.ts e lib/upcoming.ts, come per l'email del lunedì: qui si scelgono e si danno
// in un formato semplice. La Bacheca lo legge ogni 30 minuti con una chiave sua (BACHECA_KEY) e solo
// per un utente (BACHECA_USER_ID): vedi app/api/bacheca/route.ts.
// Sullo schermo in salotto mostra solo speso / previsto e quanto resta; saldo, entrate e scadenze
// solo nella sua app. Funzione pura: test in tests/bacheca.test.ts.

import type { HeroNumbers } from "./hero-numbers";
import { moneyTotals, type MoneyTx } from "./money";
import { periodName } from "./recap";
import { daysBetweenISO } from "./spendable";
import type { UpcomingRow } from "./upcoming";

export type BachecaSpesa =
  /** si possono spendere ancora `importo` €, circa `alGiorno` al giorno; soloConto: limitato dai soldi sul conto, non dal budget */
  | { stato: "ok"; importo: number; alGiorno: number; giorni: number; soloConto: boolean }
  /** budget del periodo superato di `importo` */
  | { stato: "superato"; importo: number; giorni: number }
  /** per le spese fisse e le rate ancora da pagare mancano `importo` €, contando le entrate in arrivo */
  | { stato: "mancano"; importo: number; giorni: number }
  /** nessun budget per le spese di tutti i giorni */
  | { stato: "senza-budget" };

export type BachecaSummary = {
  periodo: { nome: string; da: string; a: string; giorniAllaFine: number };
  entrate: number;
  uscite: number;
  /** speso = uscite del periodo; totale = spese previste (fisse, rate, accantonamenti, budget). null se non c'è un piano */
  budget: { speso: number; totale: number } | null;
  /** "Puoi spendere ancora" della dashboard; null se il saldo non è mai stato inserito */
  spesa: BachecaSpesa | null;
  /** spese fisse e rate riconoscibili ancora da pagare in questo periodo */
  fisseDaPagare: number;
  /** saldo di oggi (somma dei conti); null se non è mai stato inserito */
  saldo: number | null;
  /** spese fisse, rate e spese dell'anno ancora da pagare: prima quelle non trovate, poi per data */
  prossime: { data: string; nome: string; importo: number; scaduta: boolean }[];
  aggiornato: string;
};

export const PROSSIME_MAX = 5;

const round2 = (n: number) => Math.round(n * 100) / 100;

export function bachecaSummary(p: {
  payDay: number;
  from: string;
  to: string;
  /** oggi, YYYY-MM-DD (todayISO) */
  today: string;
  /** heroNumbers(...): null se il saldo a inizio periodo non è mai stato inserito */
  hero: HeroNumbers | null;
  /** upcomingItems(...) */
  upcoming: UpcomingRow[];
  /** movimenti del periodo: servono per entrate e uscite quando hero è null */
  periodTxs: MoneyTx[];
  /** quando è stato fatto il riassunto (ISO); di default adesso */
  aggiornato?: string;
}): BachecaSummary {
  const { hero } = p;
  const totals = hero ? { income: hero.income, expenses: hero.expensesAbs } : moneyTotals(p.periodTxs);
  const s = hero?.spend;
  const spesa: BachecaSpesa | null =
    !s ? null
    : s.kind === "ok" ? { stato: "ok", importo: s.amount, alGiorno: s.perDay, giorni: s.days, soloConto: s.capped }
    : s.kind === "over" ? { stato: "superato", importo: s.amount, giorni: s.days }
    : s.kind === "short" ? { stato: "mancano", importo: s.amount, giorni: s.days }
    : { stato: "senza-budget" };

  return {
    periodo: {
      nome: periodName(p.payDay, { from: p.from, to: p.to }).month,
      da: p.from,
      a: p.to,
      giorniAllaFine: Math.max(0, daysBetweenISO(p.today, p.to)),
    },
    entrate: round2(totals.income),
    uscite: round2(totals.expenses),
    budget: hero && hero.spesePreviste > 0 ? { speso: round2(hero.expensesAbs), totale: round2(hero.spesePreviste) } : null,
    spesa,
    fisseDaPagare: round2(hero?.projection.committedRemaining ?? 0),
    saldo: hero ? round2(hero.actualToday) : null,
    prossime: p.upcoming
      .filter(r => (r.state === "missing" || r.state === "upcoming") && r.date)
      .slice(0, PROSSIME_MAX)
      .map(r => ({ data: r.date!, nome: r.name, importo: round2(r.amount), scaduta: r.state === "missing" })),
    aggiornato: p.aggiornato ?? new Date().toISOString(),
  };
}
