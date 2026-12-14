# VIPTV WebOS 1.0 — rapporto di collaudo

App ID `com.viptv.app`, versione 1.0 (`1.0.0`), risoluzione dichiarata 1920×1080.

## Esito

| Suite | Comando | Esito |
|---|---|---|
| Sintassi | `node --check` su ogni file JS | PASS |
| Compatibilità webOS 4.0 (Chromium 53) | `node tests/compat-check.js` | PASS: parsing ES5 rigoroso (acorn), Content-Security-Policy con `file:` accanto a `'self'` (altrimenti schermo nero su webOS 4), `iconColor` uguale allo sfondo dell'icona (niente riquadro colorato nel menu di webOS 4), nessuna API/proprietà CSS successiva a Chromium 53, versione di `boot.js` uguale a `appinfo.json` |
| Unità | `node tests/core.test.js` | 50/50 PASS |
| End-to-end | `python tests/e2e_test.py` | 31/31 PASS: Chromium headless, telecomando simulato, server Xtream/M3U/XMLTV finto, riproduzione reale di un clip WebM |
| Interfaccia | `python tests/ui_test.py` | 18/18 PASS: `<video>` pilotato dal test (durata e posizione), server Xtream finto con serie da 2 e 12 stagioni |
| Database | `python tests/supabase_test.py` | 9/9 PASS: `supabase/viptv_sync.sql` su PostgreSQL 16 con ruoli e `auth.uid()` come in Supabase |

## Cosa coprono i test

- **Sincronizzazione (Supabase)**:
  - unione delle cronologie parte per parte (voce, posizione, VISTO, rimozione, cancellazione), indipendente dall'ordine e ripetibile;
  - progetto dalle Impostazioni (indirizzo abbreviato accettato, solo https, verifica di chiave e script prima del salvataggio) o da `config.js`, campi delle versioni precedenti scartati; accesso e token del dispositivo, ore sull'orologio del server (scarto di 100 s nel test unitario, 50 s nell'end-to-end), posizione vecchia arrivata in ritardo che non sovrascrive quella nuova, scaricamento incrementale, secondo dispositivo con lo stesso account, coda delle modifiche senza rete, uscita con revoca del solo token di quel dispositivo;
  - nel browser: senza progetto solo **Collega Supabase** (un modulo, chiave mancante o errata rifiutata, poi l'accesso si apre da solo); con il progetto **Accedi** e **Progetto Supabase**; password errata → **Crea account** / **Riprova** (l'email resta); dopo l'accesso solo **Account** e **Sincronizza ora**; invio entro pochi secondi dopo una pausa; uscita con conferma; account nuovo creato dall'accesso;
  - script SQL su PostgreSQL 16: posizione vecchia rifiutata, ora futura troncata, VISTO unito senza perdere il titolo, secondo TV con lo stesso account, dispositivo revocato rifiutato, accesso diretto alle tabelle negato, registrazione solo dopo l'accesso, canali in diretta non accettati, funzioni di collegamento della versione precedente rimosse. Verificato anche l'aggiornamento da uno script precedente già eseguito (tabelle e dati restano).

- **Funzioni allineate a VIPTV AndroidTV 1.0**: mosaico della Home; occhio della password; ricerca sopra le categorie; pagina della serie (intestazione, schede delle stagioni anche con 12 stagioni, schede degli episodi); barra di avanzamento con cursore (salto al rilascio, INDIETRO annulla); film e canale non decodificabili con messaggio e senza tentativi infiniti; prossimo episodio (90 s e 150 s, sopra la barra con i comandi aperti, mai su film, saghe e diretta); Continua a guardare (anteprima, film poi serie, conferma con BLU); VISTO su episodi e film; rotella del Magic Remote sulle stagioni e frecce degli episodi cliccabili; preferiti e cronologia «visti» nel backup.

- **Sorgenti**: parser M3U incrementale (`#EXTGRP` prima o dopo `#EXTINF`, voci senza gruppo localizzate), voci compatte con prefissi degli indirizzi condivisi e ripristino dalla cache, limite sulla memoria delle voci, client Xtream, righe ridotte ai campi usati, account scaduti o disattivati.
- **Rete**: coda delle richieste, limiti, redirect, indirizzo malformato distinto dalla regola HTTPS, pagine d'errore mai passate al parser.
- **Memoria e dati**:
  - credenziali (salvate, cifrate, solo sessione);
  - backup cifrati e in chiaro, validazione rigorosa;
  - copie sul TV;
  - cache delle categorie (le categorie grandi si aprono senza entrare in cache);
  - cache M3U solo con credenziali salvate.
