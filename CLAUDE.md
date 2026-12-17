# CLAUDE.md — Flusso App

Documentazione tecnica completa per Claude Code. Aggiornata al: 2026-09-10. Ultima modifica: 2026-09-15 (Accantonamenti collegabili a un salvadanaio specifico; categoria "Accantonamenti" torna a contare come spesa reale — la parentesi di trasferimento interno introdotta più presto in giornata è stata annullata su richiesta esplicita).

**Come lavorare con Marco** (richiesta sua, 2026-10-16): quando chiede una modifica o una funzione nuova, oltre a farla dire sempre con franchezza se è sensata e funzionale: dubbi, casi in cui non torna, alternative più semplici. Il parere accompagna il lavoro, non lo sostituisce: se la richiesta è chiara si fa, e si segnala cosa non convince.
**Pubblicazione**: le modifiche che riguardano solo l'admin (visibili e usabili solo da lui, controllate anche dal server) si pubblicano subito, senza aspettare il suo "pubblica"; tutto il resto va in anteprima e aspetta. Se una PR mescola le due cose, la parte admin va separata.

---

## Riassunto per la Bacheca di Marco (2026-12-12)

La Bacheca di Marco (suo progetto su Cloudflare Workers: schermo verticale in salotto, app e assistente) mostra un riquadro Flusso. Lo legge da **`GET /api/bacheca`** (`app/api/bacheca/route.ts`) ogni 30 minuti.
- **Solo lettura, un utente solo.** Header `Authorization: Bearer <BACHECA_KEY>` (confronto a tempo costante). I numeri sono quelli di `BACHECA_USER_ID`. Senza una delle due variabili l'indirizzo risponde 404; con la chiave sbagliata 401. La chiave sta nei documenti riservati di Marco e, nella Bacheca, nel segreto `CHIAVE_FLUSSO`. Repo pubblico: mai chiave né id nel codice.
- **Stessi numeri della dashboard**: stesse query dell'email del lunedì (`loadHeroBase`, movimenti del periodo, `loadStartingBalance`, con la service role e il filtro su `user_id`) e stessi calcoli (`heroNumbers`, `upcomingItems`). `lib/bacheca.ts` (`bachecaSummary`, test in `tests/bacheca.test.ts`) sceglie i campi: periodo, entrate, uscite, `budget` = speso / spese previste, `spesa` = "Puoi spendere ancora" (`ok` con importo e al giorno, `superato`, `mancano`, `senza-budget`), spese fisse da pagare, saldo, `prossime` (al massimo 5, non pagate e con una data).
- Sullo schermo in salotto la Bacheca mostra solo speso / previsto e "puoi spendere ancora"; saldo, entrate e scadenze solo nella sua app.
- Se cambia la forma della risposta va cambiata anche la Bacheca (`src/flusso.js`, `pulisci`), che scarta i campi che non conosce.

---

## Regole troppo generiche (2026-11-30)

Un bonifico in uscita compariva tra le entrate della dashboard. Causa: una regola personale vecchia (13/04/2026, prima che `ruleKeyword` scartasse le parole della banca) "bonifico" → Bonifici. Le regole personali vincono su tutto e "Bonifici" è una categoria di entrata, quindi ogni bonifico, anche in uscita o da Vinted (Mangopay), finiva lì (51 movimenti). Ce l'aveva un solo utente.
- `matchUserRule` ignora le regole fatte solo di parole di `NOT_A_MERCHANT` (`isGenericKeyword`); il dizionario condiviso non cambia (`matchKeyword`). `createCategoryRule` le rifiuta con un messaggio. Test in `tests/ux-calcoli.test.ts`.
- La regola resta nel database (ignorata). I movimenti già categorizzati non cambiano: l'import li categorizza solo all'arrivo.

---

## App Android: accesso con Google (2026-11-21)

