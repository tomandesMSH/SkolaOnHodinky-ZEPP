# SkolaOnHodinky

Mini-aplikace pro Zepp OS (API 3.0, Zeus CLI), která na hodinkách ukazuje **živý rozvrh ze
[Škola OnLine](https://www.skolaonline.cz)** – včetně suplování, zrušených hodin a školních akcí.

- **Teď:** právě probíhající hodina – předmět, učebna, vyučující a za kolik minut končí.
- **Další:** následující hodina a za kolik minut začíná (po vyučování ukáže první hodinu dalšího dne, např. *Zítra v 8:00*).
- **Dnešní rozvrh:** seznam všech dnešních hodin. Změny jsou barevně zvýrazněné:
  oranžová = **suplování**, červená = **odpadá** (přeškrtnuto), modrá = **školní akce**, žlutá = jiná změna.
  Hlavička ukazuje počet změn, např. *3 změny v rozvrhu*.
- **Detail hodiny:** klepnutím na hodinu – celé jméno předmětu, učebna, vyučující, popis změny
  a u suplování i to, co mělo být původně.
- **Offline:** poslední rozvrh (tento a příští týden) je uložený v hodinkách a zobrazí se i bez telefonu.
- **Kulaté i čtvercové displeje.** Celé UI (hodinky i nastavení v telefonu) je česky.

Interaktivní ukázka: <https://tomandes.eu/SkolaOnHodinky-ZEPP/> (zdroj v `docs/index.html`).

```
app.js              Vstupní bod aplikace (zml BaseApp)
page/index.js       Hlavní obrazovka: teď, další, dnešní rozvrh, stav, Obnovit
page/lesson.js      Detail hodiny
utils/ui.js         Společný layout pro kulaté i čtvercové displeje, barvy změn
shared/sol.js       Škola OnLine API: přihlášení, tokeny, převod rozvrhu na malý payload (čisté funkce)
shared/schedule.js  Logika hodinek: aktuální/další hodina, odpočty, české popisky (čisté funkce)
app-side/index.js   Side Service (v aplikaci Zepp v telefonu): přihlášení, obnova tokenu, stahování
setting/index.js    Settings App (v aplikaci Zepp v telefonu): přihlášení, výběr žáka, stav
tests/              Unit testy pro shared/*
tools/make-icon.mjs Generátor ikony (assets/common.{r,s}/icon.png)
docs/index.html     GitHub Pages: interaktivní náhled pro kulaté i čtvercové hodinky
```

## Jak to funguje

```
Settings App (telefon)  ──settingsStorage──▶  Side Service (telefon)  ──BLE──▶  Device App (hodinky)
 jméno + heslo (1×)                            OAuth token → /v1/timeTable       teď / další / dnes
                                               malý JSON payload                 cache v LocalStorage
```

### Zdroj dat

Škola OnLine nemá veřejné API ani export do kalendáře (iCal). Aplikace proto používá **stejné REST API
jako oficiální mobilní aplikace Škola OnLine** (SOL API 1.0 od BAKALÁŘI software s.r.o., specifikace
[swagger.json](https://aplikace.skolaonline.cz/solapi/swagger/v1/swagger.json), komunitní dokumentace
[Libre-SkolaOnline/API-docs](https://github.com/Libre-SkolaOnline/API-docs)):

| Endpoint | K čemu |
| --- | --- |
| `POST /solapi/api/connect/token` | Přihlášení (OAuth2 `password`) a obnova tokenu (`refresh_token`) |
| `GET /solapi/api/v1/user` | Kdo je přihlášený; u rodičovského účtu seznam dětí |
| `GET /solapi/api/v1/timeTable?StudentId=…&DateFrom=…&DateTo=…` | Rozvrh od pondělí tohoto týdne do neděle příštího |

Typ hodiny určuje `hourType.id`:

| `hourType.id` | Na hodinkách |
| --- | --- |
| `ROZVRH` | běžná hodina |
| `SUPLOVANI` | **Suplování** (oranžově) – náhradní hodina |
| `SUPLOVANA` | původní hodina; pokud je na stejném čase náhrada, zahodí se a uloží se k náhradě jako *Původně*. Bez náhrady = **Odpadá** (červeně) |
| `SKOLNI_AKCE` | **Akce** (modře), název z `title` |
| jiný | **Změna** (žlutě) |

Hodina se navíc označí jako *Odpadá*, když popis změny obsahuje „odpadá“, „zrušeno“, „nekoná“ nebo „volno“.

### Přihlášení a tokeny (heslo se neukládá)

1. V nastavení v telefonu zadáte uživatelské jméno a pak heslo.
2. Nastavení zapíše `{ jméno, heslo }` do klíče `login` v `settingsStorage`.
3. Side Service ho **okamžitě smaže** a pošle na `connect/token`. Uloží jen `access_token`,
   `refresh_token` a čas vypršení (klíč `auth`).
4. Před každým stažením rozvrhu se access token podle potřeby obnoví refresh tokenem; při `401`
   se obnoví ještě jednou a požadavek zopakuje.
5. Když server odmítne i refresh token, aplikace se odhlásí a hodinky i nastavení řeknou
   *Přihlášení vypršelo. Přihlaste se znovu v telefonu.*

Side Service komunikuje **jen** s `aplikace.skolaonline.cz`. Tokeny se nikdy neposílají do hodinek
ani nelogují. *Odhlásit* v nastavení smaže tokeny z telefonu.

### Payload do hodinek

Side Service posílá jen to, co hodinky potřebují (zhruba 3–6 kB na dva týdny):

```json
{ "ok": true, "v": 1, "who": "Matěj Novák (VII.C)", "fetchedAt": 1797836400000,
  "days": [{ "d": "2026-12-21", "l": [
    { "s": "08:55", "e": "09:40", "n": "Matematika", "a": "M", "r": "204", "R": "Učebna 204",
      "t": "Marta Chludilová", "c": "2.", "k": 1, "x": "Suplování předmětu", "o": "Matematika · Petr Svoboda" }
  ] }] }
```

`k`: 0 běžná, 1 suplování, 2 odpadá, 3 akce, 4 jiná změna. Tituly vyučujících (Mgr., Ing., Ph.D. …) se odstraňují.

## Instalace

### 1. Požadavky

- Node.js 18+ a Zeus CLI: `npm i -g @zeppos/zeus-cli`
- Hodinky se Zepp OS 3.0 nebo novějším spárované s aplikací Zepp, případně Zepp OS Simulator.
- Vývojářský účet Zepp (<https://console.zepp.com>) pro instalaci do skutečných hodinek.

### 2. Závislosti a App ID

```sh
npm install
```

`app.json` obsahuje `"appId": 1094817` (neregistrované). Pokud chcete vlastní, vytvořte mini program
v [Zepp Open Platform](https://console.zepp.com) a jeho ID dejte do `app.json` → `app.appId`.

### 3. Spuštění

```sh
zeus dev        # Simulator (nejdřív spusťte Zepp OS Simulator)
zeus preview    # Skutečné hodinky: přihlášení, pak naskenujte QR kód v aplikaci Zepp (Profil → hodinky → Vývojářský režim)
zeus build      # Vytvoří dist/*.zab
```

### 4. Přihlášení v telefonu

V aplikaci Zepp otevřete nastavení mini aplikace (Profil → hodinky → Nastavení aplikací → **SkolaOnHodinky**):

1. **Uživatelské jméno** – stejné jako na skolaonline.cz.
2. **Heslo** – po potvrzení se hned přihlásí. Karta *Stav* ukáže *Přihlášeno* nebo chybu
   (např. *Špatné jméno nebo heslo.*).
3. **Rodičovský účet** s více dětmi: v kartě *Čí rozvrh zobrazit* vyberte dítě.

Pak otevřete **SkolaOnHodinky** na hodinkách. Rozvrh se stáhne při otevření, každých 30 minut,
dokud je obrazovka otevřená, potažením dolů nebo tlačítkem **Obnovit**.

> Pozn.: pole pro heslo v nastavení Zepp nemá skrývání znaků – při psaní je heslo vidět.
> Po potvrzení se už nikde nezobrazuje ani neukládá.

## Vývoj

```sh
npm test        # Unit testy: převod rozvrhu, suplování/odpadá, tokeny, rodič/žák, odpočty a české popisky
npm run icon    # Přegeneruje assets/common.{r,s}/icon.png
```

**`@zeppos/zml` je záměrně zamčené na `0.0.43`** (stejně jako v GitHubProfile-ZEPP): verze 0.0.50
obsahuje class field `set`, který starší kompilátor QuickJS na některých hodinkách (např. Amazfit Bip 6)
při `zeus preview` odmítne.

Layout se počítá z `getDeviceInfo()` (skutečné pixely, návrh pro 480 px) a `SCREEN_SHAPE_ROUND`;
na kulatých displejích je obsah v užším sloupci a začíná níž.

## Omezení a podmínky užívání

- **Neoficiální aplikace.** Není od BAKALÁŘI software s.r.o. ani s ní nijak spojená. Používá
  neveřejné API mobilní aplikace, které se může kdykoli bez ohlášení změnit nebo zablokovat.
  Parser je proto tolerantní: neznámá pole přeskočí a hodinky dál ukazují poslední uložený rozvrh.
- Všeobecné obchodní podmínky Škola OnLine (verze 2023-10-01) jsou smlouvou mezi poskytovatelem
  a školou. Nezakazují žákům a rodičům používat aplikace třetích stran ani API; ukládají jen
  nesdílet přihlašovací údaje s neoprávněnými osobami. Aplikace je určená **pro osobní použití
  s vlastním účtem**, stahuje data jen na vyžádání z hodinek (ne na pozadí) a heslo neukládá.
- Hodinky musí stažení spustit samy (pravidlo Zepp OS). Změna nastavení se projeví při dalším
  otevření aplikace nebo po *Obnovit*.
- Ověřeno proti specifikaci API a reálným odpovědím z jiných open-source projektů;
  autor neměl k dispozici účet s každým typem změny (např. přesunutá hodina se zobrazí jako *Změna*).
