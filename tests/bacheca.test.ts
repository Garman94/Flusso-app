import { test } from "node:test";
import assert from "node:assert/strict";
import { bachecaSummary } from "../lib/bacheca";
import { heroNumbers } from "../lib/hero-numbers";
import { upcomingItems, type UpcomingItem } from "../lib/upcoming";
import type { HeroTx, RecurringRow } from "../app/dashboard/hero-data";

function item(p: Partial<RecurringRow>): RecurringRow {
  return {
    id: p.name ?? "x", name: "Voce", tipologia: "fissa", frequency: "mensile", custom_days: null,
    amount: 10, amount_max: null, next_due_date: null, saving_start_date: null, debt_type: null,
    debt_total_amount: null, debt_start_date: null, due_day: null, due_month: null, match_keywords: [],
    secondary_name: null, end_date: null, last_paid_date: null, ...p,
  };
}
const tx = (date: string, amount: number, description: string, cat: string): HeroTx =>
  ({ date, amount, description, categories: { name: cat } });

// periodo di paga del 27: 27 nov – 26 dic 2026, oggi 12 dicembre
const FROM = "2026-11-27", TO = "2026-12-26", TODAY = "2026-12-12";

const ITEMS = [
  item({ name: "Affitto", amount: 650, due_day: 1, match_keywords: ["affitto"] }),   // pagato il 1°
  item({ name: "Netflix", amount: 13, due_day: 20, match_keywords: ["netflix"] }),   // in arrivo
  item({ name: "Telefono", amount: 10, due_day: 5, match_keywords: ["iliad"] }),     // il 5 non è arrivato
  item({ name: "Palestra", amount: 30, due_day: 15 }),                               // senza parola: non verificabile
  item({ name: "Mutuo", amount: 500, due_day: 15, match_keywords: ["mutuo"],
    debt_type: "mutuo", debt_total_amount: 100_000, debt_start_date: "2020-01-01" }),
];
const TXS = [
  tx("2026-11-27", 2000, "STIPENDIO", "Stipendio"),
  tx("2026-12-01", -650, "BONIFICO AFFITTO DICEMBRE", "Casa"),
  tx("2026-12-03", -120, "ESSELUNGA", "Spesa"),
  tx("2026-12-04", -100, "GIROCONTO", "Spostamenti"),
  tx("2026-12-06", 20, "RIMBORSO CENA", "Ristoranti"),
];

function riassunto(txs: HeroTx[], startingBalance: number | null) {
  const hero = heroNumbers({
    startingBalance, items: ITEMS, periodTxs: txs, budgetTotal: 400, ownerIncome: null, membersIncome: [],
    piggyBalance: 0, periodFrom: FROM, periodTo: TO, today: TODAY,
  });
  return bachecaSummary({
    payDay: 27, from: FROM, to: TO, today: TODAY, hero, periodTxs: txs, aggiornato: "2026-12-12T10:00:00.000Z",
    upcoming: upcomingItems(ITEMS as unknown as UpcomingItem[], txs, FROM, TO, TODAY),
  });
}

test("bacheca: gli stessi numeri della card del saldo e di «In arrivo»", () => {
  assert.deepEqual(riassunto(TXS, 1000), {
    periodo: { nome: "dicembre", da: FROM, a: TO, giorniAllaFine: 14 },
    entrate: 2000,
    uscite: 750, // giroconto fuori, la cena rimborsata abbassa la spesa
    budget: { speso: 750, totale: 1603 }, // 703 spese fisse + 500 mutuo + 400 budget
    // 430 da spendere (budget + palestra non verificabile) − (750 spese − 650 di affitto già pagato)
    spesa: { stato: "ok", importo: 330, alGiorno: 22, giorni: 15, soloConto: false },
    fisseDaPagare: 523, // mutuo, Netflix e telefono
    saldo: 2150,
    prossime: [
      { data: "2026-12-05", nome: "Telefono", importo: 10, scaduta: true },
      { data: "2026-12-15", nome: "Mutuo", importo: 500, scaduta: false },
      { data: "2026-12-20", nome: "Netflix", importo: 13, scaduta: false },
    ],
    aggiornato: "2026-12-12T10:00:00.000Z",
  });
});

test("bacheca: budget superato", () => {
  const s = riassunto([...TXS, tx("2026-12-10", -500, "MEDIAWORLD", "Tecnologia")], 1000);
  assert.deepEqual(s.spesa, { stato: "superato", importo: 170, giorni: 15 });
  assert.deepEqual(s.budget, { speso: 1250, totale: 1603 });
});

test("bacheca: senza saldo inserito niente «puoi spendere» né saldo, ma entrate e uscite sì", () => {
  const s = riassunto(TXS, null);
  assert.equal(s.saldo, null);
  assert.equal(s.spesa, null);
  assert.equal(s.budget, null);
  assert.equal(s.entrate, 2000);
  assert.equal(s.uscite, 750);
  assert.equal(s.prossime.length, 3);
});
