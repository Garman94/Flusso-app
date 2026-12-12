import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { todayISO } from "@/lib/dates";
import { currentPeriod } from "@/lib/period";
import { heroNumbers } from "@/lib/hero-numbers";
import { upcomingItems, type UpcomingItem } from "@/lib/upcoming";
import { bachecaSummary } from "@/lib/bacheca";
import type { IncomeInfo } from "@/lib/calculations";
import { loadHeroBase, loadStartingBalance, type HeroProfile, type HeroTx } from "@/app/dashboard/hero-data";

// Riassunto per la Bacheca di Marco (lib/bacheca.ts): sola lettura, un utente solo.
// - BACHECA_KEY: chiave lunga e casuale, serve solo a questo. La Bacheca la manda come
//   "Authorization: Bearer …". La copia sta nei documenti riservati di Marco, mai nel codice (il repo è pubblico).
// - BACHECA_USER_ID: id dell'utente di cui leggere i numeri (non l'email: il repo è pubblico).
// Senza le due variabili l'indirizzo non esiste (404). Legge con la service role (senza RLS), quindi
// ogni query filtra per user_id: stesse query e stessi calcoli dell'email del lunedì
// (lib/weekly-email-server.ts) e della dashboard.

export const dynamic = "force-dynamic";

type ProfileRow = HeroProfile & Partial<IncomeInfo> & { pay_day?: number | null; piggy_balance?: number | string | null };

function keyOk(header: string | null): boolean {
  const key = process.env.BACHECA_KEY;
  const given = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!key || !given) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(key).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const userId = process.env.BACHECA_USER_ID;
  if (!process.env.BACHECA_KEY || !userId) return new NextResponse(null, { status: 404 });
  if (!keyOk(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Chiave sbagliata" }, { status: 401 });
  }

  try {
    const service = createServiceClient();
    const now = new Date();
    const today = todayISO(now);

    const [profileRes, base] = await Promise.all([
      service.from("profiles").select("*").eq("id", userId).single(),
      loadHeroBase(service, userId),
    ]);
    if (profileRes.error || !profileRes.data) throw profileRes.error ?? new Error("profilo non trovato");
    const profile = profileRes.data as ProfileRow;
    const payDay = profile.pay_day ?? 0;
    // Stesso periodo della dashboard (lib/period.ts è l'unica fonte).
    const { from, to } = currentPeriod(payDay, now);

    const [txRes, start] = await Promise.all([
      service.from("transactions")
        .select("*, categories(name, color, icon)")
        .eq("user_id", userId).gte("date", from).lte("date", to).order("date", { ascending: true }),
      loadStartingBalance(service, userId, profile, base.accounts, from),
    ]);
    if (txRes.error) throw txRes.error;
    const periodTxs = (txRes.data ?? []) as unknown as HeroTx[];

    const hero = heroNumbers({
      startingBalance: start.startingBalance,
      items: base.items,
      periodTxs,
      budgetTotal: base.budgetTotal,
      ownerIncome: profile,
      membersIncome: base.membersIncome,
      piggyBalance: Number(profile.piggy_balance ?? 0),
      periodFrom: from,
      periodTo: to,
      today,
    });

    const summary = bachecaSummary({
      payDay, from, to, today, hero, periodTxs,
      upcoming: upcomingItems(base.items as unknown as UpcomingItem[], periodTxs, from, to, today),
    });
    return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[bacheca]", e);
    return NextResponse.json({ error: "Riassunto non riuscito" }, { status: 500 });
  }
}