- **Guida XMLTV**: solo i canali della playlist, descrizioni troncate, nessun nuovo download per 15 minuti dopo un errore.
- **Avvio con provider giù**: tentativi ripetuti con stato visibile, tentativo immediato all'evento `online`.
- **Aggiorna catalogo**: la playlist M3U viene riscaricata.
- **Numero canale**: solo numero proprio, anche in altre categorie.
- **Modifica playlist**: il profilo resta lo stesso.
- **Ricerca in Film**: risultati da tutte le categorie dalla terza lettera, tutte le parole cercate, il campo resta selezionato (tastiera aperta), OK porta al primo risultato.
- **Moduli**: OK passa al campo successivo e, dopo l'ultimo, al pulsante principale; un clic fuori dal riquadro lascia il campo. Barra in alto di Playlist con la sola Home.
- **Modalità spostamento** e **ordine compatto**: anche su permutazioni casuali.
- **Replay**:
  - finestra d'archivio;
  - URL `timeshift` nell'ora del server;
  - tasto VERDE e scheda programma nella Guida.
- **Canali TS in diretta**: uno stream MPEG-TS H.264/AAC inviato in tempo reale senza lunghezza (come `/live/…/N.ts` di Xtream). Con `video.src` Chromium resta in «Connessione…», lo stesso sintomo visto sul TV; con mpegts.js il video parte (320×180, sorgente `blob:`). HLS rifiutato → TS con MSE; il modo che ha funzionato viene provato per primo; formati permessi dall'account (`allowed_output_formats`); classificazione delle voci M3U e HLS ricavato dalle voci in formato Xtream. Canale H.265: il codec rifiutato da MSE viene riconosciuto subito (messaggio di `addSourceBuffer` o informazioni dello stream), si passa agli altri modi e alla fine compare un messaggio con il codec invece di riprovare all'infinito.
- **Player**:
  - anteprima presa dal player senza riconnessione;
  - zapping, numero canale;
  - formato immagine, timer di spegnimento, SRT → WebVTT;
  - riconnessione e ripresa.
- **Interfaccia**: benvenuto e lingue, controllo genitori, nove temi e accento (Verde acqua predefinito), firma «Powered by Pane&Ví» (font incorporato caricato, in basso a destra, mai coperta dai suggerimenti dei tasti), logo che cambia colore con tema e accento, focus mai perso, scala per altre finestre, ripristino completo, nessun errore JavaScript.

## Non verificato

- Prova su TV reale: LG OLED55C8PLA (webOS 4.4, Chrome 53), avvio fino alla schermata di benvenuto dopo la correzione del Content-Security-Policy (fatta e verificata sul TV dall'utente). Le altre funzioni sul TV restano da provare (elenco sotto).
- Il Replay è stato provato contro un server finto: formato degli URL `timeshift` e fuso orario vanno verificati con il proprio provider.
- Il formato immagine usa `object-fit`: va verificato che il piano video hardware del TV lo rispetti.
- Il passaggio del `<video>` dall'anteprima al player va verificato sul decoder hardware.
- IndexedDB (cache M3U) non è attivo nell'ambiente dei test unitari: la logica è provata con un sostituto, l'integrazione nel browser con la sessione end-to-end.
- Codec sul TV: quali codec accetta MSE (H.265, AC-3, E-AC-3) dipende dal modello; per i canali rifiutati serve che il provider dia l'HLS (`.m3u8`).
- Sincronizzazione con un progetto Supabase reale: provata con Auth e funzioni equivalenti sul server di test e con lo script SQL su PostgreSQL 16, non sul servizio Supabase. Da verificare: email di conferma di Supabase Auth, invio in background quando webOS sospende o chiude l'app (`visibilitychange`/`pagehide`: una richiesta partita in quel momento può non arrivare; in quel caso parte all'avvio successivo).
- mpegts.js sul TV: va verificato su webOS 4 (Chromium 53) e 6, con canali HD/FHD (la conversione gira sul thread principale) e con lo stream del proprio provider (download con `fetch`, CORS non applicato alle app installate: da confermare).
- Playlist M3U molto grandi: la memoria è stata misurata in Chromium desktop con una playlist sintetica di 315.000 voci (154 → 89 MiB); il limite reale del TV dipende dal modello.
- Tastiera virtuale di webOS: che si chiuda quando il campo perde il focus (comportamento previsto da webOS) va confermato sul TV.
- Le traduzioni in spagnolo, tedesco, francese, olandese, arabo e albanese non sono state riviste da madrelingua.
- **Da provare sul TV**:
  - installazione;
  - avvio su webOS 4.x e su una versione recente;
  - riproduzione Live (HLS e TS), VOD e Replay;
  - anteprima e passaggio al player;
  - EPG con l'XMLTV del proprio provider;
  - copie sul TV e ripristino;
  - sospensione/ripresa (tasto Home del telecomando);
  - timer di spegnimento fino alla chiusura.

