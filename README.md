<p align="center">
  <img src="apps/webos/app/largeIcon.png" width="110" alt="Icona di VIPTV">
</p>

<h1 align="center">VIPTV WebOS</h1>

<p align="center">
  Player IPTV per <b>TV LG webOS 4.0 e successivi</b>, pensato per il telecomando.<br>
  Playlist <b>Xtream Codes</b> e <b>M3U/M3U8</b>, guida TV, Replay, film e serie con «Continua a guardare».
</p>

<p align="center">
  <img alt="Versione 1.0" src="https://img.shields.io/badge/versione-1.0-1fb5a3">
  <img alt="webOS 4.0+" src="https://img.shields.io/badge/webOS-4.0%2B-3b3d41">
  <img alt="JavaScript ES5" src="https://img.shields.io/badge/JavaScript-ES5%20%C2%B7%20Chromium%2053-f4efe3">
  <img alt="Lingue" src="https://img.shields.io/badge/lingue-8-6a4c93">
  <a href="LICENSE"><img alt="Licenza MIT" src="https://img.shields.io/badge/licenza-MIT-2ea44f"></a>
</p>

<p align="center">
  <img src="docs/screenshots/home.jpg" alt="Schermata Home" width="100%">
</p>

> [!IMPORTANT]
> VIPTV **non fornisce canali, liste né abbonamenti**. È solo un lettore: usalo con sorgenti e contenuti che hai il diritto di vedere.

## Screenshot

| TV in diretta | Guida TV |
|---|---|
| ![TV in diretta: categorie, canali, anteprima e programmi](docs/screenshots/live.jpg) | ![Guida TV](docs/screenshots/guide.jpg) |
| **Film** | **Scheda del film** |
| ![Griglia dei film](docs/screenshots/movies.jpg) | ![Scheda di un film](docs/screenshots/movie-detail.jpg) |
| **Serie** | **Pagina della serie** |
| ![Griglia delle serie](docs/screenshots/series.jpg) | ![Pagina della serie con stagioni ed episodi](docs/screenshots/series-detail.jpg) |
| **Player: canale in diretta** | **Player: film** |
| ![Player di un canale con guida in onda / a seguire](docs/screenshots/player-live.jpg) | ![Player di un film](docs/screenshots/player-vod.jpg) |
| **Primo avvio** | **Impostazioni** |
| ![Schermata di benvenuto](docs/screenshots/welcome.jpg) | ![Impostazioni](docs/screenshots/settings.jpg) |

**Temi e colori d'accento** (nove temi, otto accenti, scelti in modo indipendente):

![Quattro combinazioni di tema e accento](docs/screenshots/themes.jpg)

<sub>Canali, programmi, titoli e immagini degli screenshot sono inventati e generati per la documentazione.</sub>

## Funzioni principali

- **Home a tessere**: TV in diretta, Film, Serie TV, Continua a guardare, Guida TV; data, ora, meteo facoltativo e scadenza dell'abbonamento.
- **TV in diretta** su tre colonne: categorie, canali, anteprima video con guida «in onda / a seguire». Zapping con CH± e numero del canale.
- **Guida TV** (EPG) da Xtream o XMLTV, letta in streaming anche per file molto grandi; scheda del programma con «Guarda in replay».
- **Replay** (catch-up Xtream) per i canali con archivio.
- **Film e serie** con ricerca in tutta la sezione, pagina della serie con stagioni ed episodi, «Riprendi da…», episodio successivo automatico, segni **VISTO**.
- **Preferiti** e **ordine personalizzato** di categorie, canali e titoli con i tasti colorati.
- **Player** con tracce audio, sottotitoli (anche SRT/WebVTT esterni), formato immagine, timer di spegnimento, riconnessione automatica; MPEG-TS tramite mpegts.js e HLS nativo.
- **Profili familiari**, **controllo genitori** con PIN, **credenziali cifrate** (AES-256-GCM) facoltative, backup sul TV.
- **Sincronizzazione** facoltativa di «Continua a guardare» e VISTO tra più TV (anche con VIPTV AndroidTV) tramite un proprio progetto **Supabase**.
- **8 lingue**: italiano, inglese, spagnolo, tedesco, francese, olandese, arabo, albanese.
- Nessuna pubblicità, nessuna telemetria, nessun servizio cloud obbligatorio.

## Compatibilità

| | |
|---|---|
| Sistema | webOS **4.0** (TV 2018) e successivi. Provato su un TV webOS 6; avvio verificato su LG OLED55C8PLA (webOS 4.4). |
| Motore | Chromium 53: tutto il JavaScript è ES5 e il CSS evita le funzioni più recenti. `tests/compat-check.js` lo verifica. |
| Risoluzione | Interfaccia a 1920×1080 (il massimo per le app web LG); il video usa il decoder hardware, fino al 4K. |

