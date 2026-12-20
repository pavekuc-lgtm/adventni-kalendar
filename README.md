# adventni-kalendar

Rodinný adventně-novoroční kalendář na celý prosinec 2026. Každý den se dá otevřít jedno okénko:
děti v něm najdou částku v Kč (celkem 3 000 Kč za měsíc), Dana milé přání.
Každé dítě má navíc jeden zlatý peníz 2×: když na něj klepne před otevřením okénka,
výhra v tom okénku se zdvojnásobí. Jde použít jen jednou za měsíc.
Dana má místo peníze kolo štěstí: jednou za měsíc si vytočí jednu z činností, které jí rodina daruje.
Texty na kole jsou jen v databázi (tabulka `wheel_items`), ne v tomhle repozitáři.
Děti po otevření okénka 24 hrají vánoční automat. Jak dopadne, je jen v databázi (tabulka `bonus_steps`).
Dana po otevření okénka 24 skládá obrázek z 16 dílků. Obrázek a text po složení jsou jen v databázi (tabulka `dana_puzzle`).

Stejná technika jako Lunch coach: čisté HTML, CSS a JavaScript, data a přihlášení v Supabase, web na Netlify.

## Soubory

- `index.html`: co je na stránce
- `style.css`: jak to vypadá (tři vzhledy podle počasí v Praze: standardní, mráz, sněžení)
- `app.js`: kreslení kalendáře a otevírání okének
- `effects.js`: počasí, padající sníh, znělka, konfety
- `db.js`: spojení se Supabase
- `supabase/schema.sql`: tabulky, losování částek a funkce, přes které stránka s databází mluví

## Jak je to chráněné

Stránka nemůže číst tabulky přímo. Ptá se jen přes funkce v databázi, které ověří, kdo je přihlášený
a jaký je den (pražský čas, ne čas na iPadu). Částky a přání se proto nedají vyčíst dopředu.

Osobní údaje (e-maily rodiny, přání pro Danu) do tohoto veřejného repa nepatří. Jsou v soukromém
souboru `nastaveni-rodiny.sql`, který se spouští jen v Supabase.

## Nastavení

1. Supabase → SQL Editor → spustit `supabase/schema.sql`.
2. Supabase → SQL Editor → spustit soukromý `nastaveni-rodiny.sql` (rodina, přání, sváteční dny, losování).
3. Supabase → Authentication → URL Configuration: Site URL a Redirect URLs = adresa webu na Netlify.
4. Netlify → Add new project → Import an existing project → GitHub → `adventni-kalendar` → Deploy
   (bez build příkazu, publish directory prázdné).

## Testování

Pavel má roli tester: tlačítko 🛠 vpravo dole umí předstírat jiné datum, přepnout vzhled,
zavřít jeho okénka a přehrát finále. Týká se to jen jeho účtu.