## Output

```text
PASS webOS 4.0 / Chromium 53 compatibility (strict ES5 parse with acorn)
PASS Canonical URL identical to the URLSearchParams reference (without searchParams.sort)
PASS M3U: quoted commas, relative URLs, EXTGRP before or after EXTINF, stable IDs
PASS M3U incremental parsing equals whole parsing, HLS rejected, size limit, HTTP filter
PASS M3U compact entries: shared address prefixes, getters, cache round trip, limit on parsed memory
PASS M3U catalog separates live, movies and sorted episodes
PASS Server parsing accepts pasted get.php links and builds candidate URLs
PASS Tolerant validation keeps good rows and drops only invalid ones; only used fields are kept
PASS Xtream authentication rejects disabled and expired accounts
PASS Network queue: requests beyond the pool wait instead of failing; cancel by tag
PASS Network limits: size, timeout, HTTP status, redirect policy, 204
PASS Streaming download: XHR fallback and fetch reader deliver ordered chunks, limit enforced
PASS XMLTV incremental parser: offsets, entities, CDATA, window, names, no entity expansion
PASS Xtream EPG normalization decodes base64 titles and drops invalid ranges
PASS Remember mode: credentials in a separate key, never in state or backups; automatic start
PASS Vault mode: AES-GCM, unlock prompt at start, wrong passphrase rejected, no secret persisted
PASS Profile identity: same provider reuses its profile, another URL creates a new one, editing keeps it
PASS Fresh install: menu language from the TV, welcome screen pending, reconnection on, live history off
PASS Backup v2: plain and encrypted roundtrip, tamper detection, wrong passphrase
PASS Backup excludes PIN; import keeps local PIN, downgrades child roles without PIN, keeps remembered credentials
PASS Backup validation rejects unknown themes, accents and picture formats
PASS Local snapshots: max 3, listed newest first, restorable and removable
PASS Favorites keep metadata, can be reordered, quota errors roll back
PASS Resume and history writes are debounced and flushed
PASS Watched films and episodes and the Up next time: saved, kept in backups, validated, cleared with the history
PASS PIN hashing: WebCrypto and pure-JS fallback match PBKDF2-SHA256
PASS Player: resume position, no native controls, fallback after errors
PASS Player: retries the same live source twice after playback, then falls back; one owner at a time
PASS Player: paused VOD stays paused across suspend/resume; seek within bounds
PASS Player: offline does not consume retries; continuous reconnect is opt-in with capped backoff
PASS Player: the full player takes over the running preview (same <video>, unmuted, new callbacks); stalled is not buffering
PASS Core helpers: debounce.flush keeps its arguments; TMDB posters use the 342 px rendition; image names with spaces
PASS Health summary: observed time, pause excluded, interruptions recovered
PASS App cache: LRU by count and by estimated bytes; an oversized category is shown without being cached
PASS App categories: user order applied, Favorites first and fixed, M3U entries without group localized
PASS Parental: chosen categories (kind-scoped) or everything; PIN lock after 5 errors
PASS Zapping skips protected channels and wraps around; channel number by own number only, across categories
PASS Candidates: provider URLs first, direct_source last, duplicates removed
PASS Live: allowed output formats respected, MPEG-TS through MSE first, M3U sources, the way that worked comes first
PASS Player: codecs described and those MSE refuses detected (H.265, Dolby audio)
PASS Compact custom order: only the prefix that differs from the provider order is stored
PASS Favorites: complete reorder from move mode
PASS Replay: archive window, timeshift URLs in server time (offset or provider start), not for M3U
PASS M3U: parsed playlist cached only for remembered credentials; Refresh downloads again
PASS XMLTV: only the playlist channels are kept (by id or display-name); a failed download is not retried for 15 minutes
PASS History: live channels are capped at 20 and never push movies out
PASS Translations: same keys in Italian and English, every key used by the interface exists
PASS Translations: ES, DE, FR, NL, AR, SQ cover every English key with the same placeholders and plural forms
PASS Sync merge: newest change wins, removals and Clear history are kept, order-independent, idempotent
PASS Sync store: snapshot with the time of every change, merged history applied (channels kept)
PASS Sync with Supabase: project from Settings (or config.js) checked before saving, account and device token, server clock, part-by-part merge on the server, incremental pull, second device with the same account, offline queue
TOTAL 50 tests passed
PASS First launch: welcome screen in English, reconnection on, live history off, eight languages
PASS Welcome: language picker (ES, AR, IT) re-renders in place, BACK skips to Home and is remembered
PASS Playlists: top bar with Home only; form fields: OK goes to the next field, a pointer click outside leaves the field
PASS Guided Xtream setup from a pasted get.php link, HTTP warning dialog, connected Home with expiry
PASS Remembered credentials: automatic connection after restart
PASS Start with the provider down: retries with a visible state, immediate retry when the network comes back
PASS Movies: tolerant categories, grid paging with CH±, green favorite, move mode (RED, arrows, BACK cancels, OK saves a compact order), reduced top bar
PASS Movie detail with plot, playback in the player (no native controls), BACK hides OSD then closes
PASS Resume offered from the saved position
PASS Parental control: chosen categories hidden, PIN asked in an in-app dialog, wrong PIN refused
PASS Search in Movies: results from the 3rd letter across all categories, every word matched, field keeps the focus, OK opens the results
PASS Series: seasons and episodes, episode playback, next-episode countdown cancelled with BACK
PASS Live TV: categories, channels, decoded EPG now/next, position kept between visits, reduced top bar
PASS Live move mode: RED, arrows, OK saves only the moved channel; BACK cancels without leaving the view
PASS Replay (GREEN): past programmes of a channel with archive, timeshift URL in server time, seekable player
PASS Guide: programme card (time, description), watch live or Replay for archived programmes
PASS Favorites view lists favorites with saved metadata (no category scan)
PASS Live MPEG-TS (Xtream .ts) played through mpegts.js/MSE after HLS fails; the working way is remembered and tried first
PASS H.265 channel: codec read from the stream, MSE skipped at once, other ways tried, clear message instead of an endless retry
PASS Expired subscription reported with a clear message
PASS M3U + XMLTV: guide in Live and player, preview taken over by the player, zapping with UP / CH− / number keys, picture format, sleep timer, SRT
PASS Refresh catalog downloads the M3U playlist again
PASS Settings: rows reachable, focus never lost, live-history toggle, language, nine themes, teal default accent, picture format, accent kept after restart
PASS Synchronisation: Connect Supabase (address and key in one form, short address accepted, wrong key refused, then the sign-in opens by itself); one sign-in row (wrong password offers Create account / Try again); signed in: Account and Sync now only; server clock; immediate send after a pause; sign out with confirmation; new account created from the sign-in
PASS Signature "Pane&Vì": bottom right, embedded italic font, never covered by the key hints
PASS Logo: in Home and in the top bar; letters in the accent colour and blades in the theme text colour, updated live
PASS Every view has a focused element after rendering and after moving
PASS BACK on Home asks before exiting
PASS Other window sizes: the 1920×1080 stage is scaled uniformly
PASS Full reset returns to the welcome screen; Xtream added from it leads to the connected Home
PASS No JavaScript errors during the whole session
TOTAL 31 end-to-end checks passed
PASS Xtream provider added and connected
PASS Home: photo mosaic behind the Film and Serie TV tiles (img/home-mosaic.jpg, 1280×720)
PASS Forms: OK in the last field goes to the main button; eye button inside the password field shows and hides it
PASS Movies: search field at the top left above the categories; Up from the first category reaches it, Down goes back
PASS Series: header with plot and genre, season tabs (Left/Right change season), episode cards with duration and plot
PASS Player: Left/Right move the cursor on the progress bar (+30 s here), the jump happens when the keys stop; BACK cancels
PASS A film the TV cannot decode (MEDIA_ERR_DECODE): decoder message; no endless retry
PASS A live channel the device cannot decode stops with the decoder message instead of reconnecting for ever
PASS Series with 12 seasons: the season row scrolls so the selected season stays visible
PASS Magic Remote: the wheel scrolls the seasons; the arrows beside the episodes show the previous and next ones
PASS Up next: card 90 s before the end (light grey, white text); with the OSD open it sits above the progress bar, Up selects it (accent colour) and OK plays it
PASS Up next never appears on films (also films of a saga listed under Series)
PASS Up next never appears on live TV
PASS Continue watching: preview on the left, films first then series (one row per series), BLUE asks for confirmation before removing
PASS From Continue watching: an episode then a film; no Up next on the film
PASS Settings › Up next: 60/90/120/150 s; with 150 s the card appears 150 s before the end, not before
PASS WATCHED in green next to the duration: episodes watched to the end in the series page, films in their detail
PASS No JavaScript errors
TOTAL 18 interface checks passed
PASS A late, older position does not overwrite the newer one
PASS Times in the future are clamped to the server clock
PASS Watched mark merged into the same item, title kept
PASS Second TV signed in with the same account: own token, same rows
PASS Revoked device refused
PASS No direct access to the tables
PASS Device registration only after signing in
PASS Only films and episodes accepted (no live channels)
PASS Linking functions of the earlier version removed
TOTAL 9 database checks passed
```