## Installazione sul TV

Serve la **Developer Mode** attiva sul TV (app «Developer Mode» dal LG Content Store) e la [CLI di webOS](https://webostv.developer.lge.com/develop/tools/cli-installation):

```sh
npm install -g @webos-tools/cli
ares-setup-device                        # aggiungi il TV (IP e passphrase della Developer Mode)

ares-package apps/webos/app -o dist      # crea dist/com.viptv.app_1.0.0_all.ipk
ares-install -d NOME_TV dist/com.viptv.app_1.0.0_all.ipk
ares-launch  -d NOME_TV com.viptv.app
```

Il pacchetto IPK viene creato anche automaticamente da GitHub Actions a ogni push (scheda **Actions** › ultima esecuzione › *Artifacts*).

## Telecomando

| Tasto | Funzione |
|---|---|
| Frecce, OK, INDIETRO | Navigazione |
| 🔴 ROSSO | Sposta categoria, canale o titolo (frecce per muovere, OK per confermare) |
| 🟢 VERDE | Aggiungi / togli dai preferiti |
| 🟡 GIALLO | Replay del canale selezionato |
| 🔵 BLU | Rimuovi da «Continua a guardare» |
| CH+ / CH− | Pagina successiva/precedente; nel player, canale successivo/precedente |
| 0–9 | Numero del canale; nel player di un film, salto allo 0–90% |

L'elenco completo, insieme al puntatore Magic Remote, è nella [guida dettagliata](docs/GUIDA.md#telecomando).

## Sincronizzazione tra dispositivi (facoltativa)

1. Crea un progetto gratuito su [Supabase](https://supabase.com) ed esegui [`supabase/viptv_sync.sql`](supabase/viptv_sync.sql) nello SQL Editor.
2. Sul TV: **Impostazioni › Sincronizzazione › Collega Supabase**, con indirizzo del progetto e chiave *publishable* (mai la *secret*).
3. Accedi con email e password; ripeti sugli altri TV con lo stesso account.

Sul server finisce solo un hash della playlist: indirizzo e credenziali del provider restano sul TV. Dettagli nella [guida](docs/GUIDA.md#sincronizzazione-tra-dispositivi-supabase).

## Struttura del progetto

```
apps/webos/app/        l'app webOS (appinfo.json, index.html, css/, js/, img/, fonts/)
  js/api.js            client Xtream e M3U, parser M3U incrementale, Replay
  js/guide.js          parser XMLTV incrementale ed EPG
  js/player.js         motore di riproduzione (formati, riconnessione, statistiche)
  js/store.js          persistenza, credenziali cifrate, backup
  js/sync.js           sincronizzazione Supabase
  js/views/            schermate (home, live, catalog, series, guide, settings, …)
  js/lang/             traduzioni
  js/vendor/           mpegts.js (build ES5)
supabase/              script SQL per la sincronizzazione
tests/                 test unitari, di compatibilità ed end-to-end
tools/mpegts/          script per ricostruire mpegts.js in ES5
docs/                  guida completa e screenshot
```

## Test

```sh
npm i --no-save acorn
node tests/core.test.js          # 50 test unitari
node tests/compat-check.js       # compatibilità webOS 4 / Chromium 53
pip install -r tests/requirements.txt && playwright install chromium
python tests/e2e_test.py         # 31 controlli end-to-end con telecomando simulato (richiede ffmpeg)
python tests/ui_test.py          # 18 controlli dell'interfaccia
python tests/supabase_test.py    # 9 controlli dello script SQL su PostgreSQL
```

Gli esiti sono in [`TEST_REPORT.md`](TEST_REPORT.md); le novità in [`CHANGELOG.md`](CHANGELOG.md).

## Documentazione

La [**guida completa**](docs/GUIDA.md) descrive ogni funzione: primo avvio, telecomando, player, EPG, sicurezza e privacy, sincronizzazione, backup e struttura dei file.

## Componenti di terze parti

- [mpegts.js](https://github.com/xqq/mpegts.js) 1.8.2, licenza Apache 2.0 ([`LICENSE-mpegts.txt`](apps/webos/app/js/vendor/LICENSE-mpegts.txt)), ricompilato in ES5.
- Font **Crimson Text**, SIL Open Font License ([`OFL-CrimsonText.txt`](apps/webos/app/fonts/OFL-CrimsonText.txt)).

## Licenza

Rilasciato con licenza [MIT](LICENSE). I componenti di terze parti, cioè mpegts.js (Apache 2.0) e il font Crimson Text (SIL OFL), mantengono le loro licenze.

---

<p align="center"><sub>VIPTV WebOS 1.0 · <i>Powered by Pane&amp;Vì</i> · esiste anche <b>VIPTV AndroidTV</b>, con la stessa interfaccia</sub></p>