L'app Android è Capacitor che apre www.flussoapp.it (`capacitor.config.ts`), solo APK (niente Play Store), firmata con `Documenti\Riservato\Flusso.jks`. Fino alla 1.0 l'accesso con Google non funzionava: partiva nella finestra dell'app, Google si apriva in Chrome e il ritorno arrivava in Chrome, senza il codice di verifica (PKCE) → errore «both auth code and code verifier should be non-empty».
- **Dalla 1.1** (`versionCode 2`): «Continua con Google» (`components/oauth-buttons.tsx`), se c'è il plugin `@capacitor/browser`, apre Google in una scheda di Chrome sopra l'app con `redirectTo` = `it.flussoapp://auth/callback` (`APP_AUTH_REDIRECT` in `lib/auth-return.ts`). Android riapre l'app (intent-filter in `AndroidManifest.xml`) e `MainActivity.openAuthReturn` carica `https://www.flussoapp.it/auth/callback?code=…` nella sua finestra, dove il codice di verifica c'è. Un codice mandato da un'altra app non serve: senza il codice di verifica Supabase lo rifiuta. Il sito e l'APK 1.0 restano come prima.
- **Supabase**: `it.flussoapp://auth/callback` va negli indirizzi di ritorno consentiti (Authentication → URL Configuration), altrimenti Supabase torna al sito e l'errore resta. Indirizzo uguale in sito, manifest e `MainActivity` (test `tests/accesso-app.test.ts`).
- `/auth/callback` ora va solo su pagine di Flusso (`safeNext`: prima `next` poteva portare a un altro sito) e mostra il motivo se l'accesso è annullato (`error_description`).
- **Build**: il Java di Android Studio è il 25, quindi Gradle 9.5.0 (come Mineral Quest; non oltre la 9.5.x con AGP 8). `android/local.properties` con `sdk.dir` (non versionato), poi `npx cap sync android` e `JAVA_HOME="/c/Program Files/Android/Android Studio/jbr" ./gradlew assembleRelease` → `app-release-unsigned.apk`, che firma Marco con `apksigner` (la password la scrive lui). Stessa firma della 1.0, quindi si installa sopra.
- Nell'app le notifiche push non ci sono ancora (servirebbe Firebase): `push-section.tsx` lo dice.
- Rollback: revert della PR (il sito torna come prima; l'APK 1.1 torna a fallire con Google come la 1.0).

---

## Notifiche push (2026-11-20)

Fase 2 della ricerca UX («ti richiama»). Solo sito e app installata dal browser (PWA): l'app Android è una WebView e non le ha. Migration 053, test `tests/notifiche-push.test.ts`, libreria `web-push` 3.6.x.
- **Si accendono a mano**, telefono per telefono: Account → Avvisi → «Notifiche su questo dispositivo» (`push-section.tsx`, dentro `EmailAlertsSection` come `children`). «Accendi le notifiche» chiede il permesso al browser, iscrive il dispositivo (`pushManager.subscribe` con la chiave VAPID pubblica) e lo salva (`savePushDevice` in `app/actions/push.ts`); poi «Mandami una prova» e «Spegni». A ogni visita di Account il dispositivo si risalva (il browser può aver cambiato indirizzo). Spiegazioni per iPhone senza schermata Home (`ios-browser`), iOS sotto il 16.4, app Android (`; wv)` o `window.Capacitor`), browser senza notifiche e permesso negato (`pushSupport` in `lib/push.ts`). La demo non le accende. **Uscendo dall'account** (`logout-button.tsx`) si spengono su quel dispositivo, al massimo 1,5 s di attesa.
- **Tabella** `push_subscriptions` (053): indirizzo (solo i servizi di Google, Apple, Mozilla e Microsoft, controllato anche dal database), chiavi `p256dh`/`auth`, `device` (solo il tipo: `deviceLabel`), `last_ok_at`. Nessuna policy: scrive solo il server con la service role, dopo aver controllato chi è collegato, filtrando per `user_id` (`lib/push-server.ts`). Un indirizzo è di un solo utente (se sullo stesso browser le accende un altro account passa a lui), al massimo 10 dispositivi a testa (`MAX_DEVICES`). Un invio con risposta 404 o 410 toglie il dispositivo.
- **Service worker** (`public/sw.js`): `push` mostra la notifica (solo link interni, `/dashboard` se manca), `notificationclick` porta davanti Flusso sulla pagina giusta o lo apre, `pushsubscriptionchange` iscrive di nuovo e manda l'indirizzo nuovo a `POST /api/push/subscription` (con la sessione, stessa origine).
- **La notifica del lunedì** (`weeklyPush`): «Nuova settimana · Guarda quanto puoi spendere fino al prossimo stipendio (26 nov).» → `/dashboard?da=push-lunedi`; se l'ultimo movimento ha più di 7 giorni (`isStale`, come l'email) «Carica i movimenti» → import. **Mai importi**, e niente budget superato o soldi che mancano: si vede a telefono bloccato. Chi non ha mai caricato movimenti non la riceve. Parte dallo stesso cron dell'email (`/api/cron/email-lunedi`: il piano Hobby di Vercel ha 2 cron, già usati), con `Promise.allSettled` così un giro fermo non ferma l'altro; risposta `{email, push}`. **Parte subito**, senza aspettare il 7 dicembre (si accende solo a mano), admin compreso. Una per persona e settimana: riga in `email_sends` con `kind` = `push_weekly` (053 allarga il controllo su `kind`), tolta se nessun dispositivo la riceve. Tiene la notifica 12 ore se il telefono è spento (`WEEKLY_PUSH_TTL`).
- **Chiavi VAPID**: `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` su Vercel (Production e Preview); senza, o senza la tabella, Account dice «Arrivano presto» e il giro non tocca il database (`notConfigured`). Firma con l'indirizzo del sito (`https://www.flussoapp.it`, mai localhost: Apple lo rifiuta). La copia delle chiavi sta in `Documenti\Riservato`. Cambiarle vuol dire che ognuno deve riaccenderle: Account riconosce l'iscrizione con le chiavi vecchie e mostra di nuovo «Accendi».
- **Admin → 📲 Notifiche** (`admin-push.tsx`): persone e dispositivi per tipo (`pushStats`), «Mandami quella del lunedì» (`adminWeeklyPush`, non scrive in `email_sends`).
- **Clic**: `ActivityPing` registra `push_clicked` per `?da=push-…`. Eventi e query in `docs/09-metriche.md`.
- **Privacy** (`app/privacy/page.tsx`, aggiornata il 20/11 senza i 15 giorni di avviso: le notifiche si accendono solo con il consenso): cosa si salva, base giuridica consenso, servizi di notifiche dei browser.
- **Applicata in produzione il 21/11** (`db push --remote`, solo la 053), dopo la prova in una transazione annullata sul database vero: entrano gli indirizzi dei quattro servizi, quelli a caso e le chiavi strane no; un utente collegato non legge e non scrive; `push_weekly` una volta sola a settimana; il rollback rimette tutto com'era. **Chiavi VAPID su Vercel dal 21/11** (Production e Preview del branch `anteprima`): sul sito valgono dal primo deploy di produzione dopo quella data.
- Rollback: prima il codice (revert della PR; il cron torna a mandare solo l'email), poi `supabase/rollback/053_notifiche_push_down.sql`.

---

## Perché falliscono le letture di foto e PDF (2026-11-16)

Fase 2 della ricerca UX ("ti richiama"), primo pezzo. Solo codice, nessuna migration.
- **Motivo vero nell'evento**: `screenshot_failed` aveva `reason = "server"` per ogni errore del server ed `"exception"` per ogni errore nel browser, quindi i 7 fallimenti su 9 della ricerca non si potevano spiegare. Ora le server action (`screenshot-action.ts`) restituiscono anche `code` (`ServerFailure`) e il modale (`screenshot-modal.tsx`) traccia `reason`, `kind`, `size` (fasce: `sizeBucket`), `secs` (`elapsedSeconds`) e, per i PDF, `encrypted`. Codici e funzioni in `lib/read-failure.ts`, test in `tests/read-failure.test.ts`, elenco e query in `docs/09-metriche.md`. Si tracciano anche i rifiuti fatti dal browser prima dell'invio (tipo sbagliato, PDF oltre 2,9 MB), che prima non lasciavano traccia.
- **Messaggi**: PDF protetto da password (`isEncryptedPdf`, cerca `/Encrypt`) rifiutato dall'API → «Aprilo, scegli Stampa → Salva come PDF». Non si blocca prima dell'invio, perché molti estratti conto hanno solo i permessi bloccati e potrebbero leggersi. Foto HEIC che il browser non apre (`isHeic`) → «Fai uno screenshot, oppure apri Flusso da Safari».
- **Log**: quando non trova movimenti il server non scrive più nei log di Vercel i primi 300 caratteri della risposta dell'AI (erano movimenti con importi e nomi), ma solo codice, lunghezza e `stop_reason`.
- **Tempo massimo**: nessun `maxDuration` nelle pagine. Se i fallimenti si fermano tutti allo stesso numero di `secs` è la funzione di Vercel che scade: allora va controllato Vercel → Settings → Functions (Fluid compute) prima di mettere un `maxDuration`, che potrebbe anche abbassare il limite.
- Rollback: revert della PR (solo codice).

---

## Dashboard: quanto puoi spendere, In arrivo e guide (2026-11-10)

Fase 1 della ricerca UX ("si capisce subito"), parte dashboard e guide. Solo codice, nessuna migration e nessun dato cambiato.
- **Dati dal server** (`app/dashboard/hero-data.ts`): la card del saldo chiedeva i dati dal browser dopo l'idratazione (6 richieste, poi il "buco" del saldo una dopo l'altra); il saldo compariva dopo 0,8-2,5 s, fino a 6 s. Ora `page.tsx` fa due giri in parallelo: profilo + `loadHeroBase` (spese ricorrenti, componenti, budget, conti) + le altre query; poi i movimenti del periodo (una sola query, per la card e per "Dove vanno i soldi") + `loadStartingBalance` (stesse regole di prima: `rollBalance`, `totalAtStartOf`; senza la migration 048 si resta col saldo unico). La card riceve `data` e `periodTxs`, non ha più useEffect e dopo un salvataggio fa `router.refresh()`. Misura in locale (demo, 390 px): il saldo arriva già nella pagina, 0,3-0,5 s.
- **Numero grande** in cima alla card (`SpendableHeadline`, calcolo in `lib/spendable.ts`, test `tests/spendable.test.ts`): «Fino al prossimo stipendio (26 nov)» (`periodEndLabel`; "26 nov" è l'ultimo giorno del periodo, non il giorno dello stipendio), «Puoi spendere ancora X», «circa Y al giorno per N giorni» (arrotondato per difetto). X = il più piccolo tra budget rimasto (`leftToSpend`) e soldi davvero disponibili (`endBalance + leftToSpend` = saldo di oggi + entrate attese − spese fisse e rate da pagare): se è il secondo (`capped`) una nota dice che è quello che resta sul conto. Budget superato, soldi che mancano per le spese fisse (`short`) e nessun budget hanno frasi calme e un passo da fare. Sotto, più piccoli: «Saldo di oggi · A fine periodo circa» (si aprono come prima) e le barre Spese ed Entrate. Intestazione della dashboard "27 ott – 26 nov" con `shortDay` (niente `toLocaleDateString`: ora la card arriva dal server).
- **In arrivo** (`app/dashboard/upcoming-card.tsx`, calcoli in `lib/upcoming.ts`, test `tests/upcoming.test.ts`): spese fisse, rate in corso e spese dell'anno con la scadenza nel periodo, stato da `planStatus`; ordine non trovate → in arrivo → da verificare → pagate, al massimo 4 (`UPCOMING_MAX`), «Vedi tutte» → Spese fisse. «L'ho pagata» (non trovate e da verificare) chiama `markRecurringAsPaid` e poi `router.refresh()`; le spese dell'anno scadute rimandano a Pianifica (lì si sceglie se prendere i soldi dal salvadanaio). Senza voci la card non compare. Usa i dati della card del saldo, nessuna query in più. Evento `upcoming_marked_paid` (`kind`, `state`).
- **Emergenza**: il tasto sta dentro il riquadro «Messi da parte nei salvadanai» (`data-tour="salvadanai-emergenza"`); nella finestra «accantonamenti» → «spese dell'anno». La logica non cambia.
- **Guide** (`lib/tour-steps.ts`, `components/tour/page-tour.tsx`): solo la dashboard parte da sola (5 passi: quanto puoi spendere, In arrivo, salvadanai ed Emergenza, Mesi passati, Transazioni), e non se la campanella è aperta. Nelle altre pagine un tasto «?» in basso a destra (`aria-label="Guida di questa pagina"`) e, la prima volta o dopo un aggiornamento, una riga di suggerimento chiudibile; `?tour=1` la fa partire ovunque. Transazioni dice «Ti restano X (entrate − uscite)» e «Tocca un movimento per modificarlo»; parole nuove «Spese dell'anno», «Questa persona sono io», «Funzioni avanzate». Il fumetto (`tour-overlay.tsx`) non va mai sopra la campanella e, per gli elementi più alti dello schermo, sta in basso dentro lo schermo (prima finiva fuori).
- Tocchi da 44 px (`min-h-11`) su tutto ciò che è stato toccato, campo del saldo `text-base` sul telefono; tolto `&edit=1` dal link «Categorizza».
- Rollback: revert della PR (solo codice, nessun dato toccato).

---

## Email del mese (2026-11-19)

Fase 2 della ricerca UX («ti richiama»). Nessuna migration (`profiles.email_monthly` ed `email_sends` ci sono già dalla 052). Test `tests/email-mese.test.ts`.
- **Cosa dice**: «Com'è andato ottobre»: quanto hai risparmiato (o speso più di quanto è entrato), che parte delle entrate, confronto col mese prima, entrate e uscite; «Da ricordare» con al massimo 3 spese cambiate di più rispetto al solito, spese fisse trovate nei movimenti («2 su 3», non «pagate»: quelle senza parola chiave non si possono verificare) e budget rispettati; tasto per il riepilogo completo e link a Pianifica. Oggetto e anteprima senza importi. Contenuto in `lib/monthly-email.ts` (puro), testo dell'utente sempre in `escapeHtml`.
- **Stessi numeri di Mesi passati**: le query della pagina `/dashboard/riepilogo` sono passate in `lib/recap-data.ts` (`loadRecap`), usato dalla pagina e dall'email; i calcoli restano `buildRecap`. Con la service role ogni query filtra per `user_id`.
- **Quando parte**: `vercel.json` → `/api/cron/email-mese` ogni giorno alle 17 UTC (18 d'inverno, 19 d'estate), solo in produzione, con `CRON_SECRET`. Per ognuno (`email_monthly` acceso, email confermata, niente admin e demo) parte nei primi `RECAP_BANNER_DAYS` = 10 giorni del periodo nuovo (`periodToRecap`, la stessa finestra del banner in dashboard; costanti ora in `lib/recap.ts`), una volta sola (`email_sends`, `kind` = `monthly`, `period_key` = inizio del periodo chiuso). **Solo se il periodo è completo** (`recapReadiness`): almeno 3 movimenti, l'ultimo entro 5 giorni dalla fine, non cominciati a metà; altrimenti la riga si toglie e si riprova il giorno dopo (con l'estratto a metà il risparmio sarebbe falso; a far caricare il file ci pensa l'email del lunedì). Nei log solo conteggi, compreso `notReady` per motivo.
- **Partenza il 7 dicembre** (`MONTHLY_FIRST_DAY`): Marco ha scelto (19/11) di aggiungere il riepilogo del mese alla privacy (dati raccolti, basi giuridiche, Resend) e farlo partire almeno 15 giorni dopo la pubblicazione, senza un'altra email di avviso (la privacy promette il preavviso per le modifiche «sostanziali»). **Se la PR si pubblica dopo il 22/11, spostare la data** (e la data in cima alla privacy). Prima di quel giorno il giro si ferma subito senza toccare il database.
- **Account → Avvisi**: secondo interruttore «Riepilogo del mese» (`email-alerts-section.tsx`, ora un `EmailSwitch` per tipo), «Parte dal 7 dicembre» finché non è partito. Evento `email_pref_changed` (`kind` = `monthly`).
- **Disiscrizione**: link firmato con `kind` = `monthly` (pagina `/disiscriviti` e `List-Unsubscribe`: `sendEmail` ora prende il tipo). `recipientEmails` in `lib/weekly-email-server.ts` dà gli indirizzi a entrambi i giri.
- **Admin → 📅 Email del mese**: «Vedila» e «Mandamela ora» (`emailTest(kind, mode)` in `email-test-actions.ts`, card `AdminEmailTest`) usano l'ultimo periodo chiuso anche fuori dalla finestra e dicono se oggi partirebbe e perché no.
- Rollback: revert della PR (toglie anche il cron). Nessun dato toccato.

---

## Email del lunedì e Avvisi in Account (2026-11-16)

Fase 2 della ricerca UX («ti richiama»). Migration 052, test `tests/email-lunedi.test.ts`.
- **Cosa dice**: «Fino al prossimo stipendio (26 nov) puoi spendere ancora X, circa Y al giorno» e le spese da pagare nei prossimi 7 giorni (`upcomingThisWeek`: in arrivo o da verificare, al massimo 5). Se l'ultimo movimento caricato ha più di `STALE_DAYS` = 7 giorni non dice quanto spendere (sarebbe troppo alto) e invita a caricare l'estratto conto. Altre versioni: saldo mai inserito, budget superato, soldi che mancano, nessun budget. Oggetto e riga di anteprima **senza importi** (si vedono sulla schermata di blocco). Contenuto in `lib/weekly-email.ts` (puro), cornice in `lib/email-layout.ts` (anche benvenuto e password), testo dell'utente sempre in `escapeHtml`.
- **Stessi numeri della dashboard**: i calcoli della card del saldo sono passati da `balance-hero-card.tsx` a `lib/hero-numbers.ts` (`heroNumbers`, `txSumToToday`), che usano sia la card sia l'email. `buildWeeklyEmail` (`lib/weekly-email-server.ts`) fa le stesse query di `app/dashboard/page.tsx`. Legge con la service role: **ogni query filtra per `user_id`** (aggiunto il filtro su `accounts` in `loadHeroBase`, prima si affidava a RLS).
- **Giro del lunedì**: `vercel.json` → `/api/cron/email-lunedi` alle 6 UTC del lunedì (7 d'inverno, 8 d'estate), solo in produzione; serve `CRON_SECRET` su Vercel (Vercel manda `Authorization: Bearer …`). `runWeeklyEmails`: utenti con email confermata e `email_weekly`, senza admin e demo; chi non ha mai caricato movimenti si salta. Prima scrive la riga in `email_sends` (unica per utente, tipo e lunedì), poi manda: se il cron parte due volte nessuno riceve due email; se Resend fallisce la riga si toglie. 600 ms tra un'email e l'altra (Resend: 2 al secondo). Nei log solo conteggi.
- **Disiscrizione**: in fondo all'email «Non voglio più questa email» → `/disiscriviti?u&k&t` (firma HMAC in `lib/email-token.ts`, chiave `EMAIL_LINK_SECRET` o la service role). La pagina chiede conferma col tasto, perché alcuni programmi di posta aprono i link da soli. Intestazioni `List-Unsubscribe` e `List-Unsubscribe-Post` (RFC 8058) → POST `/api/email/disiscriviti`: Gmail e Apple Mail disiscrivono col loro tasto.
- **Account → Avvisi** (`email-alerts-section.tsx`, `#avvisi`): interruttore dell'email del lunedì (accesa per tutti, scelta di Marco); senza la colonna dice «arriva presto». Evento `email_pref_changed`.
- **Clic**: i link hanno `?da=email-lunedi`; `ActivityPing` registra `email_clicked`. Query in `docs/09-metriche.md`.
- **Admin → ✉️ Email del lunedì**: «Vedila» (l'HTML con i propri numeri in una scheda) e «Mandamela ora» (`email-test-actions.ts`, solo admin): i cron non girano in anteprima.
- **Privacy** (`app/privacy/page.tsx`): email del lunedì con importi, Resend, Anthropic anche per PDF e bollette (prima diceva solo screenshot).
- `profiles.email_monthly` è per l'email del mese (sezione sopra). Sono preferenze dell'utente: non vanno nel trigger `prevent_plan_self_change`.
- **Provata in una transazione annullata** il 17/11, sul database di produzione, senza lasciare niente (controllato dopo):
  - le due colonne ci sono, accese per tutti;
  - `email_sends` ha RLS attiva, e un utente collegato non vi legge niente;
  - lo stesso invio fatto due volte entra una volta sola;
  - un utente collegato spegne la sua email da solo, e il trigger lascia il piano com'era.
  **Applicata in produzione il 19/11** (`db push --remote`, solo la 052), prima del merge.
- **Prima email il 7 dicembre** (`WEEKLY_FIRST_MONDAY` in `lib/weekly-email.ts`): la privacy (punto 10) promette 15 giorni di avviso via email per le modifiche importanti, e Marco ha scelto di rispettarli. Prima di quel lunedì `runWeeklyEmails` si ferma subito (`notStarted`, senza toccare il database), e Account → Avvisi dice «La prima arriva lunedì 7 dicembre». «Mandamela ora» in Admin funziona lo stesso. **Avviso mandato il 19/11** (testo letto e approvato da Marco, invio una volta sola dal PC) a tutti i 17 iscritti con email confermata: 17 consegnate.
- **Resend, dominio e chiave (19/11)**: fino al 19/11 su Resend non c'era nessun dominio e su Vercel mancavano `RESEND_API_KEY` e `RESEND_FROM_EMAIL`, quindi nessuna email di Flusso partiva (benvenuto compreso). Ora `flussoapp.it` è verificato su Resend (regione Irlanda, niente tracciamento), con i record DNS su Aruba (`resend._domainkey`, CNAME `send` e `rsend`, `_dmarc`); la posta del dominio resta di Aruba (niente MX di Resend). Su Vercel Production ci sono `RESEND_API_KEY` (chiave «Flusso», solo invio) e `RESEND_FROM_EMAIL = Flusso <noreply@flussoapp.it>`: valgono dal primo deploy di produzione successivo al 19/11.
- Rollback: prima il codice (revert della PR, toglie anche il cron), poi `supabase/rollback/052_email_del_lunedi_down.sql`.

---

## Si capisce subito: benvenuto, landing, prezzi, barra e campanella (2026-11-10)

Fase 1 della ricerca sull'usabilità: chi arriva deve capire in un minuto cosa fa Flusso e vedere subito un numero suo.
- **Benvenuto** (`app/onboarding/page.tsx`): nome, poi tre domande che si possono saltare: banca (riusa `bank-export-guide.tsx` senza modificarlo, il clic sulla banca la segna), giorno dello stipendio (0 = mese solare) e saldo di oggi. Alla fine "Puoi spendere circa X fino al …" e il tasto per caricare il file. La domanda "Come userai Flusso?" non c'è più: `profiles.usage_type` resta ma non si scrive.
  - Stima in `lib/first-estimate.ts` (`firstSpendEstimate`, test in `tests/first-estimate.test.ts`): periodo di paga da `currentPeriod`, tiene da parte il 10% (`ESTIMATE_RESERVE_SHARE`), arrotonda per difetto alle decine, euro al giorno per i giorni che restano. Non conosce spese fisse né entrate in arrivo, e la pagina lo dice.
  - Salva `full_name`, `pay_day` e il saldo come la card della dashboard (`balanceAtPeriodStart`: quello di oggi riportato a inizio periodo togliendo i movimenti già registrati, in `period_starting_balance`/`_date`), poi `onboarded_at`. Restano `?preview=1` (nessuna scrittura), la demo che non scrive e l'evento `onboarding_completed` (`bank`, `has_payday`, `has_balance`, `dest`: mai importi). "Scrivi a Marco" della guida chiude il benvenuto prima di andare in Account, altrimenti il layout lo rimanderebbe qui.
- **Landing e prezzi** (`app/page.tsx`, `app/pricing/page.tsx`, `components/pricing-card.tsx`, liste in `lib/config.ts`): le funzioni elencate sono quelle vere di ogni piano (Conti, Salvadanai, Riepilogo e chat sono gratis; PDF e foto letti dall'AI, bollette, carburante e Pianifica sono Premium). L'eroe non promette più gli accantonamenti a chi è sul piano gratuito.
- **Posti Founder** (`lib/founder-seats.ts`, `lib/founder-seats-server.ts`, test in `tests/founder-seats.test.ts`): l'offerta da 49 € vale per i primi `FOUNDER_SEATS` = 50. I posti presi si contano dal server (profili con `plan = 'founder'`, service role, `unstable_cache` di un'ora). Il numero si mostra solo quando ne restano meno di 10 (`FOUNDER_SEATS_SHOW_BELOW`), altrimenti "Solo per i primi 50"; esauriti, il tasto sparisce. **Da confermare con Marco**: soglia e conteggio (i founder comprendono anche i Premium regalati). Senza chiave o database il testo resta quello generico.
- **Barra e campanella**: tasti di almeno 44 px (`h-11`/`min-h-11`) e nomi per i lettori di schermo in `navbar.tsx`, `auth-button.tsx`, `logout-button.tsx` (niente più pulsante dentro un link), `theme-switcher.tsx`, `notifications-bell.tsx` ("Notifiche: N da leggere", ✕ "Ignora: …") e `dashboard-nav-links.tsx` (solo misure, `aria-current` e nomi; i pallini delle guide hanno un'area di tocco più grande ma non 44 px). Il logo dentro `app/dashboard/layout.tsx` è rimasto com'era.
- **Migration 050** (`050_campanella_pulita.sql`, **applicata in produzione il 13/11**): spegne (`is_active = false`, niente cancellato) le due notifiche del 2026-09-11 che non dicono più il vero, il benvenuto con "tutti i formati Excel" e il consiglio sulla "sezione Smart". Quella che chiede un parere resta accesa. Prima una SELECT in sola lettura (trova esattamente quelle due); applicata al "pubblica" del 13/11 con `db push --remote --include-all` (era più vecchia della 051, già passata): spente le due, quella del parere resta accesa.
- Rollback: prima il codice (Vercel → Instant Rollback, o `git revert` del merge), poi `supabase/rollback/050_campanella_pulita_down.sql` (riaccende le due notifiche).

---

## Demo coerente (2026-11-13)

Migration 051 (solo demo), test `tests/demo-coerente.test.ts`. Prima (prove del 10/11) la demo aveva movimenti con date future, "aggiornato dal 1 nov" con il periodo dal 27/10, ottobre con 1.400 € di entrate contro 2.100 di stipendio (il 27/9 era domenica e lo stipendio cadeva nel periodo prima), risparmio negativo, spesa più grande = giorno più caro, Conti e Carburante vuoti, "Ciao, Marco!" e due obiettivi per la stessa vacanza.
- `reseed_demo()` costruisce 7 periodi di paga (giorno 27, spostato come in `lib/period.ts`: sabato → venerdì, domenica → lunedì) e non scrive mai movimenti dopo oggi (`v.dt <= current_date`).
- **Nucleo**: Giulia (titolare, `is_owner`, stipendio il giorno di paga) e Luca (libero professionista, fattura il 10). Le entrate di ogni periodo sono quelle di Account e se ne risparmia circa un quarto.
- **Riepilogo**: la spesa più grande è un acquisto da solo nel suo giorno, il giorno più caro è un altro (spesa + cena).
- **Conto** "Conto in comune" con l'ancora a ieri, già quadrato: tutti i movimenti (salvadanai compresi) stanno sul conto, e il saldo a inizio periodo calcolato dal conto coincide con `period_starting_balance`.
- **Salvadanai**: Vacanza estiva e Nuovo laptop (ognuno col suo obiettivo, che vale il saldo), Emergenza (libero), Accantonamenti (in pari col previsto dei due accantonamenti, collegati lì). I versamenti sono anche movimenti del conto.
- **Auto** "Utilitaria" (benzina): rifornimenti presi dai movimenti Q8 ed Eni (prezzo con tre decimali, km dall'ultimo rifornimento), l'ultimo lasciato libero per provare "Usa"; tragitto casa-lavoro 18 km andata e ritorno nei giorni feriali.
- 7 spese fisse e 5 budget; Telepass resta fuori apposta come spesa fissa trovata nei movimenti. Gli importi sono fissi per periodo (piccole variazioni a giro) e Ristoranti a volte sfora il budget apposta.
- `reseed_demo_salvadanai()` (043) ora non fa niente: resta perché `/api/demo/reset` la chiama.
- **Provata in una transazione annullata** il 13/11 (nessuna scrittura rimasta, demo di produzione controllata dopo): 0 date future, 159 movimenti tutti con il conto, 6 periodi chiusi con risparmio tra 645 e 784 €, saldo dal conto = saldo a inizio periodo, obiettivi = salvadanai, consumo 17–17,5 km/l.
- **Applicata in produzione il 13/11** (`db push --remote`, solo la 051): la demo di produzione ha gli stessi numeri della prova, e il giro di `/api/demo/reset` (reseed_demo → reseed_demo_utenze → reseed_demo_salvadanai) provato in transazione annullata funziona. La 050 è passata dopo, con `--include-all`. Nessun codice dipende dalla 051. Rollback: `supabase/rollback/051_demo_coerente_down.sql` (rimette le funzioni della 038 e della 043, toglie auto e conto della demo e la ricarica).

---

## Modifica dei movimenti e pagina Transazioni (2026-11-10)

Fase 1 della ricerca UX ("si capisce subito"). Solo la pagina Transazioni, nessuna migration.
- **Pannello di modifica** (`transazioni/transaction-sheet.tsx`): si tocca una riga (telefono e computer) e si apre dal basso sul telefono, al centro sul computer (portale su `body`, `z-[60]`). Campi: Uscita/Entrata, importo (sempre positivo, il segno lo dà il tasto), categoria (le 6 più usate con lo stesso segno, `topCategories`, più "Altre categorie…"), data, descrizione, persona (solo se ci sono componenti), conto (solo se ci sono conti), nota. "Fatto" chiama `updateTransaction` (`transazioni/actions.ts`: controlla utente, categoria, persona e conto), poi, se è cambiata la categoria, compare il solito "Vuoi che Flusso se lo ricordi?". "Elimina movimento" in fondo chiede conferma (`askConfirm`). Errori con toast; nella demo `useDemoGuard` blocca il salvataggio.
- **Conti e ancora**: il pannello dice come cambia il saldo di oggi del conto (`accountBalanceImpact`) e avvisa quando il movimento è del giorno dell'ancora o prima, quindi il saldo controllato con la banca non cambia (`beforeAnchor`). Cambiando conto la persona segue il conto, se seguiva quello di prima (come nell'import).
- **Tolti** la ✕ su ogni riga (piccola, accanto all'importo, e ora che tutta la riga apre il pannello facile da toccare per sbaglio: si elimina dal pannello) e la "modalità modifica categorie" (`?edit=1` ora non fa niente): pannello, scelta della categoria sulla riga per i movimenti senza categoria, "Categorizza", "Ricorda" e Regole fanno già tutto.
- **Testi**: "Netto" → "Ti restano X (entrate − uscite)"; "Neutra" → "Spostamento tra conti" (senza categoria va in Spostamenti, così non conta tra entrate e uscite). La categoria Spostamenti si mostra come "Giroconti e spostamenti" (`categoryLabel`), **solo in questa pagina e solo nel testo**: nel database il nome resta, la logica lo usa.
- **Tocco e accessibilità**: tutto ciò che si tocca è alto almeno 44 px (`min-h-11`), i campi di testo hanno `text-base` sul telefono (niente zoom su iPhone), `aria-label` sui tasti con sola icona, `aria-pressed` sui filtri.
- Calcoli in `lib/transaction-edit.ts`, test in `tests/modifica-movimento.test.ts`. Evento `transaction_edited` (`fields`: i nomi dei campi cambiati, mai i valori).
- Rollback: revert della PR (solo codice, nessun dato toccato).

---

## Pianifica più chiara (2026-11-10)

Dalla ricerca UX di novembre (fase 1, parte "Pianifica e parole"). Solo codice, nessuna migration e nessun dato cambiato.
- **Copertina con lo stato**: ogni voce di Pianifica dice a che punto sei invece di cosa serve ("Prossima: Luce e gas il 21 nov", "606 € rimasti", "Vacanza tra 5 mesi", "Nuovo laptop: 60%", "2.800 € messi da parte"; Rate: quante sono in corso e quando finisce l'ultima). Calcoli in `lib/plan-cover.ts` (test `tests/plan-cover.test.ts`). Senza dati resta la riga "a cosa serve". Auto e Luce e gas non hanno ancora una riga di stato.
- **Piano gratuito in copertina** (2026-11-13, dalla prova di Marco in anteprima: "si vede tutto"): prima le sezioni che si usano gratis, poi tutte insieme in fondo, sotto «Con Premium 🔒», Budget, Rate e mutui, Spese dell'anno e Auto e carburante (bordo tratteggiato, lucchetto al posto della freccia, nessuna riga di stato). Toccandole si apre il blocco come prima (`PREMIUM_VIEWS`). Nella guida del piano gratuito (`freePreview` in `lib/tour-steps.ts`) il passo Obiettivi viene prima di Budget, versione invariata. Premium e prova: copertina come prima.
- **Rate "quanto pago al mese e fino a quando"** (`lib/debt-plan.ts`, test `tests/debt-plan.test.ts`): il modulo chiede la rata e il mese dell'ultima (la prima è facoltativa); da lì ricava `debt_total_amount` (rata × numero di rate) e `debt_start_date` (giorno 1), così `computeDebtProgress` e il resto non cambiano. Senza la prima rata, pagato e totale contano da questo mese. Resta la scelta "So l'importo totale" (il vecchio modo). Una rata vecchia si apre in "fino a quando" se i numeri tornano; risalvandola il totale diventa rata × rate. `end_date` ora è il giorno di scadenza dell'ultimo mese. In `computeDebtProgress` una tolleranza di 1e-9 evita una rata in più per gli arrotondamenti (50,05 × 3).
- **Parole**: "Accantonamenti" si legge «Spese dell'anno (assicurazione, bollo…)» in Pianifica, card in dashboard, riepilogo, Budget e Conti; recupero = «Stai recuperando: questo mese metti un po' di più», quota a regime = «Dal mese prossimo / Da mag 2027: X € al mese» (`steadyFrom`: l'ultima scadenza in recupero), «Dovresti avere X · ne hai Y (+Z)» al posto di Previsto/Delta. **La categoria nel database e i nomi nel codice restano "Accantonamenti"**: in Transazioni e nell'elenco del Budget la categoria si chiama ancora così. "Sei tu" → «Questa persona sono io», "Modalità smanettone" → «Funzioni avanzate». Restano con le vecchie parole `emergency-button.tsx` e i passi del tour (`lib/tour-steps.ts`), di altre sessioni.
- **Altro**: luce ⚡ → 💡 (l'auto resta ⛽); refuso in Conti ("se la banca li tiene a parte"); i pulsanti toccati sono alti almeno 44 px (`min-h-11`), anche l'interruttore di Funzioni avanzate (area di tocco più grande, disegno uguale).
- Rollback: revert della PR (nessuna migration).

---

## Estratto conto PDF letto dall'AI (2026-10-28)

Intervento 1 della top 5 (`docs/analisi-concorrenti.md`): import italiano senza attrito. In Transazioni → Aggiungi la voce "Foto o PDF" (Premium, `screenshot-modal.tsx`) accetta anche l'estratto conto in PDF di qualsiasi banca.
- `extractTransactionsFromPdf` (`screenshot-action.ts`): stessi controlli dello screenshot (`guard`: login, Premium, chiave), stesso limite di 20 analisi al giorno (evento `screenshot_extract`), PDF fino a ~2,9 MB (limite delle server action 4 MB, base64). Modello `claude-haiku-4-5-20251001` con blocco `document`, `max_tokens` 8192.
- `buildStatementPrompt` e `parseStatementExtraction` (`lib/screenshot-extract.ts`, test in `tests/screenshot-extract.test.ts`): risposta `{opening_balance, closing_balance, closing_date, transactions}`; tagliata → si salvano i movimenti completi e i saldi; solo array → va bene lo stesso.
- **Controllo della lettura** (`checkStatement`): saldo iniziale + movimenti letti = saldo finale ⇒ "✅ non manca niente"; altrimenti dice quanto manca. Il saldo finale si mostra con il link a Conti → Quadra.
- Un PDF trascinato nell'import Excel spiega dove caricarlo; la guida "Altra banca" lo suggerisce. Eventi: `screenshot_extracted` e `screenshot_failed` con `kind` (`pdf` o `image`), `pdf_statement_read` (`has_balances`, `complete`).
- In locale e in anteprima la chiave `ANTHROPIC_API_KEY` non c'è (su Vercel vale solo per Production): la lettura vera di un PDF si prova online o aggiungendo la chiave al branch `anteprima`.

---

## Id abbonamento protetto (2026-10-28)

Trovato nell'analisi di sicurezza del 28/10: `profiles.lemon_squeezy_subscription_id` era modificabile dall'utente (policy "Users can update own profile"), e `/api/subscription/cancel` annulla su Lemon Squeezy l'abbonamento con l'id scritto nel profilo. Quindi un utente Premium poteva annullare l'abbonamento di un altro cliente (gli id sono numeri in sequenza). La migration 049 estende `prevent_plan_self_change` (016, 036) a quella colonna: la scrive solo il service role (webhook). Provato in transazione annullata: prima l'utente riusciva a scrivere "999999", dopo il valore resta com'era; il nome si cambia ancora e il service role scrive l'id. **Ogni colonna nuova di `profiles` che riguarda piano, pagamenti o permessi va aggiunta a quel trigger.**
- Rollback: `supabase/rollback/049_abbonamento_protetto_down.sql` (riapre la falla).

---

## Auto e carburante (2026-10-22)

Pianifica → "⛽ Auto e carburante" (sezione "La tua auto", Premium: `PREMIUM_VIEWS` contiene "carburante"). Pannello `app/dashboard/smart/carburante-panel.tsx` (legge e scrive col client Supabase come Luce e gas), calcoli in `lib/fuel.ts` (test `tests/carburante.test.ts`, col pieno di Marco del 22/10: 35,65 € a 2,26 €/l per 285 km = 18,1 km/l, 12,5 cent/km). Tabelle nella migration 047.
- **Veicoli** (`vehicles`): nome, alimentazione (benzina, diesel, GPL, metano in kg, elettrico in kWh: `FUEL`).
- **Rifornimenti** (`vehicle_refuels`): euro, quantità e prezzo, ne bastano due (`completeRefuel`, al distributore si leggono euro e prezzo); km come "km fatti dall'ultimo rifornimento" (`trip_km`) o contachilometri (`odometer_km`, la differenza col precedente); pieno sì/no.
- **Consumo da pieno a pieno** (`fullToFull`): dopo un pieno, il carburante messo fino al pieno successivo (compreso, anche i parziali) diviso i km in mezzo; un tratto vale solo se si conoscono i km di tutti i suoi rifornimenti. Un primo pieno con i km "dall'ultimo pieno" basta già. `fuelSummary` fa la media pesata; senza tratti dà solo il costo al km.
- **Dai movimenti della banca**: `isFuelPurchase` riconosce i distributori (ENI, Q8, IP, Esso, Tamoil…; parole corte solo intere, niente "api" che sono anche gli insetti) tra le uscite degli ultimi 120 giorni; "Usa" compila data ed euro e salva `transaction_id`, così il movimento non viene riproposto. La spesa resta una sola (il rifornimento non è un movimento).
- **Tragitti abituali** (`vehicle_routines`): km (con "andata e ritorno"), giorni fissi (`weekdays`, 1 = lunedì) o N volte a settimana (spalmate sui 7 giorni). **Pause** (`vehicle_pauses`): ferie, malattia, smart working, in quei giorni gli abituali non contano.
- **Km abituali ed extra** (`monthlyComparison`): i km di ogni rifornimento sono spalmati sui giorni dal rifornimento precedente (`dailyKm`), e per ogni mese si confrontano con gli abituali **negli stessi giorni** (dopo l'ultimo rifornimento i km non si conoscono ancora). Extra × costo al km = quanto costano i km in più.
- **Consumo pieno per pieno** (2026-12-17, `consumo-chart.tsx`, `consumptionTrend` e `trendAxis` in `lib/fuel.ts`): sotto la media, un grafico con un punto per ogni tratto da pieno a pieno (asse dei tempi per data), la media tratteggiata e una riga sopra con l'ultimo pieno (o quello toccato): km/l, % rispetto alla media, km e parziali compresi. Compare dal secondo pieno con i km. I rifornimenti parziali non hanno un consumo loro (non si sa quanto c'era nel serbatoio): nell'elenco dicono «conta nel pieno dopo».
- Eventi: `fuel_vehicle_added`, `fuel_refuel_added` (`from_bank`, `full`, `km`), `fuel_routine_added`.
- Rollback: prima il codice, poi `supabase/rollback/047_carburante_down.sql`.

---

## Conti e saldo che quadra (2026-10-22)

Richiesta di Marco: il saldo di Flusso deve tornare con la banca e si deve sapere quanto c'è su ogni conto. Prima c'era un saldo solo (`profiles.period_starting_balance`), e il 22/10 Flusso diceva 1.544,60 € contro i 766,42 € veri dei due conti. Migration 048, calcoli in `lib/accounts.ts` (test `tests/conti.test.ts` con i conti di Marco).
- **Conto** (`accounts`): nome, persona (`member_id`, null = in comune), **ancora** = saldo letto in banca a fine giornata di `anchor_date`, movimenti di quel giorno compresi. Saldo in un giorno = ancora ± movimenti del conto in mezzo (`balanceAt`). I movimenti con data fino all'ancora caricati dopo non cambiano il saldo (erano già nel saldo della banca).
- **Movimenti**: `transactions.account_id`. L'import Excel chiede "Da quale conto viene il file?" (la persona segue il conto); gli altri movimenti nuovi senza conto li mette il trigger `default_transaction_account` sul conto della persona, poi su quello del titolare, poi sul primo (e rifiuta i conti di altri utenti). Quelli vecchi si assegnano per persona da /dashboard/conti (`assignUnassigned`): non cambia nessun saldo.
- **Quadra** (`reconcile`): l'utente scrive il saldo dell'app della banca. Se coincide si segna `checked_at`, altrimenti si mostrano la differenza e gli indizi: ultimo movimento caricato del conto, possibili doppioni (stesso giorno, importo e descrizione, ultimi 120 giorni), pagamenti in attesa. "La banca ha ragione" mette una nuova ancora oggi, **senza movimenti finti** (entrate e uscite restano vere).
- **Salvadanai nel conto**: `savings_pots.account_id` dice dove stanno i soldi (es. il salvadanaio Intesa di Samira, gli accantonamenti di Marco). La pagina mostra "Conto + salvadanai" e i totali sui conti, nei salvadanai e in tutto.
- **Dashboard** (`balance-hero-card.tsx`): con almeno un conto il saldo a inizio periodo è la somma dei conti (`totalAtStartOf`). "Correggi" diventa "Quadra con la banca", e il dettaglio del saldo ha una riga per conto e l'avviso dei movimenti del periodo senza conto. Senza conti (o senza la migration) tutto come prima, con il link "Hai più di un conto?".
- Eventi: `account_created` (`first`, `owner`), `account_checked` (`ok`, `days_since_last`, `duplicates`).
- **Numero del conto nel file** (`accounts.bank_ref`, `detectAccountRef`): i file Intesa ("Lista Operazione", anche quelli di Marco e Samira) hanno "Conto 1000 / 00013046" in alto e nella colonna "Conto o carta". Al primo import il conto scelto impara il numero; dai successivi, se il file è di un altro conto, l'anteprima avvisa e propone "Mettilo su …". Nella pagina Conti si vedono solo le ultime 4 cifre (`maskRef`).
- **Saldo dal file: non si può** con Intesa. I file del 22/10 non hanno né il saldo in alto né una colonna saldo, e finiscono il giorno prima ("Data fine periodo"); le righe "non contabilizzate" l'import le salta. Per questo il controllo resta "Quadra" a mano.
- Da fare: mostrare il conto nella lista dei movimenti.
- Rollback: prima il codice, poi `supabase/rollback/048_conti_down.sql` (i movimenti restano, senza conto).

---

## Pronti per i tester (2026-10-17)

Per cercare persone che provino Flusso (piano e testi in `docs/10-cercare-tester.md`).
- **Coupon a tempo e per più persone** (migration 046): `coupon_codes.days` (null = piano per sempre, come prima; se valorizzato dà Premium per N giorni allungando `trial_ends_at`, il piano resta free e `resolvePlan` lo tratta da Premium), `max_uses` / `uses` (`used` = esaurito), `coupon_redemptions` (una volta a testa). Il riscatto è tutto in `redeem_coupon(p_code, p_user)` (security definer, eseguibile solo dal service role), chiamata da `/api/coupon/redeem`: ritorna `{plan, days, until}` o `{error}` (`not_found`, `used`, `sold_out`, `already_redeemed`, `already_founder`, `already_premium`). Giorni = da oggi, ma se la prova in corso dura di più resta quella. In Admin: campi "Giorni di Premium" (solo Premium) e "Quante persone possono usarlo". Per i tester: Premium, PROVA90, 90 giorni, 30 persone.
- **Guida per scaricare il file dalla banca** in cima alla finestra dell'import, sopra il riquadro del file (`transazioni/bank-export-guide.tsx`; in fondo Marco non la trovava): Intesa Sanpaolo, Poste, Revolut, N26 e "Altra banca", solo passi presi da guide ufficiali o affidabili; rimanda alla chat "Scrivi a Marco". Evento `bank_guide_opened` (`bank`): dice quali banche aggiungere.
- **Elimina coupon** in Admin (`admin/coupon-actions.ts` → `deleteCoupon`, conferma in due tocchi): anche quelli usati, chi li ha usati tiene piano o giorni.
- **Movimenti da scegliere a mano** (prove di Marco del 17/10: dopo "Categorizza" non vedeva quali restavano): il riquadro ha "Vedi quali" e dopo Categorizza, se ne restano, passa al filtro "Senza cat." e scorre alla lista (`showUncategorized`); le righe senza categoria sono evidenziate in ambra e hanno la scelta della categoria sulla riga (`pickCategory` in `transazioni-client.tsx`, passa da `handleCategoryChange` quindi propone "Ricorda").
- Rollback: prima il codice, poi `supabase/rollback/046_coupon_a_tempo_down.sql` (chi ha già riscattato tiene i giorni).

---

## Admin nel database, benvenuto e metriche degli import (2026-10-17)

Trovati guardando i numeri del 17/10 (migration 045).
- **Feedback**: la policy "Founder full access" (020) faceva leggere e scrivere i feedback di tutti a OGNI account founder, e i founder sono quasi tutti utenti con Premium regalato. Ora la policy è "Admin full access" con `is_app_admin()` (security definer) sulla tabella `app_admins` (nessuna policy: solo funzione e service role). `app_admins` si riempie a mano, perché il repo è pubblico: `insert into public.app_admins (user_id) select id from auth.users where email = '<email admin>';`. Da tenere allineata con `ADMIN_EMAILS` (che resta la regola per il codice). Il piano founder non dà più nessun accesso admin.
- **Benvenuto**: `/onboarding` non lo vedeva nessuno (la conferma della mail porta a /dashboard). Ora `app/dashboard/layout.tsx` ci manda chi ha `profiles.onboarded_at` null; la pagina lo compila alla fine. Chi era già iscritto è stato segnato come passato (`onboarded_at = created_at`). Senza la colonna il layout non fa niente.
- **Metriche degli import**: `import_completed` e `screenshot_import_completed` si perdevano perché subito dopo `handleImported` fa `window.location.reload()`. Ora i modali fanno `await trackBeforeLeaving(...)` (lib/track.ts, massimo 1,5 s). Da usare ogni volta che dopo un evento si ricarica o si cambia sito. I conteggi di import prima del 17/10 sono più bassi del vero.
- Rollback: prima il codice, poi `supabase/rollback/045_admin_e_benvenuto_down.sql` (rimette la vecchia policy, con la falla).

---

## Dizionario condiviso dei negozi (2026-10-17)

Categorizzazione automatica uguale per tutti, sopra la quale ognuno ha le sue regole. Ordine in `categorize()` (lib/categorize.ts): **1. regole personali** (`category_rules`: "Ricorda" dopo un cambio di categoria e pannello Regole, anche verso categorie personali) → **2. dizionario condiviso** (tabella `merchant_dictionary`, migration 044) → **3. categoria scritta dalla banca** (`BANK_CATEGORY_MAP`) → **4. parole del codice** (`KEYWORDS`). Un cambio a mano su un movimento resta sempre.

- **Tabella**: `keyword` normalizzata (`normalizeText`) → `category_name` di una categoria predefinita di spesa; `source` base/utenti/admin. Lettura per gli utenti collegati, scrittura solo dal server col service role (`app/dashboard/admin/dizionario-actions.ts`, controllo admin). Partenza: 364 voci (marchi italiani non presenti in `KEYWORDS` e nomi comuni di tipi di negozio).
- **Parole a rischio**: le parole da 6 lettere in su valgono anche dentro altre parole (stessa regola delle regole personali). Tolte dalla partenza "market", "discount", "action" (TRANSACTION), "normal", "notion" (PROMOTION), "diesel" (GASOLIO DIESEL), "motivi", "giunti" (AGGIUNTIVI); niente "sport", "distributore", "pensione". `tests/dizionario.test.ts` legge le voci dalla migration e controlla esempi giusti e falsi positivi.
- **Admin → "📚 Dizionario condiviso"** (`admin-dizionario.tsx`): cerca, aggiungi o correggi (upsert sulla parola), togli. **Proposte dagli utenti** (`lib/dictionary-proposals.ts`): parole delle regole personali verso una categoria predefinita di spesa insegnate da almeno 2 persone diverse (`MIN_USERS`), non già nel dizionario né già riconosciute con la stessa categoria dalle parole del codice; si mostrano parola, categoria e numero di persone, mai chi. Giroconti, entrate e categorie personali esclusi (lì finiscono nomi di persone).
- **Per gli utenti** (PR successiva): import Excel e screenshot usano `categorize()` col dizionario (letto in `transazioni/page.tsx`, passato ai modali); in Transazioni `auto-categorize-banner.tsx` "✨ Categorizza" → `autoCategorize` (`transazioni/actions.ts`) categorizza solo i movimenti ancora senza categoria (`.is("category_id", null)` anche nell'update), a parità di nome prima la categoria dell'utente. Evento `auto_categorize_used` (`assigned`, `remaining`).
- **Prova sui dati di Marco** (17/10): sui 844 movimenti che aveva categorizzato a mano la proposta automatica coincide nel 73%; quasi tutte le differenze sono scelte personali (Amazon → Intrattenimento/Tecnologia contro Shopping del dizionario, Netflix in Bollette): restano sue, e con "Ricorda" diventano regole.
- Rollback: prima il codice, poi `supabase/rollback/044_dizionario_negozi_down.sql`.

---

## Obiettivi e salvadanai, un numero solo (2026-10-16)

Prima un obiettivo collegato a un salvadanaio aveva un suo contatore (`goals.current_amount`, mosso da "Aggiungi contributo") e il salvadanaio il suo saldo: gli stessi euro contavano due volte e un prelievo non faceva scendere l'obiettivo. Ora **un obiettivo collegato vale il saldo del suo salvadanaio**. Regole in `lib/goals.ts`, test in `tests/obiettivi.test.ts`.

- **Lettura**: `withPotBalances(goals, pots)` mette in `current_amount` il saldo del salvadanaio (e in `recorded_amount` il contatore salvato, `in_pot` se il salvadanaio esiste). Usata in Pianifica (`goals` è un `useMemo` su `storedGoals`), in dashboard (`page.tsx` carica anche i saldi) e, per l'etichetta, nella pagina Salvadanai. Gli obiettivi senza salvadanaio funzionano come prima.
- **Scrittura**: "Aggiungi contributo" su un obiettivo collegato è un versamento nel salvadanaio (`addGoalContribution` → `savings_transactions`, nota "🎯 nome"); senza salvadanaio resta un `goal_contributions`. Il contatore `goals.current_amount` segue il saldo in due modi: il trigger `sync_goal_from_pot` (migration 042) e `syncGoalsWithPot` (`app/dashboard/goal-sync.ts`) chiamato da tutte le azioni che muovono soldi (Deposita/Preleva, Emergenza, "Segna come pagata", contributo). Entrambi aggiornano solo gli obiettivi che erano allineati al saldo di prima, così una differenza vecchia resta visibile. Senza la migration funziona lo stesso (provato col trigger tolto).
- **Cifre diverse** (`goalMismatch`, da prima dell'unione o collegando un salvadanaio con un altro saldo): nel dettaglio "L'obiettivo segnava X, nel salvadanaio ci sono Y: quale cifra è giusta?". `reconcileGoal(id, "pot")` dà all'obiettivo il saldo; `"goal"` registra nel salvadanaio un versamento o un prelievo della differenza. Nessun dato viene cambiato senza questa scelta.
- **Procedura guidata** (passo 4 "Dove tieni questi soldi?"): per gli obiettivi nuovi è proposto "✨ Un salvadanaio nuovo" (`NEW_POT`): dopo il salvataggio `createPotForGoal` lo crea con nome, icona e traguardo dell'obiettivo e ci versa il "già risparmiato". Non si possono scegliere salvadanai di un altro obiettivo né quelli degli accantonamenti (`potChoicesForGoal`). Collegando un salvadanaio esistente conta il suo saldo e il suo traguardo diventa quello dell'obiettivo. Per un obiettivo già collegato il passo 2 mostra il saldo invece del campo "già risparmiato".
- **Dettaglio**: storico = movimenti del salvadanaio (più i vecchi contributi, "segnati sull'obiettivo prima del salvadanaio"); per gli obiettivi senza salvadanaio "💡 Crea il salvadanaio". Eliminando un obiettivo il salvadanaio e i soldi restano.
- **Salvadanai**: card e dettaglio mostrano "🎯 Obiettivo … · quota/mese · entro …" (`goalLine`); dal dettaglio "→" apre l'obiettivo (`/dashboard/smart?v=goal-detail&id=…`, `gDetailId` letto dall'URL). Dal dettaglio dell'obiettivo la riga Salvadanaio apre il salvadanaio (`/dashboard/salvadanai?pot=…`). Le due pagine restano separate: unirle si valuta se gli eventi mostrano che la gente si perde.
- **Emergenza**: i salvadanai degli obiettivi restano per ultimi ("scende anche lui"), tranne il fondo emergenze ("emergenz"/"imprevist" nel nome), che va in cima anche se è un obiettivo.
- **Demo (migration 043, `reseed_demo_salvadanai()`)**: chiamata da `/api/demo/reset` dopo `reseed_demo_utenze` (errori ignorati). Toglie l'obiettivo "Fondo emergenza" (ripeteva il salvadanaio Emergenza, che resta libero), dà a "Nuovo laptop" il suo salvadanaio (480 €) e mette gli accantonamenti nel salvadanaio "Accantonamenti" (670 €, circa il previsto). Si applica al "pubblica" (solo demo). Rollback: `supabase/rollback/043_demo_obiettivi_salvadanai_down.sql`.
- Rollback: prima il codice, poi `supabase/rollback/042_obiettivi_salvadanai_down.sql` (toglie solo il trigger; i dati restano).

---

## Emergenza (2026-10-16)

**Database**: migration 041, 042 e 043 applicate in produzione il 2026-10-16 (`db push` dal PC, dopo una prova in transazione annullata: un versamento nel salvadanaio "Nuovo laptop" della demo porta con sé l'obiettivo collegato, 480 → 500 €).

Tasto "🚨 Emergenza" in dashboard (accanto a "Messi da parte nei salvadanai", `balance-hero-card.tsx`) e in Pianifica → Accantonamenti (riquadro "Ti servono soldi per un imprevisto?"). Componente `app/dashboard/emergency-button.tsx` (finestra in un portale su `body`, `z-[60]`: sopra la barra di navigazione del telefono), azione `app/dashboard/emergency-actions.ts` → `withdrawForEmergency`, calcoli in `lib/emergency.ts`, test in `tests/emergenza.test.ts`, colonna nella migration 041.

- **Cosa fa**: si scrive quanto prendere da ogni salvadanaio (più "A cosa ti servono?", facoltativo). Ogni prelievo è un `savings_transactions` di tipo `withdraw` con nota "🚨 Emergenza: …". Ordine: prima i salvadanai liberi (quello con "emergenz"/"imprevist" nel nome in cima, etichetta "Prendi prima da qui"), poi quelli degli accantonamenti, per ultimi quelli degli obiettivi ("scende anche lui": l'obiettivo vale il saldo del salvadanaio, vedi "Obiettivi e salvadanai").
- **Accantonamenti non collegati**: se nessuna voce ha `savings_pot_id` e ci sono più salvadanai liberi, Flusso li cercherebbe in tutti, fondo emergenze compreso (il caso di Marco: "Accantonamenti" ed "Emergenza"). La finestra lo dice e permette di collegarli lì (stessa scrittura di "Dove tieni questi soldi?").
- **Massimo consigliato** (`emergencyLimit`): dal salvadanaio che tiene gli accantonamenti (`sinkingGroups`, stessa regola di `potsForSinkingFunds`: i salvadanai collegati, altrimenti tutti tranne quelli degli obiettivi, insieme) il saldo meno l'importo intero delle voci che scadono questo mese (o già scadute) e il mese prossimo (`upcomingDues`): "Questo mese devi ancora pagare…", "Il mese prossimo devi pagare…", "Puoi prendere al massimo…". Oltre si può (è un'emergenza) ma con un avviso ("Nel salvadanaio resterebbero X, ma ne servono Y per …") e la spunta "Lo so, li prendo lo stesso"; il server lo accetta solo con `overLimit`. Mai oltre il saldo, né oltre quello che le voci dovrebbero avere (`uncovered`).
- **Ricalcolo** (`planEmergency`): il prelievo si prende prima da quello che c'è in più rispetto al previsto (le quote non cambiano), poi dalle voci con la scadenza più lontana, ognuna fino a quanto dovrebbe avere; oltre il massimo anche dalle voci di questo mese e del prossimo (`near`). Per quelle che scadono questo mese (`dueThisMonth`) non c'è quota: la finestra dice "da rimettere X entro il …". `monthlyAfter` è `aggregateSinkingFunds` sui valori nuovi, quindi coincide con la dashboard. Per le voci toccate il piano riparte da questo mese: `saving_start_date` = 1° del mese, `saving_offset` = quanto le restava fino al mese scorso meno il prelievo. `projectSinkingFund` fa quota = (importo − offset) / mesi e previsto = offset + quota × mesi passati, quindi la quota sale ed entra da sola in dashboard ("Spese previste"), Budget (categoria Accantonamenti) e card Accantonamenti. Senza prelievo dalla voce la quota resta identica (test).
- **Ricalcolo da admin** (2026-10-16, `recalcSinkingFunds` in `emergency-actions.ts`, `planCatchUp` in `lib/emergency.ts`): se il salvadanaio degli accantonamenti ha meno di quanto andava messo da parte **fino al mese scorso** (soldi presi da Preleva o dalla banca, senza l'Emergenza), in Accantonamenti compare "🔄 Nel salvadanaio mancano X… Ricalcola": stesso ricalcolo dell'Emergenza sulla differenza, senza movimenti nei salvadanai. Si confronta col mese scorso e non con oggi, perché la quota del mese si versa durante il mese: altrimenti comparirebbe ogni mese e, rifatto, gonfierebbe le quote; dopo il ricalcolo `planCatchUp` dà null e il riquadro sparisce. Per ora solo admin (`isAdminEmail`, `lib/admin-emails.ts`; `isAdmin` passato da `smart/page.tsx`, ricontrollato dal server). Serve la migration 041.
- **Solo dall'Emergenza**: la quota non dipende dal saldo dei salvadanai in generale (chi non registra i versamenti in Flusso risulterebbe sempre indietro). "Segna come pagata" e "Ricalcola da oggi" rimettono `saving_offset` a 0. Dopo un'Emergenza lo stato "In ritardo 🔴" diventa "In recupero ⏫" (Accantonamenti e card in dashboard), con un testo del banner di recupero apposito.
- `sinkingFundInput(row)` (lib/calculations.ts) costruisce l'input degli accantonamenti in dashboard, Pianifica, Budget e card: usarlo anche altrove, per non perdere l'offset. Le query che lo leggono usano `select("*")`: reggono anche senza la colonna.
- Eventi: `emergency_opened`, `emergency_used` (`pots`, `recalculated`, `over_limit`; mai importi). Demo: il salvataggio è bloccato da `useDemoGuard`.
- **Migration 041**: il codice regge anche senza (provato con la colonna nascosta): tutte le letture usano `select("*")`, "Segna come pagata" e "Ricalcola da oggi" scrivono `saving_offset` solo se è già diverso da 0, l'Emergenza preleva dai salvadanai liberi e si ferma prima di scrivere se deve ricalcolare gli accantonamenti ("manca un aggiornamento del database"). Va applicata perché l'Emergenza funzioni del tutto. Rollback: prima il codice, poi `supabase/rollback/041_emergenza_down.sql`.

**Importi sopra i 1.000 € (fix 2026-10-16)**: Node (ICU 77) con le regole italiane scrive "2100,00 €", i browser "2.100,00 €": React segnalava un errore di idratazione su ogni pagina con importi a quattro cifre. `formatEuro` e le copie locali `fmt` (Pianifica, Transazioni, import, card Accantonamenti) e `dec` di Luce e gas usano `useGrouping: "always"`. Test in `tests/ux-calcoli.test.ts`.

**Rate non ancora iniziate (fix 2026-10-16)**: l'avviso "La rata … risulta scaduta" (`findOverdueRecurring`) ignorava `debt_start_date`: una rata che parte a dicembre risultava scaduta a ottobre. Ora salta le rate prima dell'inizio e dopo `end_date`. Stessa regola in `dueInPeriod`/`nextDueDate`: una rata partita a metà periodo con la scadenza prima dell'inizio ha la prima rata nel periodo dopo (non pesa su "Spese previste" né su "puoi ancora spendere").

---

## Entrate, uscite e giroconti (2026-09-29)

Come un movimento conta nelle entrate e nelle uscite: `lib/money.ts` (test in `tests/movimenti.test.ts`). Il saldo vede sempre tutti i movimenti; queste regole cambiano solo entrate e uscite, **mai il risparmio** (entrate − uscite = somma dei movimenti che non sono giroconti).

1. **Giroconti** (`TRANSFER_CATEGORY_NAMES`: Spostamenti, Salvadanaio; ora definito qui e riesportato da calculations): né entrate né uscite.
2. **Categorie di entrata** (`INCOME_CATEGORY_NAMES`: Stipendio, Bonifici, Entrate, Pensione, Rimborsi, Regali, Vendite, Interessi, Dividendi): un positivo è un'entrata, un negativo la riduce (storno).
3. **Tutte le altre categorie sono di spesa**: un negativo è una spesa, un **positivo è un rimborso** e abbassa la spesa di quella categoria (amici che ridanno la cena con Bancomat Pay, resi, prelievo dal salvadanaio messo nella categoria della spesa che paga). Senza categoria: conta il segno.
4. **Accantonamenti** è una categoria di spesa: il versamento è la spesa ("li ho già spesi"), il prelievo è un rimborso e compensa il pagamento dell'assicurazione: nel mese resta quello messo da parte. Nel riepilogo il gruppo Accantonamenti può essere negativo ("ripresi per pagare le spese dell'anno").

Funzioni: `flowOf`, `moneyTotals`, `isSpending` (spesa o rimborso), `isRefund`, `spendingByCategory`, `categoryKind`. Usate da card del saldo (entrate, uscite, contributo per componente), "Dove vanno i soldi" (`calculateCategoryBreakdown`/`calculateMacroBreakdown`: spesa netta, categorie ≤ 0 nascoste), riepilogo (`totals`, categorie, gruppi, "il solito"), Budget (spesa netta, mai sotto zero; le categorie di entrata e di giroconto non sono più voci di budget). Spesa più grande e giorno più caro guardano solo le spese vere.

**Soldi tra componenti della famiglia** (`familyTransferCandidates`): movimenti col nome di un componente che non è il titolare, come parola intera, più una parola da bonifico/giroconto ("BONIFICO ISTANTANEO DISPOSTO DA GANGEMI SAMIRA"). In Transazioni `family-transfers-banner.tsx` propone "Sì, sono giroconti": `markFamilyTransfers` (`transazioni/actions.ts`) sposta quei movimenti in Spostamenti e aggiunge la regola col nome del componente per i prossimi import. "No" lo nasconde nel browser. Caso reale che l'ha fatto nascere: 10 bonifici da Samira, 5 prelievi dal salvadanaio in Accantonamenti e 12 rimborsi di cene in Ristoranti contati come entrate.

---

## Luce e gas (2026-09-25)

Pianifica → Spese fisse → "⚡ Calcola luce e gas" (`?v=utenze`, `app/dashboard/smart/utenze-panel.tsx`), dal gruppo Utenze e in fondo alla pagina. Gratis; la lettura di bollette e contratti con l'AI è Premium. Calcoli in `lib/utilities.ts`, test in `tests/utenze.test.ts`, tabelle nella migration 040.

- **Tariffa** (`utility_tariffs`, una per tipo e utente): prezzo €/kWh o €/Smc, quote fisse €/mese, "altri costi" €/unità (trasporto, oneri di sistema, accise: tanti e variabili, per questo si tarano), IVA %, canone RAI €/mese (solo luce, addebitato gennaio-ottobre). Tutti IVA esclusa.
- **Stima** (`estimateBill`): consumo × (prezzo + altri costi) + quote fisse, più IVA, più canone. **Taratura** (`calibrateOtherCosts`): dagli altri dati e da totale e consumo di una bolletta vera ricava gli altri costi; se vengono negativi prezzo o quote fisse sono troppo alti (avviso).
- **Consumi** (`utility_readings`, uno per mese): griglia per anno; una bolletta di più mesi si divide in parti uguali (`splitConsumption`). **Previsione** (`forecastConsumption`): il dato del mese se c'è; altrimenti la media dello stesso mese negli ultimi 3 anni, corretta per la tendenza di quest'anno (mesi già passati contro gli stessi dell'anno prima, almeno 2, tra −30% e +30%); altrimenti la media degli ultimi 3 mesi.
- **Lettura AI** (`utenze-actions.ts` → `readUtilityDocument`): PDF (fino a 3 MB, blocco `document`) o foto (ridotta dal browser), Claude Haiku 4.5, 10 letture al giorno (eventi `bill_extract`). Il prompt chiede per ogni fornitura prezzo, quote fisse, IVA, canone, dati della bolletta e storico consumi; `parseBillExtraction` scarta valori fuori misura. "Usa questi dati" salva la tariffa, tara gli altri costi se c'è la bolletta e salva lo storico più i mesi della bolletta.
- **Nelle previsioni**: "Aggiorna la spesa fissa" mette la stima del mese come importo di una spesa fissa di tipo Utenze ("Luce e gas" = somma delle due). Non è automatico: da rifare quando cambia la stagione.
- **Demo**: `reseed_demo_utenze()` (chiamata da `/api/demo/reset` dopo `reseed_demo`, errori ignorati) crea le due tariffe e i consumi di due anni pieni più quest'anno fino al mese scorso col 5% in meno. La sessione demo non scrive (trigger `block_demo_writes`).
- Rollback: prima il codice, poi `supabase/rollback/040_utenze_down.sql` (cancella anche i dati degli utenti).

---

## Accantonamenti in un salvadanaio (2026-09-25)

Accantonamenti → "🐷 Dove tieni questi soldi?": un salvadanaio per tutti gli accantonamenti. Scrive lo stesso `recurring_expenses.savings_pot_id` che prima si impostava voce per voce (e che serviva solo a "Segna come pagata"), su tutte le voci con `next_due_date`; i nuovi accantonamenti lo ricevono già scelto. `potsForSinkingFunds(pots, goalPotIds, sinkingPotIds)`: se almeno una voce è collegata conta solo il saldo dei salvadanai collegati, altrimenti tutti tranne quelli degli obiettivi (come prima). Stesso confronto nella card in dashboard (`sinking-funds-card.tsx`), con l'etichetta "Nel salvadanaio …". Il caso che l'ha fatto nascere: salvadanai "Accantonamenti" ed "Emergenza", e il confronto contava anche Emergenza.

---

## Riepilogo del mese (2026-09-24)

"Mesi passati" in dashboard apre la pagina **`/dashboard/riepilogo`** (prima: finestra `month-report-modal.tsx`, rimossa, a mesi solari e senza confronti). Calcoli in `lib/recap.ts` (`buildRecap`), test in `tests/riepilogo.test.ts`.

- **Periodi**: quelli di paga, come la dashboard. `?da=YYYY-MM-DD` sceglie il periodo che contiene la data (`periodContaining`); senza, l'ultimo chiuso. Solo periodi chiusi; frecce fino al periodo del primo movimento. Nome "da persona" (`periodName`): il mese con più giorni del periodo ("agosto" per 27 lug – 26 ago), con l'intervallo sotto.
- **Contenuto**: quanto hai risparmiato (entrate − uscite, senza giroconti) e che parte delle entrate, confronto col periodo prima; categorie con quota, "rispetto al solito" (media dei 3 periodi prima, esclusi quelli senza movimenti: vuol dire estratto conto non caricato) e budget di oggi (senza i pagamenti di spese fisse e rate, `planPayments`); "Da ricordare": spese fisse pagate, budget rispettati, spesa più grande e giorno più caro (senza spese fisse e rate), numero di movimenti; tutti i movimenti a scomparsa; avviso se l'ultimo movimento è più di 5 giorni prima della fine; nell'ultimo periodo, invito a Pianifica.
- **Banner in dashboard** (`recap-banner.tsx`): nei primi 10 giorni del periodo nuovo (`RECAP_BANNER_DAYS` in `app/dashboard/page.tsx`), se il periodo chiuso ha almeno 3 movimenti: "Com'è andato agosto? Hai risparmiato X". Se mancano gli ultimi giorni (nessun movimento negli ultimi 5) invita invece a caricare l'estratto conto. Sparisce aperto il riepilogo o con ✕ (`localStorage` `flusso_riepilogo_visto` = inizio del periodo). Inizio e non fine mese: solo allora il mese è finito ed è il momento di pianificare il nuovo.
- Eventi: `recap_banner_shown`, `recap_banner_clicked`, `recap_banner_closed`, `recap_viewed` (`latest`).
- **Le uscite per gruppi** (2026-09-25, `recap-groups.tsx`, `SpendingGroups` in `lib/recap.ts`): ogni uscita del periodo finisce in un solo gruppo e i gruppi sommano al totale: spese fisse (per tipo, speso trovato nei movimenti / previsto) → rate → accantonamenti (categoria "Accantonamenti") → budget (categorie con un budget, speso / budget di oggi, categoria per categoria) → altre spese (categorie senza budget). I pagamenti di spese fisse e rate si cercano solo tra i movimenti di spesa (senza giroconti), così i conti tornano. Striscia con le proporzioni, ogni gruppo si apre. Ha preso il posto dell'elenco per categoria: in "Da ricordare" restano solo le categorie cambiate di più rispetto al solito (`changes`: almeno 10 € e 15%, o nuove da almeno 20 €, al massimo 4).

---

## Spese fisse (2026-09-24)

Nuova sezione Pianifica → **Spese fisse** (`?v=spese-fisse`, modulo `?v=spesa-fissa-form`, `app/dashboard/smart/fixed-expenses-panel.tsx`) per affitto, telefono, abbonamenti, bollette. Inclusa nel piano gratuito. Calcoli in `lib/fixed-expenses.ts`, test in `tests/spese-fisse.test.ts`.

- **Cos'è**: riga di `recurring_expenses` senza `debt_type` (Rata) né `next_due_date` (Accantonamento), `tipologia` fissa/variabile (`isFixedExpense`). Sono le stesse righe che il vecchio wizard creava: tornano a contare da sole, senza doverle rifare. Le vecchie "entrate" dello stesso tipo sono elencate a parte con l'invito a eliminarle (il reddito sta in Account). La pagina "Spese fisse da sistemare" non esiste più (`?v=list-recurring` → Spese fisse).
- **Quando cade** (`dueInPeriod`): le mensili una volta per periodo di paga (anche se il giorno di paga sposta i confini); ogni 2/3/6/12 mesi solo nei mesi indicati da `due_month` (il mese di una qualsiasi scadenza), per intero. Senza `due_month` si contano in media (importo/N) e la card invita a indicare il mese. Importo variabile = punto medio.
- **Pagata?** (`findPayments`/`planStatus`): parola chiave (`match_keywords`, o la descrizione collegata in `secondary_name`; normalizzate, le corte solo intere) + importo tra metà e 1,5 volte il previsto, il più vicino. Stati: pagata, in arrivo, mancante (3 giorni di tolleranza, con "L'ho pagata" → `markRecurringAsPaid`), non verificabile (senza parola chiave), non in questo periodo. Collegando un movimento nel modulo la parola proposta è `ruleKeyword` (modificabile).
- **Dashboard** (`balance-hero-card.tsx`): spese previste = spese fisse + rate + accantonamenti + budget. `splitPlan` divide spese fisse e rate in pagate (escluse da "puoi ancora spendere"), da pagare (`committedRemaining` in `projectPeriodEnd`: tolte a parte dalla stima) e non verificabili (sommate al resto come prima, per non togliere due volte il loro pagamento). Così a inizio mese "puoi ancora spendere" non comprende l'affitto non ancora partito, e sforare al supermercato non fa sparire dalla stima la bolletta in arrivo. I pagamenti in categorie di giroconto non si sottraggono (`splitPlan(..., isSpending)`).
- **Budget** (`budget-panel.tsx`): i movimenti che pagano una spesa fissa o una rata (`planPayments`, periodo per periodo) non contano nella spesa per categoria né nello storico che suggerisce il budget. Risolve anche il conteggio doppio delle rate nel Budget. Nel dettaglio categoria sono elencate le spese fisse che non contano lì. Il modulo avvisa se la categoria scelta ha già un budget.
- **Trovate nei movimenti** (`detectRecurring`): gruppi per `ruleKeyword`, una sola volta per mese, 20-40 giorni tra l'una e l'altra, ultima entro 40 giorni, importi entro ×1,6, giorno del mese entro ±6. Escluse le categorie Stipendio/Spostamenti/Salvadanaio/Accantonamenti e ciò che una voce di Pianifica riconosce già. "Aggiungi" crea la spesa con un tocco; ✕ la scarta (in `localStorage`, `flusso_spese_fisse_ignorate`). `NOT_A_MERCHANT` ora comprende "diretto" e "dd" ("ADDEBITO DIRETTO SDD FASTWEB" → "fastweb").
- **Demo (migration 038)**: affitto, Netflix, Spotify, luce e gas, telefono come spese fisse; Budget solo per le spese che cambiano (640 €); benzina due volte al mese; Telepass lasciato fuori apposta come esempio di spesa trovata. Rollback: `supabase/rollback/038_demo_spese_fisse_down.sql`.
- Tour Pianifica 3.1 (passo `smart-spese-fisse`), piano gratuito con "Spese fisse" tra le funzioni.
- **Tipi** (2026-09-25, migration 039, colonna `recurring_expenses.fixed_group`): Casa, Utenze, Abbonamenti, Trasporti, Assicurazioni, Altro (`FIXED_GROUPS`). Vuoto = dedotto (`fixedGroupOf`): prima le parole del nome (`GROUP_WORDS`, in ordine: "abbonamento bus" è un trasporto), poi la categoria dell'app. Il modulo lo propone dal nome mentre si scrive e lo salva; l'elenco è diviso per tipo con il totale del periodo; "Aggiungi" delle spese trovate salva il tipo dedotto. Le voci vecchie non vanno toccate. Rollback: prima il codice, poi `supabase/rollback/039_fixed_group_down.sql`.

---

## Round 3 — usabilità (2026-09-23)

Analisi su codice, dati reali e prova da telefono. Cambiamenti:

- **Card saldo (`balance-hero-card.tsx`) riscritta**: Saldo di oggi → "A fine periodo avrai circa" → barre Spese (speso di previste) ed Entrate (ricevute di attese). Il vecchio "Saldo fine mese stimato" era entrate previste − spese previste (il risparmio del mese, non un saldo) e "Differenza saldo" lo confrontava col saldo reale: numero senza senso. Ora `projectPeriodEnd` (lib/calculations.ts): saldo di oggi + entrate ancora attese − spese ancora previste.
- **Saldo riportato da solo**: se `period_starting_balance_date` ≠ inizio periodo, `rollBalance` somma/sottrae i movimenti nel mezzo (query paginata). Non si scrive nulla: l'ancora resta l'ultimo saldo inserito a mano, così import arretrati vengono inclusi. Prima la card tornava al form "inserisci il saldo" a ogni nuovo periodo (e nella demo sempre).
- **Periodi**: `lib/period.ts` è l'unica fonte (`currentPeriod`, `previousPeriods`); dashboard, Budget e Pianifica non hanno più copie proprie. Corretto un bug dell'ora legale (`adjustBizDay` e la fine periodo usavano ±24h: per alcuni giorni di paga un giorno finiva in nessun periodo). Il Budget usa il periodo di paga, non più il mese solare.
- **Smart → Pianifica** (URL invariato `/dashboard/smart`): copertina a un livello (Budget, Rate e mutui, Accantonamenti, Obiettivi, Salvadanai) con una riga "a cosa serve"; il sottomenu "impegni" non esiste più (`?v=impegni` → copertina). La vista è nell'URL (`?v=budget`): `setView` fa `history.pushState` (Next sincronizza `useSearchParams`), `goBack(parent)` fa `history.back()` se la vista l'abbiamo aperta noi (`history.state.flussoSmartFrom`), altrimenti `replaceState`. Così il tasto Indietro del telefono torna al livello precedente e dalla dashboard si apre direttamente una sezione. NON passare `...history.state` a pushState: contiene `__NA` e Next salterebbe la sincronizzazione.
- **Piano gratuito**: entra in Pianifica; Budget/Rate/Accantonamenti mostrano il blocco (`PREMIUM_VIEWS`), Obiettivi (1) funziona. Prima tutta la sezione era bloccata e l'obiettivo "incluso" non era raggiungibile.
- **Vecchie spese ricorrenti generiche** (né Rata né Accantonamento, create col wizard rimosso il 14/09): non contano nelle previsioni ed erano invisibili. Ora compaiono in Pianifica → "Spese fisse da sistemare" (vista `list-recurring`, filtrata a queste voci, con istruzioni). Non generano più avvisi "scaduta": il banner considera solo le Rate (e usa anche la transazione collegata a mano come parola chiave).
- **Regole di categoria**: `matchUserRule` (lib/categorize.ts) le applica negli import Excel e screenshot, prima delle parole chiave predefinite. Prima valevano solo nel momento in cui venivano create. Quando si cambia categoria a un movimento compare "Vuoi che Flusso se lo ricordi?" con la parola proposta da `ruleKeyword` (modificabile); `createCategoryRule(..., { onlyUncategorized: true })` non sovrascrive categorie scelte a mano.
- **Obiettivi in dashboard**: stima con `monthly_contribution` come nel dettaglio (prima: entrate − spese del periodo finora, diversa ogni giorno e uguale per tutti gli obiettivi).
- **Accantonamenti**: confronto con i soli salvadanai non collegati a un obiettivo (`potsForSinkingFunds`); prima gli stessi euro contavano per obiettivi e accantonamenti.
- **Navigazione**: "Account" ovunque (prima "Impostazioni" su computer e "Account" su telefono); pallini sulla barra solo per guide aggiornate dopo averne vista una (`hasTourUpdate`), non più rossi; periodo in dashboard toccabile ("cambia"); "Mesi passati" con etichetta; avviso rate scadute sotto la card del saldo.
- **Budget**: categorie ordinate per spesa degli ultimi tre periodi, quelle mai usate nascoste dietro "Mostra altre".
- **Demo (migration 037)**: `reseed_demo` crea budget per categoria, due accantonamenti e le entrate di entrambi i componenti; niente più voci generiche.
- Test: `tests/ux-calcoli.test.ts` (saldo riportato, fine periodo, periodi e ora legale, salvadanai, regole).

**Come tornare indietro** (codice e dati sono indipendenti: il round 3 non modifica dati degli utenti, solo la demo):
- Sito (e app Android, che carica www.flussoapp.it): Vercel → Deployments → deploy precedente → "Instant Rollback". In alternativa `git revert -m 1 <merge della PR #5>` e push. Il tag `prima-round-3` segna main prima del merge.
- Demo: `npx --no-install supabase db query --linked -f supabase/rollback/037_demo_pianifica_down.sql` (rimette la `reseed_demo` precedente e ricarica i dati; provato in transazione annullata: torna identica).

Da decidere (non fatto): unificare `profiles.pay_day` e `income_payday`. (Obiettivi e Salvadanai: un obiettivo collegato vale il saldo del salvadanaio dal 2026-10-16, vedi sopra.) (Spese fisse e conteggio doppio delle rate nel Budget: risolti il 2026-09-24, vedi sopra.)

---

## Round 1 sul feedback (2026-09-20)

Dati reali (Supabase, 20/09): 12 tester oltre al titolare, 8 non hanno mai inserito una transazione → il muro è tra iscrizione e primo import. Da qui le modifiche:

- **Date**: `lib/dates.ts` (`toISODate`, `todayISO`). MAI `toISOString().split("T")[0]` su date locali: a est di Greenwich sposta di un giorno (Dashboard e Transazioni mostravano periodi diversi). Test: `tests/dates-period.test.ts`.
- **Test**: `npm test` (node:test + tsx), `npm run typecheck`. I calcoli in `lib/` vanno coperti da test.
- **Eventi**: tabella `events` (migration 035), `lib/track.ts`, `components/activity-ping.tsx`. Mai importi o descrizioni nei props. Query di analisi in `docs/09-metriche.md`.
- **Prova Premium**: `TRIAL_DAYS` in `lib/config.ts`; `profiles.trial_ends_at` (migration 036) scritta solo dal server (`lib/trial.ts`, avviata nel layout della dashboard); `resolvePlan()` e `trialDaysLeft()` in `lib/plans.ts`; `getEffectivePlan(plan, trial_ends_at)`. Le query profilo usano `select("*")`, così le pagine reggono anche senza la colonna.
- **Abbonamenti**: `subscription_cancelled` NON declassa (l'utente ha già pagato il periodo): salva `premium_ends_at`; si torna free su `subscription_expired` o `order_refunded`; il Founder non viene mai toccato dal webhook. I pulsanti dei piani su landing e prezzi portano a `/auth/sign-up`: il checkout parte solo da Account, che aggiunge lo `user_id` (senza, il pagamento non si collega a nessun utente).
- **Import**: `lib/import-parse.ts` (intestazioni note, Entrate/Uscite separate, date `dd.mm.yyyy`, importi `1.234,56` e `1,234.56`, mappatura manuale con anteprima e memoria per tipo di file) e `lib/categorize.ts` (vince la parola chiave più lunga, le corte valgono solo come parola intera). La colonna descrizione `operazione` resta prima di `dettaglio` per non rompere il dedup dei file già importati.
- **Onboarding**: 3 passi, salva `profiles.usage_type`, porta a `/dashboard/transazioni?import=1&notour=1`. `GettingStartedCard` in dashboard finché non ci sono transazioni. Tour dashboard ridotto a 5 passi.
- **Export**: `GET /api/export` → CSV dei movimenti (separatore `;`, virgola decimale), reimportabile in Flusso.
- **Testi**: landing, prezzi, privacy (sub-processor Resend e Anthropic) e tour allineati al prodotto reale.
- **Screenshot (fix 2026-09-21)**: non funzionava mai — in produzione mancava `ANTHROPIC_API_KEY` (ora documentata in `.env.example`/README) e il salvataggio inseriva `source: "screenshot"`, rifiutato da `transactions_source_check` (ammessi: manual, excel, import). Ora: immagine ridotta e convertita in JPEG nel browser (`lib/image-prepare.ts`), prompt con la data di oggi, risposta letta e validata da `lib/screenshot-extract.ts`, tetto di 20 analisi/24h per utente (eventi `screenshot_extract`), duplicati segnalati come nell'import Excel, `serverActions.bodySizeLimit` a 4 MB.
- **Import (fix 2026-09-21)**: i movimenti "NON CONTABILIZZATO" (Intesa Sanpaolo) vengono saltati e contati (`isPendingStatus`); con titoli sconosciuti e due colonne "a incastro" la proposta è Entrate/Uscite separate. Layout verificati da parser open source in `tests/import-banks.test.ts`. Postepay: dall'app non si scarica il file, solo dal sito (Movimenti → Scarica elenco su file).
- **Migrazioni da applicare PRIMA del deploy**: `035_events.sql`, `036_trial_and_billing.sql` (additive, collaudate in transazione con rollback).

---

## Panoramica progetto

**Flusso** è una web app di gestione finanziaria personale. Permette di:
- Tracciare entrate e uscite (transazioni)
- Prevedere il budget mensile (Smart > Previsioni)
- Monitorare spese ricorrenti e confrontarle con la realtà (Smart > Ricorrenti)
- Gestire obiettivi di risparmio (Smart > Obiettivi)
- Gestire accantonamenti per spese future (Smart > Accantonamenti)
- Visualizzare dashboard con saldo, trend e grafici
- Report interattivo dei mesi precedenti
- Associare transazioni a componenti del nucleo familiare / gruppo
- Inviare feedback direttamente all'interno dell'app

---

## Stack tecnologico

| Layer | Tecnologia |
|-------|-----------|
| Framework | Next.js 15 (App Router) |
| Language | TypeScript + React 19 |
| Database / Auth | Supabase (Postgres + RLS + Auth) |
| Styling | Tailwind CSS |
| UI primitives | Radix UI |
| Toasts | Sonner |
| Deployment | Vercel (presumibile) |
| PWA | Service Worker, manifest.json, icone |

---

## Struttura cartelle

```
flussoapp/
├── app/
│   ├── dashboard/
│   │   ├── page.tsx                      # Dashboard principale (saldo, trend, breakdown)
│   │   ├── dashboard-client.tsx          # Client: hero, breakdown, month-report-btn
│   │   ├── month-report-modal.tsx        # Modal report mesi precedenti (← → navigazione)
│   │   ├── transazioni/
│   │   │   ├── page.tsx                  # Lista transazioni con filtri
│   │   │   ├── transazioni-client.tsx    # UI transazioni + summary bar + badge membro
│   │   │   ├── smart-client.tsx          # Tab "Previsioni" — budget items vs spesa reale
│   │   │   └── import-excel-modal.tsx    # Import Excel + selezione membro
│   │   ├── smart/
│   │   │   ├── page.tsx                  # Server component Smart; lock screen per piano free
│   │   │   ├── smart-page-client.tsx     # Tab controller: Obiettivi / Impegni (Rate, Accantonamenti, Budget) — Previsioni/Ricorrenti generiche orfane, vedi CLAUDE.md
│   │   │   ├── budget-panel.tsx          # Tab "Budget" — budget mensile per categoria + sottopagina storico/mesi speciali
│   │   │   └── recurring-client.tsx      # CODICE MORTO (non importato da nessuno, come obiettivi-client.tsx)
│   │   ├── obiettivi/
│   │   │   ├── page.tsx                  # redirect → /dashboard/smart (obiettivi vivono nel tab Smart)
│   │   │   └── obiettivi-client.tsx      # CODICE MORTO (non importato da nessuno)
│   │   ├── salvadanai/
│   │   │   ├── page.tsx                  # Salvadanai multipli (server)
│   │   │   ├── salvadanai-client.tsx     # Griglia + wizard + dettaglio + deposito/prelievo
│   │   │   └── savings-actions.ts        # createPot / updatePot / deletePot / addSavingsTransaction
│   │   ├── account/
│   │   │   ├── page.tsx                  # Impostazioni account (server component)
│   │   │   ├── family-members-section.tsx# CRUD componenti famiglia con color picker
│   │   │   ├── power-user-toggle.tsx     # Toggle modalità smanettone
│   │   │   ├── feedback-chat.tsx         # Chat feedback diretto con Marco
│   │   │   └── ...                       # update-name-form, delete-account, plan-section, ecc.
│   │   └── admin/
│   │       ├── page.tsx                  # Pannello admin (solo ADMIN_EMAILS)
│   │       ├── admin-user-row.tsx        # Riga utente espandibile (UUID + data registrazione)
│   │       ├── admin-feedback.tsx        # Vista feedback utenti + form reply
│   │       └── ...                       # admin-coupon-manager, admin-preview-mode
│   ├── onboarding/
│   │   └── page.tsx                      # 3 step: nome → tipo uso → pronto; ?preview=1 per test
│   ├── auth/                             # Login, signup, reset password
│   └── layout.tsx                        # Root layout (nav, theme, TourProvider, TourOverlay)
├── components/
│   ├── nav.tsx                           # Navigazione principale
│   ├── dashboard-nav-links.tsx           # Link nav con pallino rosso tour non visto
│   ├── theme-switcher.tsx                # Dark/light mode toggle
│   ├── tour/
│   │   ├── tour-context.tsx              # TourProvider + useTour hook
│   │   ├── tour-overlay.tsx              # Overlay spotlight + tooltip (createPortal)
│   │   └── page-tour.tsx                 # Per-pagina: avvio automatico + prompt aggiornamento
│   └── auth/                             # Form di autenticazione
├── lib/
│   ├── calculations.ts                   # Funzioni pure di calcolo finanziario
│   ├── tour-steps.ts                     # Definizione tour per pagina (PAGE_TOURS + utility)
│   ├── supabase/
│   │   ├── client.ts                     # Supabase browser client
│   │   └── server.ts                     # Supabase server client (SSR)
│   ├── admin.ts                          # Utility admin
│   ├── plans.ts                          # Logica piani (free/premium/founder)
│   ├── demo.ts                           # Costanti/helper modalità demo
│   ├── import-dedup.ts                   # Anti-duplicati import Excel (hash file + classifyRows)
│   ├── savings.ts                        # Tipi/helper salvadanai multipli
│   ├── notifications.ts                  # Tipi/icone notifiche sviluppatore
│   └── email.ts                          # Utility email
├── supabase/
│   └── migrations/                       # Migrazioni SQL ordinate (001 → 025)
└── public/                               # Icone PWA, manifest
```

---

## Schema database (tabelle principali)

### `profiles`
Profilo utente collegato a `auth.users`.
```
id uuid PK (= auth.users.id)
plan text          -- 'free' | 'premium' | 'founder'
full_name text
pay_day int        -- giorno di inizio periodo di paga (0 = mese solare)
piggy_balance numeric  -- saldo salvadanaio
power_user boolean     -- abilita funzioni avanzate (regole auto-categorizzazione)
lemon_squeezy_subscription_id text NULL  -- id subscription Lemon Squeezy (migration 021), null se piano free/founder
period_starting_balance numeric NULL      -- saldo all'inizio del periodo corrente (migration 022); l'utente inserisce il saldo di OGGI e la card lo riporta a inizio periodo sottraendo le transazioni gia' registrate
period_starting_balance_date date NULL    -- data a cui si riferisce period_starting_balance (= inizio periodo corrente)
-- Anagrafica reddito titolare (migration 023): stessi 6 campi di family_members (income_type, monthly_income, income_frequency, income_payday, income_variability, active_months)
```
> `balance` è stato rimosso con migration 015. Il saldo "attuale" si calcola sempre come `period_starting_balance + somma transazioni da quella data` — non è mai un campo mutabile scritto direttamente da un flusso di spesa/pagamento (vedi Saldo progressivo giornaliero).

### `categories`
Categorie spese (sistema + custom utente). Categorie di sistema (`user_id IS NULL`): migration 002/006 + `Hobby` 🎮 e `Accantonamenti` 🏦 (migration 023). Macro-mapping in `lib/calculations.ts` (`CATEGORY_TO_MACRO`): Hobby → Cibo & Svago, Accantonamenti → Risparmio.
```
id uuid PK
user_id uuid NULL  -- NULL = categoria di sistema globale
name text
color text   -- hex color
icon text    -- emoji
is_system boolean
```

### `transactions`
Transazioni finanziarie (entrate positive, uscite negative).
```
id uuid PK
user_id uuid
date date
amount numeric  -- positivo = entrata, negativo = uscita
description text
merchant text
category_id uuid FK categories
source text  -- 'manual' | 'excel' | 'import'
notes text
member_id uuid FK family_members NULL  -- componente famiglia associato (migration 018)
```

### `family_members`
Componenti del nucleo familiare / gruppo condiviso.
```
id uuid PK
user_id uuid
name text
color text     -- hex color (#6366f1 default)
is_owner boolean default false  -- migration 030: questo componente rappresenta il titolare; max 1 per user_id (unique index parziale)
created_at timestamptz
-- Anagrafica reddito (migration 023, tutti NULL di default; stessi campi anche su profiles):
income_type text        -- 'employee' | 'freelance' | 'seasonal' | 'none'
monthly_income numeric   -- equivalente mensile netto
income_frequency text    -- 'monthly' | 'biweekly' | 'weekly' (solo employee)
income_payday int        -- giorno del mese di accredito (solo employee)
income_variability text  -- 'low' | 'medium' | 'high' (solo freelance)
active_months int[]      -- mesi lavorati 1-12 (solo seasonal), default '{}'
```
> Se un componente ha `is_owner = true`, il reddito del titolare (`profiles.income_*`) viene **ignorato** in `aggregateExpectedIncome` (vedi `EstimateAndSavingsCard`/`BalanceHeroCard`) per non sommarlo due volte — quel componente diventa l'unica fonte. In Account, la sezione "Il tuo reddito" si nasconde e rimanda al componente.

### `import_logs`
Hash dei file Excel importati, per rilevare lo stesso file caricato due volte (migration 024). Distinta da `excel_uploads` (rate-limit piano free).
```
id uuid PK
user_id uuid FK auth.users
file_hash text            -- SHA-256 dei byte del file
filename text
transaction_count int
member_id uuid FK family_members NULL
imported_at timestamptz
```

### `variable_expense_categories`
Migration 031. **Legacy, non più referenziata da nessun codice**: guidava il vecchio range min-max automatico di "Spese variabili" in dashboard e nel pannello Smart, entrambi sostituiti dal budget manuale per categoria (`category_budgets`, tab Smart → Budget). La tabella resta nel DB (dati storici, nessuna migrazione di drop) ma non viene più letta né scritta.
```
id uuid PK · user_id uuid FK auth.users · category_id uuid FK categories · created_at timestamptz
unique(user_id, category_id)
```

### `category_budgets` / `category_budget_notes`
Tab Smart → Budget: budget mensile impostato a mano per categoria, con storico e annotazione dei mesi "speciali" (migration 032). Sostituisce sia il vecchio pannello Smart "Spese variabili" sia il suo range min-max automatico usato in dashboard: `BalanceHeroCard` ed `EstimateAndSavingsCard` sommano `monthly_budget` di tutte le righe dell'utente come "Budget spese variabili" nel calcolo di "Spese previste"/"Totale previsto".
```
category_budgets
  id · user_id FK auth.users · category_id FK categories · monthly_budget numeric default 0 · updated_at
  unique(user_id, category_id)
category_budget_notes
  id · user_id FK auth.users · category_id FK categories · year int · month int (1-12) · note text · created_at/updated_at
  unique(user_id, category_id, year, month)
```
La classificazione "mese speciale" (scostamento >50% dalla media dei mesi normali) è calcolata al volo lato client (`classifyCategoryMonths` in `lib/calculations.ts`) sugli ultimi 12 mesi di transazioni; solo il testo della nota è persistito.

### `goals`
Obiettivi di risparmio.
```
id uuid PK
user_id uuid
name text
target_amount numeric
current_amount numeric
deadline date NULL
icon text  -- emoji
savings_pot_id uuid FK savings_pots NULL   -- salvadanaio collegato (migration 027)
monthly_contribution numeric NULL          -- quota mensile pianificata (migration 027)
```

### `goal_contributions`
Storico versamenti verso un obiettivo (migration 027). Trigger `apply_goal_contribution` incrementa `goals.current_amount`.
```
id uuid PK · goal_id uuid FK goals · user_id uuid · amount numeric · note text NULL · date date · created_at timestamptz
```

### `savings_pots` / `savings_pot_members` / `savings_transactions`
Salvadanai multipli (migration 026). Sostituiscono il singolo `profiles.piggy_balance`, che ora è **derivato**: trigger `sync_piggy_balance` lo tiene = `SUM(savings_pots.current_balance)` dell'utente, così tutto il codice Accantonamenti esistente continua a funzionare.
```
savings_pots
  id · user_id · name · emoji · description NULL · target_amount NULL
  current_balance numeric · is_shared bool · color · created_at/updated_at
savings_pot_members          -- ripartizione per componente (family_members, NON utenti)
  id · pot_id FK · member_id uuid FK family_members NULL (NULL = titolare) · contributed_amount · joined_at
  unique(pot_id, member_id)
savings_transactions
  id · pot_id FK · user_id · member_id FK family_members NULL
  amount numeric>0 · type 'deposit'|'withdraw' · note NULL · date · created_at
```
Trigger `apply_savings_transaction`: applica il movimento a `current_balance` e a `savings_pot_members.contributed_amount`.

### `admin_notifications` / `notification_dismissals`
Campanella notifiche sviluppatore (migration 028). Le righe si inseriscono a mano da Supabase Studio.
```
admin_notifications
  id · title · message · type 'info'|'tip'|'warning'|'feedback_request'
  target_plan 'all'|'free'|'premium'|'founder' · is_active bool
  created_at · expires_at NULL · cta_text NULL · cta_url NULL
  RLS: select using(true)
notification_dismissals
  id · notification_id FK · user_id · dismissed_at · unique(notification_id, user_id)
```

### `budget_items`
Voci di budget per il tab "Previsioni" (Smart).
```
id uuid PK
user_id uuid
name text
amount numeric
frequency text  -- 'mensile' | 'settimanale' | 'annuale' | 'una_tantum'
category_id uuid FK categories NULL
```

### `recurring_expenses`
Spese ricorrenti per il tab "Ricorrenti" (Smart). Aggiunta con migration 009, estesa fino alla 017.
```
id uuid PK
user_id uuid
name text
secondary_name text NULL    -- nome dalla transazione collegata (mostrato tra parentesi)
tipologia text              -- 'fissa' | 'variabile' | 'entrata'
frequency text              -- 'mensile' | 'bimestrale' | 'trimestrale' | 'semestrale' | 'annuale' | 'personalizzata'
custom_days int NULL        -- solo se frequency = 'personalizzata'
due_day int NULL            -- giorno del mese scadenza
due_month int NULL          -- mese (1-12) per voci annuali
amount numeric
amount_max numeric NULL     -- max range (solo variabile)
category_id uuid FK categories NULL
notes text NULL
match_keywords text[]       -- parole chiave riconoscimento automatico (default '{}')
matching_strategy text      -- 'keyword' | 'historical_avg'
next_due_date date NULL     -- prossima scadenza (accantonamenti)
saving_start_date date NULL -- data inizio accantonamento
last_paid_date date NULL       -- ultima data di conferma pagamento (migration 022)
payment_status text            -- 'pending' | 'paid' | 'overdue' (migration 022, aggiornato solo da "Segna come pagata")
debt_type text NULL            -- 'mutuo' | 'rata_acquisto' | 'debito_persona' | 'altro' (migration 033); non NULL = la voce è una Rata
debt_total_amount numeric NULL -- importo totale finanziato/dovuto (solo se debt_type valorizzato)
debt_start_date date NULL      -- data di inizio del piano di rientro (solo se debt_type valorizzato)
savings_pot_id uuid FK savings_pots NULL ON DELETE SET NULL  -- salvadanaio collegato (migration 034, solo accantonamenti)
```

### `payment_confirmations`
Storico conferme di pagamento manuali per `recurring_expenses`. Aggiunta con migration 022.
```
id                    uuid PK
recurring_expense_id  uuid FK recurring_expenses
user_id               uuid FK auth.users
paid_date             date
amount_paid           numeric
notes                 text NULL
created_at            timestamptz
```
RLS: `user_id = auth.uid()`.

### `excel_uploads`
Log degli import Excel (rate limiting piano free: max 3/mese).
```
id uuid PK
user_id uuid FK profiles
uploaded_at timestamptz
```

### `feedback_messages`
Messaggi utente → Marco e risposte di Marco.
```
id uuid PK
user_id uuid FK auth.users  -- conversazione identificata da user_id
body text
is_admin boolean  -- false = messaggio utente, true = risposta di Marco
created_at timestamptz
```
RLS: utenti vedono solo i propri (`user_id = auth.uid()`); founder ha accesso totale e può inserire risposte (`is_admin=true` con qualsiasi `user_id`).

### `category_rules`
Regole di categorizzazione automatica (visibili solo se `power_user = true`).
```
category_id uuid
field text   -- 'description' | 'merchant' | 'amount'
operator text  -- 'contains' | 'starts_with' | 'ends_with' | 'equals'
value text
priority int
```

### `display_rules`
Regole di riscrittura descrizioni transazioni per UI.

### `coupon_codes`
Coupon monouso per upgrade piano.
```
id uuid PK
code text UNIQUE
plan text       -- 'premium' | 'founder'
used boolean
used_by uuid NULL
used_at timestamptz NULL
notes text NULL
```

---

## Pagine e funzionalità

### Onboarding (`/onboarding`)
Componente: `app/onboarding/page.tsx`
- **Step 1**: inserimento nome (salvato in `profiles.full_name`)
- **Step 2**: tipo uso (solo / coppia / famiglia / coinquilini) — raccolta UX, non persistito
- **Step 3**: schermata "Sei pronto!" con redirect a `/dashboard?tour=1`
- **`?preview=1`**: modalità test (nessuna scrittura DB, banner giallo, redirect a `/dashboard?tour=1`); attivabile dal pannello admin con "Test primo utilizzo"

### Dashboard (`/dashboard`)
- **Breakdown macro-categorie** con accordion per categoria
- **Card saldo unificata** (`BalanceHeroCard`, `data-tour="hero"`) — al primo utilizzo (e da "Modifica") chiede il saldo che l'utente ha OGGI sul conto e lo riporta a inizio periodo sottraendo le transazioni già registrate (`period_starting_balance`/`_date`). Schema a 3 righe, ogni voce è un dropdown che mostra le transazioni (o il calcolo) sottostanti — utile per individuare errori/duplicati:
  - **Riga 1 (effettivi, in grande)**: Saldo attuale stimato (`starting + somma transazioni reali fino a oggi`, nero, dropdown = **contributo netto per componente** — entrate reali meno spese reali intestate a ciascun componente nel periodo corrente, bucket "Non assegnato" per le transazioni senza `member_id` — seguito dalla lista movimenti) · Spese affrontate (rosso, dropdown = lista spese) · Entrate effettive (verde, dropdown = lista entrate) — le ultime due sul periodo corrente, esclusi i trasferimenti (`isTransferCategory`: `spostamenti`/`salvadanaio`, vedi nota 2026-09-15 sotto — "Accantonamenti" NON è escluso, conta come spesa)
  - **Riga 2 (previsti, più piccola)**: Saldo fine mese stimato (entrate da stipendio previste − spese previste, dropdown = scomposizione formula) · Spese previste (**Rate in corso + accantonamento mensile + budget spese variabili**, i tre pilastri di Smart → Rate/Accantonamenti/Budget — le spese fisse generiche non-rata non contano più qui, vedi nota 2026-09-14 nella sezione Smart, dropdown = elenco completo con link a Smart) · Entrate da stipendio previste (verde, singolo numero, da anagrafica reddito titolare+componenti, mese corrente, dropdown = importo per persona)
  - **Riga 3 (differenze)**: Differenza saldo/spese/entrate = previsto − effettivo per ciascuna coppia di voci di riga 1/2, colore verde/rosso in base al segno, dropdown = i due valori a confronto
  - Sotto: **Salvadanai** separato in fondo (totale = `piggy_balance`, tenuto in sync col trigger, link a `/dashboard/salvadanai`)
  - Rimossi rispetto a versioni precedenti: timeline SVG giornaliera, badge "sei in linea" e voce "Spese variabili" a sé stante; **2026-09-14**: rimossa anche la stima automatica min-max di categorie/bollette stagionali — "Spese previste" ora usa il totale budget impostato a mano in Smart → Budget (`category_budgets`), quindi è un valore singolo, non più un range
- **Banner spese scadute** (`OverdueExpensesBanner`) — spese `fissa` con `due_day` passato senza pagamento confermato né transazione auto-riconosciuta; bottone "Segna come pagata" scrive su `payment_confirmations` e aggiorna `last_paid_date`/`payment_status`
- **Bottone "Mesi precedenti"** → apre `MonthReportModal`
- **Campanella 🔔** (`NotificationsBell`) nella top-nav — vedi sezione "Modalità demo"/schema `admin_notifications`

> Lo score finanziario (🟢 Ottimo → 🔴 Critico) mostrato in precedenza nella hero è stato rimosso: ridondante con le righe effettivi/previsti di `BalanceHeroCard`.

> **2026-09-15 — trasferimenti centralizzati**: `TRANSFER_CATEGORY_NAMES`/`isTransferCategory` (`lib/calculations.ts`) sostituiscono i `TRANSFER_CATS` locali duplicati in `balance-hero-card.tsx`, `month-report-modal.tsx` e `dashboard-client.tsx`. L'insieme è `spostamenti`/`salvadanaio`. Per i bonifici occasionali senza categoria naturale (es. un prestito restituito da terzi) non è stato aggiunto un flag dedicato: si usa la categoria "Spostamenti" già esistente e già esclusa. `app/dashboard/estimate-and-savings-card.tsx` (codice morto, vedi nota 2026-09-14 sopra) non è stato aggiornato: mantiene il vecchio `TRANSFER_CATS` locale, irrilevante finché resta non importato.
>
> **Nota 2026-09-15, stessa giornata**: "Accantonamenti" era stato aggiunto per un breve periodo a `TRANSFER_CATEGORY_NAMES` (le transazioni con quella categoria coprono anche i prelievi reali dal salvadanaio, auto-categorizzati per parola chiave dall'import Excel in `import-excel-modal.tsx`) ma è stato tolto su richiesta esplicita: le cifre caricate con categoria "Accantonamenti" devono continuare a contare come spesa reale in dashboard/report, non come trasferimento. Tenerne conto se si ritorna su questa logica.

> **2026-09-14**: rimosse dalla dashboard anche le card "Spese previste + suggerimento risparmio" (`EstimateAndSavingsCard`) e "Spese ricorrenti" (`RecurringDashboardCard`) — la prima duplicava "Spese previste" già in `BalanceHeroCard` riga 2. I due componenti restano nel codice (`app/dashboard/estimate-and-savings-card.tsx`, `app/dashboard/recurring-dashboard-card.tsx`) ma non sono più importati da `dashboard-client.tsx` — stesso pattern del codice morto già segnalato in Smart.

### Salvadanai (`/dashboard/salvadanai`)
Griglia di salvadanai (`savings_pots`). Card: emoji+nome, saldo, barra verso `target_amount`, badge "condiviso" + breakdown per componente. Wizard 4 step (nome/emoji → obiettivo → condiviso+componenti → riepilogo). Dettaglio pot: storico `savings_transactions` + Deposita/Preleva (modale importo+nota, se condiviso selettore componente — mostra "Io" solo se non esistono componenti, altrimenti richiede di scegliere un componente). Il totale è mirrorato su `profiles.piggy_balance` dal trigger `sync_piggy_balance`, quindi il tab Accantonamenti resta invariato.

> Le voci ricorrenti con cadenza bimestrale/trimestrale/semestrale/personalizzata (senza `next_due_date`) non hanno una data deducibile dallo schema: sono escluse dalla timeline giornaliera e dal rilevamento scadute, ma restano nella stima min/max mensile. Le voci con `next_due_date` valorizzato sono gestite dagli Accantonamenti e restano escluse da queste 3 feature per non interferire con quella logica.

#### MonthReportModal
`app/dashboard/month-report-modal.tsx`
- Navigazione ← → per mese (default mese precedente, blocca mesi futuri)
- Fetch transazioni client-side per il mese selezionato
- KPI: entrate / uscite / risparmio, score finanziario, breakdown per categoria

### Transazioni (`/dashboard/transazioni`)
- Lista transazioni con filtri mese, categoria, tipo
- **Summary bar** sopra la lista: count + totale entrate + totale uscite, aggiornati in tempo reale
- **Badge membro** colorato su ogni transazione con `member_id` (mobile: sotto data; desktop: inline)
- **Import Excel** (`import-excel-modal.tsx`), 3 step:
  1. **Persona** — mostrato solo se esistono `family_members`; una card per membro (niente più card "Io" di default: chi ha componenti deve aver aggiunto anche se stesso come componente), "Continua" attivo solo dopo tap esplicito. Utente solo (nessun componente) → step saltato, transazioni con `member_id NULL`.
  2. **Upload** — drag&drop; alla lettura si calcola l'hash SHA-256 e si interroga `import_logs`: se il file è già stato caricato → warning "Importa comunque".
  3. **Anteprima** — ogni riga classificata (`lib/import-dedup.ts` → `classifyRows`): 🟢 nuova / 🟡 possibile duplicato (stessa data+importo, descrizione diversa) / 🔴 duplicato esatto (saltato). Riepilogo conteggi + "Revisiona manualmente" (checkbox per riga gialla). Bottoni: "Importa solo nuove" / "Importa tutto". A fine import → riga in `import_logs`.
- ✏️ fuori dall'hamburger per "modifica categorie" (mobile, sempre visibile)
- Hamburger con "Regole" visibile **solo se `power_user = true`**
- CRUD completo (add, edit, delete)

### Smart (`/dashboard/smart`)
- **Piano free**: schermata di blocco 🔒 + tour `freePreview` che spiega le feature e invita all'upgrade
- **Piano premium/founder**: accesso completo a Obiettivi e al sottomenu "Rate, Accantonamenti, Budget"

> **2026-09-14 — riorganizzazione**: la copertina di Smart aveva prima anche "➕ Aggiungi spesa ricorrente" (wizard generico a 6 step, `view === "add-recurring"`), "📋 Le mie spese ricorrenti" (`view === "list-recurring"`, lista fisse/variabili/entrate) e "🔮 Previsioni" (`view === "previsioni"`, ricorrenti previste vs speso). Rimosse dalla copertina — ogni spesa fissa ora si traccia come Rata, Accantonamento o Budget, non più genericamente — ma il **codice resta nel file, ora irraggiungibile dalla UI** (stesso pattern già usato per `obiettivi-client.tsx`, marcato codice morto). Il form generico di modifica (`view === "edit-recurring"`, raggiunto da `goEditRecurring`) **resta invece attivo**: è ancora usato per modificare Rate/Accantonamenti/qualsiasi voce da dentro le rispettive sezioni. Anche `recurring-client.tsx` (file a sé per un vecchio tab "Ricorrenti") non è mai stato importato da nessuna parte — codice morto pre-esistente, non toccato in questa sessione. Al primo accesso dopo l'aggiornamento, il tour (`lib/tour-steps.ts`, v2.0) spiega il cambiamento.

#### Tab: Obiettivi
Wizard 6 step (`smart-page-client.tsx`, `view === "add-goal"`): nome/icona → importo → scadenza (con quota mensile suggerita) → **salvadanaio collegato** (`goals.savings_pot_id`) → **contributo mensile** (`goals.monthly_contribution`) → riepilogo. `view === "goal-detail"`: progress, quota necessaria vs impostata, stima raggiungimento (`estimateGoalCompletion`), proiezione SVG, storico `goal_contributions` + "Aggiungi contributo" (`goal-actions.ts` → trigger aggiorna `current_amount`). Limite free: 1 obiettivo.

### Cover "Rate, Accantonamenti, Budget" (sottomenu `view === "impegni"`)
I tre tab seguenti sono raggruppati in Smart sotto un'unica voce di copertina (`data-tour="smart-impegni"`, non più tre voci separate): il tap apre un sottomenu con le tre card, ciascuna con il proprio `onBack` che torna a `"impegni"` invece che a `"cover"`.

#### Tab: Rate
Inline in `smart-page-client.tsx` (`view === "rate"` / `"rate-form"`), stessa tabella `recurring_expenses` delle altre voci Ricorrenti — una Rata è una riga con `tipologia = 'fissa'`, `frequency = 'mensile'` e `debt_type` valorizzato ('mutuo' | 'rata_acquisto' | 'debito_persona' | 'altro'), quindi conta automaticamente nelle "Spese fisse" della dashboard senza bisogno di codice dedicato. Form dedicato (non il wizard generico di Ricorrenti, i cui step non calzano): tipo, nome, rata mensile, importo totale finanziato, data di inizio, giorno del mese opzionale, **Collega a transazione** (stesso meccanismo di Ricorrenti: cerca tra le transazioni, il testo scelto diventa `secondary_name` e fa da parola chiave — `effectiveKws`/`txMatchesKeywords`). `end_date` viene calcolato e salvato in automatico (`computeDebtProgress` in `lib/calculations.ts`, stessa forma di `projectSinkingFund` ma "al contrario": scala un importo totale noto invece di accumulare verso una scadenza), così la voce sparisce da sola dalla data di fine riusando la logica `end_date` già esistente. Ogni card mostra: rata mensile, barra di progresso, pagato/totale (dalla proiezione temporale, non dalle transazioni), mesi mancanti, mese di fine, un badge di stato (`computeDebtProgress(...).status`, calcolato da `debt_start_date` vs oggi: **future** = "🕓 Inizia il gg/mm/aaaa" se `debt_start_date` è nel futuro, **active** = "🟢 In corso", **finished** = "⚪ Terminata" quando `monthsRemaining` arriva a 0), e — se collegata a una transazione e in corso — un badge "✅ Pagata questo mese" / "⏳ Non ancora pagata questo mese" calcolato sulle transazioni reali del periodo corrente. Lista ordinata: in corso (le più vicine alla fine in cima) → non ancora iniziate (le più imminenti in cima) → terminate in fondo (le più recenti in cima), queste ultime mostrate un po' sbiadite. **"Totale rate al mese" e "Debito residuo" in cima contano solo le rate in corso** — quelle future non ancora iniziate non pesano finché non partono. Può anche essere modificata dal form generico di Ricorrenti (stessa riga, campi condivisi) — quel form non tocca i campi `debt_*`, quindi non li corrompe, ma nemmeno li aggiorna.

#### Tab: Accantonamenti
Pianifica spese future grandi (vacanze, assicurazione…). Campi `next_due_date` e `saving_start_date` su `recurring_expenses`. **"+ Aggiungi" apre un form dedicato** (`view === "accantonamento-form"`, solo aggiunta): tipo fisso/variabile, nome, frequenza, importo (+ massimo se variabile), prossima scadenza, **salvadanaio collegato** (opzionale, singolo — vedi sotto), Collega a transazione — sostituisce la dipendenza dal vecchio wizard generico di Ricorrenti, che era l'unico modo per crearne di nuovi prima di questa sessione. La **modifica** di una voce esistente resta invece sul form generico di Ricorrenti (bottone ✏️ su ogni card, stesso picker salvadanaio mostrato quando `frequency !== 'mensile'`). Banner "fase di recupero" quando la quota mensile è a regime. Per ogni voce, se esiste una transazione reale che corrisponde (`effectiveKws`/`txMatchesKeywords`, stesso meccanismo di Ricorrenti) datata dopo l'inizio del ciclo corrente (`saving_start_date`, per non ripescare pagamenti di cicli già confermati), compare un banner "💡 Trovato: importo/data" con un tasto "Conferma" che pre-compila il dialogo di conferma con l'importo reale trovato — resta comunque un passo manuale, non marca da sola per evitare che un match sbagliato sposti soldi dal salvadanaio.

> **2026-09-15 — salvadanaio collegato**: ogni accantonamento può referenziare un singolo `savings_pots.id` (`recurring_expenses.savings_pot_id`, migration 034, picker nel form di aggiunta e in quello di modifica). "Segna come pagata" con "scala dal salvadanaio" (`sinking-fund-actions.ts` → `markSinkingFundPaid`) preleva da quel pot specifico invece che dal primo pot creato dall'utente; il fallback al primo pot (poi update diretto di `piggy_balance` se l'utente non ha pot) resta invariato per le voci senza salvadanaio collegato. Il dialogo di conferma e i pulsanti "✓ Pagata"/banner "Trovato" mostrano e usano il saldo del pot collegato (non più sempre il totale aggregato `piggy_balance`) per decidere lo stato iniziale del checkbox e il calcolo "andrebbe in negativo".
>
> Le transazioni con categoria "Accantonamenti" 🏦 contano come spesa reale in dashboard/report (NON sono in `TRANSFER_CATEGORY_NAMES`/`isTransferCategory` — vedi nota 2026-09-15 sopra nella sezione Dashboard: erano state escluse per un breve periodo lo stesso giorno, poi il cambio è stato annullato su richiesta esplicita). Nella lista voci compare comunque una card "💰 Accantonato da transazioni questo mese" con la somma di quelle transazioni nel periodo corrente (solo notifica informativa — nessun collegamento automatico a una voce specifica).

#### Tab: Budget
File a sé (`budget-panel.tsx`, non inline in `smart-page-client.tsx` come le altre tab). Sostituisce il vecchio pannello "Spese variabili" (selezione categorie + range automatico min-max). Il totale dei budget (`category_budgets.monthly_budget`) è anche la fonte di "Spese previste"/"Totale previsto" in dashboard (`BalanceHeroCard`, `EstimateAndSavingsCard`).
- **Schermata principale**: card "Budget del mese" col totale (somma dei budget impostati) e speso finora nel mese; sotto, l'elenco di tutte le categorie di spesa (escluse quelle di reddito/trasferimento: Stipendio, Spostamenti, Salvadanaio) con badge "Nel budget"/"Sopra budget"/"Da impostare".
- **Sottopagina per categoria** (tap su una riga): budget mensile con bottone "Modifica", spesa del mese corrente, storico degli ultimi 12 mesi con media dei mesi "normali".
- **Mesi speciali**: un mese che si scosta di oltre il 50% dalla media (`classifyCategoryMonths` in `lib/calculations.ts`, due passate per non far trascinare la soglia da un singolo mese estremo) è escluso dal calcolo della media ed etichettato "⭐ Speciale" nello storico; l'utente può aggiungere/modificare/rimuovere una nota libera per spiegare l'anomalia (`category_budget_notes`), persistita per quel mese specifico indipendentemente da riclassificazioni future.
- **Categoria "Accantonamenti" bloccata** (badge 🔒 "Automatico", niente bottone "Modifica"): il suo budget non è impostabile a mano, è sempre uguale alla quota mensile consigliata dal tab Accantonamenti (`aggregateSinkingFunds(...).this_month_total`, stesso calcolo di `BalanceHeroCard`) — evita due numeri diversi per la stessa cosa e il doppio conteggio in dashboard (dove quella quota è già sommata a parte). Nessuna riga viene mai scritta su `category_budgets` per questa categoria; un `useEffect` in `budget-panel.tsx` ripulisce eventuali righe residue create prima di questa regola.

### Account (`/dashboard/account`)
- Gestione profilo e cambio nome
- Piano di abbonamento + riscatto coupon
- **Il tuo reddito** (`IncomeSection` + `income-action.ts`): wizard reddito per il titolare, salva su `profiles` — **nascosto** (sostituito da una nota) se esiste un componente con `is_owner = true`
- **Componenti famiglia** (`FamilyMembersSection`): CRUD (nome + colore + **modifica**) e, per ogni membro, wizard reddito (`components/income-wizard.tsx`, 3 step: tipo → dettagli → riepilogo) salvato su `family_members`. Checkbox "Sei tu" marca il componente come `is_owner` (uno solo per utente, badge "tu" in lista). Il reddito aggregato (titolare + membri, o solo membri se uno è `is_owner`) alza `expectedIncome` in `EstimateAndSavingsCard`/`BalanceHeroCard` (via `aggregateExpectedIncome` in `lib/calculations.ts`)
- **Modalità smanettone** (`PowerUserToggle`): aggiorna `profiles.power_user`; sblocca "Regole" in Transazioni
- **Chat feedback** (`FeedbackChat`): chat diretta con Marco; Invio per inviare; salva in `feedback_messages`
- **Annulla abbonamento** (`CancelSubscriptionButton`): visibile solo per piano `premium` con `lemon_squeezy_subscription_id` valorizzato (il piano `founder` è pagamento unico, nulla da annullare). Conferma via modale → `POST /api/subscription/cancel` → chiama l'API Lemon Squeezy (`DELETE /v1/subscriptions/:id`) e riporta il piano a `free` immediatamente lato DB; il webhook `subscription_cancelled` è idempotente e conferma la stessa transizione
- Eliminazione account

### Admin (`/dashboard/admin`) — solo `ADMIN_EMAILS`
- **Lista utenti** (`AdminUserRow`): righe compatte espandibili (UUID + data)
- **Coupon manager**: crea coupon monouso
- **Preview mode**: simula piano diverso per testing
- **Test primo utilizzo**: apre `/onboarding?preview=1` in nuova tab
- **Feedback utenti** (`AdminFeedback`): sidebar con lista utenti che hanno scritto; chat per ogni utente; form di risposta (inserisce `is_admin=true` con `user_id` del destinatario)
- **Anteprima delle novità** (2026-09-24): vedi sotto.
- **Chi torna** (2026-11-16): vedi sotto.

#### Chi torna

Card in Admin sotto l'Anteprima (`admin-chi-torna.tsx`, componente server), fase 2 della ricerca UX. Solo codice, nessuna migration. Solo l'admin la vede, controllata dal server (la pagina rimanda via chi non è in `ADMIN_EMAILS`).
- **Dati** (`lib/retention-server.ts`, service role): iscritti da `auth.admin.listUsers` (le email servono solo a togliere admin e demo, non escono dal server), nomi da `profiles`, visite = eventi `app_open` (a pagine da 1000). Se manca la tabella `events` o il database non risponde la card non compare.
- **Tornano dopo una settimana** (`userReturns`, `returnSummary`): ha aperto Flusso almeno `RETURN_DAYS` = 7 giorni dopo l'iscrizione; obiettivo `RETURN_TARGET` = 40%. Non si contano gli iscritti da meno di 7 giorni né chi aveva già passato i 7 giorni prima della prima visita registrata (`before_tracking`). Sotto i 20 iscritti contati (`FEW_PEOPLE`) la card avverte che la percentuale cambia molto.
- **Attivi**: persone diverse negli ultimi 7 giorni e nei 7 prima (`activeInLastDays`), più la tabella delle ultime 8 settimane da lunedì, col calendario di Roma, con i nuovi iscritti (`weeklyActive`, `mondayOf`).
- **Iscritti uno per uno** (a scomparsa): nome, iscritto, ultima visita, stato.
- I clic dalle email arriveranno con l'email del lunedì.
- Test in `tests/chi-torna.test.ts`. Rollback: revert della PR.

#### Anteprima delle novità

L'admin vede le modifiche non ancora pubblicate con il proprio account, prima di dire "pubblica".

- **Dove**: Admin → card "Anteprima delle novità" (`app/dashboard/admin/admin-anteprima.tsx`): elenco delle PR aperte (API pubblica di GitHub, `pendingChanges` in `lib/anteprima.ts`, nessuna chiave) e tasto "Apri anteprima".
- **Cosa apre**: il deploy di Vercel del branch **`anteprima`**, indirizzo fisso `https://flusso-app-git-anteprima-garman94s-projects.vercel.app` (`PREVIEW_URL`, sovrascrivibile da env). Stesso database del sito: i dati sono quelli veri e quello che si fa lì resta salvato.
- **Accesso**: la sessione del sito non vale su un altro indirizzo, e l'accesso con Google riporterebbe al sito pubblicato. Il tasto chiama `previewLoginUrl` (`app/actions/anteprima.ts`, solo admin): `auth.admin.generateLink({ type: "magiclink" })` per l'email dell'admin, senza inviare email, e apre `<anteprima>/auth/confirm?token_hash=…`, che fa `verifyOtp`. La scheda si apre dentro il clic (`window.open` prima dell'attesa) per non essere bloccata.
- **Vercel**: le anteprime sono protette da Vercel Authentication. Senza altro, la prima volta Vercel chiede il login Vercel dell'admin. Se su Vercel si attiva "Protection Bypass for Automation", la variabile di sistema `VERCEL_AUTOMATION_BYPASS_SECRET` fa saltare anche quello (il link aggiunge `x-vercel-protection-bypass`).
- **Striscia viola** in cima alle pagine quando `VERCEL_ENV === "preview"` (`components/anteprima-banner.tsx`), con "Torna al sito".
- **Come si aggiorna (a ogni PR)**: il branch `anteprima` = `main` + tutti i branch delle PR aperte uniti; va rispinto dopo ogni modifica a una PR o dopo un merge in main. Una migration che aggiunge colonne va applicata prima di mandare il codice in anteprima, perché l'anteprima usa il database vero. Le migration che toccano solo la demo si applicano al "pubblica": nell'anteprima la demo resta quella vecchia.
- Prova in locale: due `next start` (`ADMIN_EMAILS=demo@flussoapp.it PREVIEW_URL=http://localhost:3001` sulla 3000, `VERCEL_ENV=preview` sulla 3001), entrare in /demo sulla 3000, admin → "Apri anteprima".

---

## Modalità demo

Account condiviso `demo@flussoapp.it` (env `NEXT_PUBLIC_DEMO_EMAIL` / `NEXT_PUBLIC_DEMO_PASSWORD`), piano `premium`.

- Ingresso: bottone "Prova la demo →" sulla landing (`app/page.tsx`) e link "Esplora senza registrarti" nel `LoginForm`.
- `app/demo/page.tsx` (client): `POST /api/demo/reset` (best-effort) → `signInWithPassword` con le credenziali demo → redirect `/dashboard`.
- `app/api/demo/reset/route.ts`: service-role → `supabase.rpc("reseed_demo")`; senza `SUPABASE_SERVICE_ROLE_KEY` risponde 204.
- `reseed_demo()` (migration 025, SECURITY DEFINER): cancella e ricarica i dati demo (transazioni ~3 mesi ancorate a `current_date`, membro "Samira Demo", 3 obiettivi, ricorrenti, `piggy_balance`, `period_starting_balance`).
- Trigger `block_demo_writes` su tutte le tabelle dati: una sessione loggata come demo (`auth.jwt()->>'email'`) non può scrivere (eccezione `DEMO_READONLY`). `reseed_demo` e il service-role bypassano (`auth.jwt()` NULL).
- UI: `DemoBanner` arancione in `app/dashboard/layout.tsx`; `DemoProvider` + `useIsDemo()`/`useDemoGuard()` (`components/demo-context.tsx`) — i punti "salva/importa" (transazioni, obiettivi, componenti, feedback, import) mostrano il toast "Registrati per salvare i tuoi dati".
- `supabase/seed_demo.sql` = wrapper che chiama `select public.reseed_demo();`.

## Sistema tour (spotlight guidato)

### Architettura
```
TourProvider (app/layout.tsx)
  ↳ TourOverlay (createPortal su document.body)  — overlay spotlight + tooltip
  ↳ PageTour (in ogni pagina)                    — decide quale tour avviare
```

### Logica avvio
1. **Primo accesso** (chiave localStorage assente): tour parte automaticamente dopo 800ms, nessun prompt
2. **Aggiornamento versione** (chiave presente ma versione diversa): card "C'è un aggiornamento! Vuoi vedere il tutorial?"
3. **`?tour=1`** (da onboarding o link): rimuove param, avvia dopo 500ms
4. **Pallino rosso nav**: click → se già sulla pagina avvia il tour; altrimenti naviga a `href?tour=1`

### Free preview tour
Se `plan === 'free'` e la pagina ha `freePreview` definito in `PAGE_TOURS`, al primo accesso parte il tour freePreview. Gli step freePreview non usano `target` (pagina bloccata non ha `data-tour` attrs). Attualmente configurato per `/dashboard/smart`.

### Attributi `data-tour`
```
hero, upcoming, salvadanai-emergenza,      dashboard
breakdown, month-report-btn
nav-transazioni, nav-smart                 nav
tx-nav, tx-summary, tx-filters, tx-add    transazioni
smart-obiettivi, smart-impegni              smart (cover)
account-income, account-family,            account
account-power-user, account-feedback
```

> Versioni tour: `/dashboard` v3.0 · `/dashboard/transazioni` v1.5 · `/dashboard/smart` v3.2 · `/dashboard/salvadanai` v1.1 · `/dashboard/account` v1.6. Aggiorna questa riga ad ogni bump versione in `lib/tour-steps.ts`. Solo la dashboard parte da sola; le altre pagine hanno il tasto «?» (2026-11-10).

### LocalStorage
Chiave per pagina: `flusso_tour_v:/dashboard` ecc. Assente = primo accesso. Valore diverso dalla versione in `PAGE_TOURS` = aggiornamento.

---

## Componenti famiglia

1. Crea i "Componenti" in Account (nome + colore) — **aggiungi anche te stesso** come primo componente e spunta "Sei tu": da quando esiste almeno un componente, i picker (import Excel, salvadanai condivisi) non offrono più una card/opzione "Io" di default
2. Il componente marcato "Sei tu" (`is_owner`) diventa l'unica fonte per il reddito del titolare: la sezione "Il tuo reddito" in Account si nasconde e rimanda a lui, evitando di contarlo due volte in `aggregateExpectedIncome`
3. All'import Excel, seleziona il membro che ha fatto le spese
4. Transazioni mostrano badge colorato con il nome
5. `transactions.member_id FK family_members(id) ON DELETE SET NULL` — `NULL` resta valido per le transazioni storiche/degli utenti senza componenti, ma non è più selezionabile esplicitamente una volta aggiunto almeno un componente

---

## Modalità smanettone (`power_user`)

- `profiles.power_user boolean` (migration 019, default false)
- Toggle in Account con `useTransition` (optimistic update)
- Quando `true`: hamburger con "Regole" in Transazioni + bottone "Regole" desktop
- Quando `false`: solo ✏️ per modifica categorie (sempre visibile)

---

## Funzioni di calcolo (`lib/calculations.ts`)

| Funzione | Descrizione |
|----------|-------------|
| `formatEuro(n)` | Formatta numero in stringa EUR italiana |
| `calculateFinancialScore(income, expenses)` | Score 🔴→🟢 basato su ratio |
| `calculateMacroBreakdown(transactions)` | Breakdown per macro-categorie (8 slot) |
| `calculateCategoryBreakdown(transactions)` | Breakdown per categoria esatta |
| `estimateGoalCompletion(goal, monthlySavings)` | Data stimata raggiungimento obiettivo |
| `getCategoryMacroKey(categoryName)` | Mappa nome categoria → MacroKey |
| `monthsPerCycle`, `recurringMonthlyEquivalent`, `txMatchesKeywords` | Helper condivisi per voci ricorrenti |
| `projectSinkingFund`, `aggregateSinkingFunds` | Calcolo Accantonamenti |
| `calculateDailyBalanceProjection`, `evaluateBalanceHealth` | Saldo progressivo giornaliero |
| `currentCycleDueDate`, `findOverdueRecurring` | Rilevamento spese scadute non pagate |
| `suggestMonthlySavings` | Suggerimento risparmio mensile |
| `normalizeMonthlyIncome`, `aggregateExpectedIncome`, `hasIncomeInfo` | Anagrafica reddito → reddito atteso mensile del nucleo |
| `classifyCategoryMonths` | Tab Budget: classifica i mesi di spesa di una categoria come "normali"/"speciali" (scostamento >50% dalla media) e calcola la media sui soli mesi normali |
| `computeDebtProgress` | Tab Rate: mesi totali/rimanenti, data di fine e importo pagato/residuo di una rata, dati importo totale + rata mensile + data di inizio |
| `isTransferCategory` (+ `TRANSFER_CATEGORY_NAMES`) | Trasferimenti interni (`spostamenti`/`salvadanaio`) da escludere da entrate/spese/breakdown — usata da dashboard, month-report e hero card. "Accantonamenti" volutamente escluso dall'insieme: conta come spesa reale |

> Nota storica: `calculateProjectedBalance` e `calculateTrendData`, citate in versioni precedenti di questa doc, non esistono più nel codice — probabilmente rimosse in un refactor senza aggiornare CLAUDE.md.

---

## Logica piani utente

```
free      → max 1 obiettivo, max 3 import Excel/mese, Smart bloccato
premium   → obiettivi illimitati, import illimitati, Smart completo
founder   → tutto premium (l'admin lo decidono ADMIN_EMAILS nel codice e app_admins nel database, migration 045)
```

La colonna `plan` è blindata da trigger (migration 016): solo service role può modificarla.

---

## Migrazioni SQL

Applica con `supabase db push` (dopo `supabase login` e `supabase link`).

| File | Contenuto |
|------|-----------|
| `001_profiles.sql` | Tabella `profiles`, RLS, trigger auto-creazione |
| `002_finance.sql` | `categories`, `transactions`, `goals`, `category_rules` |
| `003_balance.sql` | Campo `balance` su `profiles` (rimosso con 015) |
| `004_payperiod.sql` | Campo `pay_day` su `profiles` |
| `005_piggy.sql` | Campo `piggy_balance` su `profiles` |
| `006_new_categories.sql` | Categorie di sistema aggiuntive |
| `007_display_rules.sql` | Tabella `display_rules` |
| `008_smart_budget.sql` | Tabella `budget_items` (tab Previsioni) |
| `009_recurring_expenses.sql` | Tabella `recurring_expenses` |
| `010_recurring_keywords.sql` | Campo `match_keywords` su `recurring_expenses` |
| `011_recurring_strategy.sql` | Campo `matching_strategy` su `recurring_expenses` |
| `012_coupon_codes.sql` | Tabella `coupon_codes` per upgrade via coupon |
| `013_excel_upload_log.sql` | Tabella `excel_uploads` (rate limit import free) |
| `0135_smart_wizard_fields.sql` | Campo `due_day`, tipologia estesa con `'entrata'` — rinominata da `013_...` (collideva col numero di `013_excel_upload_log.sql`, impediva a `supabase migration list`/`db push` di tracciarla) |
| `014_recurring_extras.sql` | Campi `due_month`, `secondary_name` su `recurring_expenses` |
| `015_drop_balance.sql` | Rimozione campo `balance` da `profiles` |
| `016_lock_plan_column.sql` | Trigger anti-autopromozion piano |
| `017_recurring_sinking_fund.sql` | Campi `next_due_date`, `saving_start_date` (accantonamenti) |
| `018_family_members.sql` | Tabella `family_members`; `member_id` su `transactions` |
| `019_power_user.sql` | Campo `power_user boolean` su `profiles` |
| `020_feedback.sql` | Tabella `feedback_messages` con RLS utente↔founder |
| `021_subscription_id.sql` | Campo `lemon_squeezy_subscription_id` su `profiles` (annullamento abbonamento) |
| `022_saldo_progressivo.sql` | `period_starting_balance`/`_date` su `profiles`; `last_paid_date`/`payment_status` su `recurring_expenses`; tabella `payment_confirmations` |
| `023_member_income_and_categories.sql` | Campi anagrafica reddito su `family_members` e `profiles`; categorie di sistema `Hobby` 🎮 e `Accantonamenti` 🏦 |
| `024_import_logs.sql` | Tabella `import_logs` (hash file Excel, anti-duplicati livello 1) |
| `025_demo_mode.sql` | Funzione `reseed_demo()` + `demo_user_id()`; trigger `block_demo_writes` sulle tabelle dati (sessione demo in sola lettura) |
| `026_savings_pots.sql` | `savings_pots` / `savings_pot_members` / `savings_transactions`; trigger `sync_piggy_balance` + `apply_savings_transaction`; migrazione del `piggy_balance` esistente in un pot "Salvadanaio" |
| `027_goals_wizard.sql` | `goals.savings_pot_id` / `monthly_contribution`; tabella `goal_contributions` + trigger `apply_goal_contribution` |
| `028_admin_notifications.sql` | `admin_notifications` + `notification_dismissals` + 3 notifiche di default |
| `029_demo_savings_seed.sql` | `reseed_demo()` aggiornata: 2 salvadanai demo + goal collegato |
| `030_family_member_owner.sql` | `family_members.is_owner` + unique index parziale (max 1 proprietario per utente) |
| `031_variable_expense_categories.sql` | Tabella `variable_expense_categories` — **legacy**, sostituita da `category_budgets` (migration 032), non più referenziata dal codice |
| `032_category_budgets.sql` | Tabelle `category_budgets` (budget mensile manuale per categoria) e `category_budget_notes` (annotazione mesi "speciali") — tab Smart → Budget |
| `033_recurring_debt_fields.sql` | Campi `debt_type`, `debt_total_amount`, `debt_start_date` su `recurring_expenses` — tab Smart → Rate |
| `034_recurring_savings_pot.sql` | Campo `savings_pot_id` (FK `savings_pots`, on delete set null) su `recurring_expenses` — salvadanaio collegato a un accantonamento, tab Smart → Accantonamenti |
| `041_emergenza.sql` | Campo `saving_offset` (default 0) su `recurring_expenses` — già da parte all'inizio del piano, scritto solo dall'Emergenza |
| `042_obiettivi_salvadanai.sql` | Trigger `sync_goal_from_pot`: gli obiettivi collegati e allineati seguono il saldo del salvadanaio. Nessun dato modificato |
| `043_demo_obiettivi_salvadanai.sql` | Solo demo: `reseed_demo_salvadanai()`, ogni obiettivo col suo salvadanaio e accantonamenti nel salvadanaio "Accantonamenti" |
| `050_campanella_pulita.sql` | Spegne (`is_active = false`) le due notifiche della campanella superate (formati Excel, "sezione Smart"). Nessun dato cancellato. Rollback: `supabase/rollback/050_campanella_pulita_down.sql` |
| `051_demo_coerente.sql` | Solo demo: `reseed_demo()` sui periodi di paga, mai date future, con conto, auto e salvadanai in pari; `reseed_demo_salvadanai()` vuota. Applicata il 2026-11-13 |
| `052_email_del_lunedi.sql` | `profiles.email_weekly` / `email_monthly` (default true) e tabella `email_sends` (un invio per utente, tipo e periodo). Rollback: `supabase/rollback/052_email_del_lunedi_down.sql` |
| `053_notifiche_push.sql` | Tabella `push_subscriptions` (dispositivi con le notifiche accese, solo server) e `email_sends.kind` anche `push_weekly`. Applicata il 2026-11-21. Rollback: `supabase/rollback/053_notifiche_push_down.sql` |

---

## Pattern architetturali

### Server → Client data flow
```
page.tsx (Server Component)
  → supabase.from("table").select(...)  // fetch server-side
  → <ClientComponent data={...} />      // passa come props
    → useEffect + createClient()         // fetch aggiuntivi client-side
```

### RLS (Row Level Security)
Ogni tabella ha policy `using (user_id = auth.uid())`.
Categorie di sistema: `user_id IS NULL`, policy `user_id = auth.uid() OR user_id IS NULL`.
`feedback_messages`: utenti vedono i propri; founder vede tutto e inserisce risposte.

### Frequenze budget — normalizzazione a mensile
```
mensile      → ×1
settimanale  → ×(52/12) ≈ ×4.33
annuale      → ÷12
bimestrale   → ÷2
trimestrale  → ÷3
semestrale   → ÷6
personalizzata → ×(30/custom_days)
una_tantum   → 0
```

---

## PWA

- `public/manifest.json` — nome, icone, theme color
- `public/sw.js` — service worker (cache statica)
- `app/layout.tsx` — `<link rel="manifest">` e meta tag PWA
- Icone: `public/icons/icon-*.png` (192×192, 512×512)

---

## Auth

- Login e Sign-up sono **Server Components**: se già loggato → redirect a `/dashboard`
- Account duplicato: rilevato via `data.user.identities?.length === 0`
- Google OAuth: bypassa verifica email

### Flusso nuovo utente
1. Sign-up → (welcome email via `/api/auth/welcome`) → `/onboarding`
2. Onboarding (3 step) → `/dashboard?tour=1`
3. Dashboard: tour parte automaticamente (primo accesso)

---

## Convenzioni codice

- Nessun state management globale — solo `useState` / `useEffect` locali
- Componenti client: `"use client"` in cima, fetch con `createClient()` da `@/lib/supabase/client`
- Componenti server: `createClient()` da `@/lib/supabase/server`, dati passati come props
- Formattazione valute: sempre `formatEuro(n)` (locale `it-IT`, EUR)
- Date: formato ISO `YYYY-MM-DD` nel DB, `toLocaleDateString("it-IT")` in UI
- Errori: `toast.error(...)` via Sonner, mai `alert()` nativi
- Loading states: `animate-pulse` + testo "Caricamento…"
- Empty states: emoji grande + testo descrittivo centrato
- `<PageTour path="..." />` va incluso in ogni pagina (server: wrap in `<Suspense>`)
