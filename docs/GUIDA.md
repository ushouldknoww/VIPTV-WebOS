# VIPTV WebOS 1.0

**VIPTV WebOS 1.0** (prima versione): player IPTV per TV LG webOS 4.0 e successivi, per playlist **Xtream Codes** e **M3U** fornite dall'utente. ID app: `com.viptv.app`, versione 1.0 (`1.0.0` in `appinfo.json`, il formato a tre numeri richiesto da webOS). VIPTV WebOS non fornisce canali né abbonamenti: usa solo sorgenti e contenuti che hai il diritto di vedere.

## Compatibilità e risoluzione

| | |
|---|---|
| Sistema | **webOS 4.0 (TV 2018) e successivi**. Il motore web di webOS 4.x è Chromium 53: tutto il JavaScript è sintassi ES5 e il CSS evita grid, `gap`, `inset`, `aspect-ratio`, `min()/clamp()`. `tests/compat-check.js` lo verifica a ogni modifica. |
| Risoluzione | `appinfo.json` dichiara `"resolution": "1920x1080"`, il massimo per il piano grafico delle app web LG. Il layout è progettato a 1920×1080 pixel reali. Il video passa dal decoder hardware e sui TV UHD viene mostrato alla risoluzione nativa dello stream (4K incluso). |
| Altre finestre | Nell'emulatore o in un browser, l'interfaccia 1920×1080 viene scalata in modo uniforme e centrata (es. 1280×720). |
| Rete | Richieste con `XMLHttpRequest`, più `fetch` in streaming dove disponibile per playlist ed EPG grandi. Non serve `AbortController` (assente su webOS 4). |
| Memoria persistente | `localStorage` per stato e impostazioni (sotto i circa 5 milioni di caratteri per origine), IndexedDB per la playlist M3U in cache. |

## Installazione

```sh
cd apps/webos/app
ares-package .
ares-install -d NOME_TV com.viptv.app_1.0.0_all.ipk
ares-launch -d NOME_TV com.viptv.app
```

Serve la Developer Mode sul TV. Lo ZIP contiene i sorgenti, non un IPK compilato.

## Primo avvio

Alla primissima accensione compare la schermata di **benvenuto**, nella lingua del TV se VIPTV WebOS la conosce (altrimenti in inglese). Da lì puoi:

- cambiare lingua con il pulsante «Lingua» (la schermata si ridisegna subito nella lingua scelta);
- aggiungere una playlist **Xtream Codes** o **M3U / M3U8**;
- **saltare** (pulsante «Salta per ora» o INDIETRO) e aggiungere la playlist più tardi da **Impostazioni › Playlist**.

La schermata non ricompare ai riavvii successivi. Ricompare solo dopo un ripristino completo.

Per aggiungere una playlist (dal benvenuto, oppure da Impostazioni › Playlist › **Aggiungi playlist**):

1. Scegli Xtream o M3U.
2. Compila i campi. Per Xtream puoi incollare l'intero link `get.php?username=…&password=…`: nome utente e password vengono letti da lì.
3. Scegli dove tenere le credenziali:
   - **Salva su questo TV**: collegamento automatico a ogni accensione. Sono in una chiave separata e **mai** incluse nei backup.
   - **Cifra con passphrase**: AES-256-GCM; all'avvio compare la richiesta di sblocco.
   - **Solo per questa sessione**: dimenticate alla chiusura.
4. Per un server HTTP compare un avviso esplicito, perché credenziali e video viaggiano in chiaro.

**Modifica** di una playlist esistente: il profilo resta lo stesso anche se cambi indirizzo o nome utente (per esempio quando il provider cambia dominio), quindi preferiti, cronologia e ordine personalizzato restano.

**Collegamento all'avvio**: se il provider non risponde (rete del TV non ancora pronta, server momentaneamente giù), l'app riprova da sola dopo 3, 6, 15, 30 e 60 secondi e subito quando il TV segnala che la rete è tornata. Nel frattempo la Home mostra «Collegamento a … in corso». Credenziali rifiutate o abbonamento scaduto non vengono ritentati.

## Telecomando

| Tasto | Funzione |
|---|---|
| Frecce, OK | Navigazione. Su/Giù escono sempre dai campi di testo; Sinistra/Destra ne escono ai bordi del testo. |
| INDIETRO | Torna alla schermata precedente. Nel player: prima nasconde i comandi, poi chiude. In Home chiede conferma per uscire. |
| ROSSO | **Modalità spostamento** della categoria, del canale o del titolo selezionato (TV in diretta, Film, Serie, Preferiti): le frecce lo spostano (CH± di una pagina), OK o ROSSO conferma, INDIETRO annulla. |
| VERDE | Aggiunge o toglie dai **preferiti**, ovunque (TV in diretta, Film, Serie, Preferiti, player). |
| GIALLO | **Replay** del canale selezionato in TV in diretta (Xtream, canali con archivio). |
| BLU | Rimuove la voce in «Continua a guardare», dopo una conferma. |
| CH+ / CH− | Pagina successiva/precedente nelle liste. Nel player: canale successivo/precedente. |
| 0–9 | Numero del canale (TV in diretta e player). Si cerca il numero proprio del canale, anche nelle altre categorie; mai la posizione in lista. |
| ▶ ⏸ ⏹ ◀◀ ▶▶ | Riproduzione; ±30 s nei film, negli episodi e nel Replay. |
| Sinistra/Destra nel player | Spostano il cursore sulla barra di avanzamento (più veloce tenendo premuto: 10 s, poi 30 s, 1 min, 2 min). Il salto avviene quando smetti di premere o con OK; INDIETRO annulla. |
| 0–9 nel player di un film | Salto allo 0–90% della durata. |
| Puntatore Magic Remote | Il passaggio sopra un elemento lo seleziona. Un clic fuori dal campo di testo in uso (anche fuori dal riquadro) chiude la tastiera del TV. Nel player un clic sulla barra di avanzamento salta a quel punto; nella pagina della serie la rotella fa scorrere le stagioni e le frecce ai lati degli episodi mostrano i precedenti e i successivi. |
| OK nei moduli | Nei campi di testo di un riquadro (es. nome della playlist) OK o Invio della tastiera passa al campo successivo; dopo l'ultimo, al pulsante principale. Il cursore si mette alla fine del testo, così Destra esce subito dal campo. |

## Funzioni

- **Home**: tessere TV in diretta, Film, Serie, Continua a guardare e Guida TV. **Film** e **Serie** hanno sullo sfondo un mosaico di immagini sfocate (`img/home-mosaic.jpg`, metà sinistra e metà destra), scurito per leggere il titolo e tinto con il colore d'accento quando la tessera è selezionata; data e ora (aggiornate al minuto), meteo facoltativo (Open-Meteo, senza account), scadenza dell'abbonamento Xtream, pulsanti Aggiorna catalogo e **Impostazioni** (le Impostazioni si aprono solo da qui; la lingua si sceglie solo nelle Impostazioni).
- **Aggiorna catalogo**: interroga di nuovo il provider (Xtream: account e scadenza; M3U: la playlist viene riscaricata, ignorando la cache) e ricarica le categorie. Se non riesce, lo dice e mostra il motivo.
- **Barra in alto**: TV in diretta → Home, Preferiti, Guida TV, Playlist; Film e Serie → Home, Preferiti, Continua, Playlist. Impostazioni e Playlist → solo Home. Nelle altre sezioni compaiono le altre voci tranne la sezione stessa e le Impostazioni.
- **TV in diretta**: categorie | canali | anteprima video e guida «in onda / a seguire». La categoria «♥ Preferiti» è sempre in cima. La posizione viene ricordata. I canali con archivio mostrano «REPLAY». Premendo OK sull'anteprima il player prende lo stesso video: il canale **non si ricollega**.
- **Film e Serie**: categorie a sinistra con il **campo di ricerca in alto, sopra le categorie** (Su dalla prima categoria lo raggiunge), griglia 6×2 paginata, **ricerca in tutta la sezione** (tutte le categorie di Film o di Serie; i canali in diretta non sono inclusi): i risultati compaiono dalla terza lettera mentre si scrive, la tastiera del TV resta aperta, si cercano tutte le parole scritte senza distinguere maiuscole e accenti e i titoli che iniziano con il testo vengono prima; OK porta al primo risultato. Con Xtream l'elenco completo della sezione viene scaricato una sola volta per playlist alla prima ricerca; scheda film con trama, scheda serie con stagioni ed episodi. I poster TMDB vengono chiesti nella versione da 342 px invece che a piena risoluzione.
- **Pagina della serie**: locandina, titolo, anno, genere, voto e trama in alto (con l'immagine di sfondo della serie, se il provider la dà); **stagioni come schede** che scorrono in orizzontale anche oltre 8 stagioni (Sinistra/Destra cambiano stagione, Giù va agli episodi); **episodi come schede orizzontali** con immagine, numero, durata, trama e avanzamento. Le anteprime degli episodi vengono cercate in più campi del provider (`movie_image`, `cover_big`, `thumbnail`, `still_path` di TMDB…), gli indirizzi con spazi vengono corretti e in mancanza si usa lo sfondo o la locandina della serie.
- **VISTO**: un film o un episodio guardato fino ai titoli di coda (oltre il 92%) è segnato «VISTO» in verde accanto alla durata, nella pagina della serie e nella scheda del film. «Cancella cronologia» azzera anche questi segni; il backup li conserva.
- **Riproduzione**:
  - **interfaccia del player**: in alto titolo grande (con numero del canale, o serie e stagione/episodio nel sottotitolo), stato e ora; in basso barra di avanzamento con cursore spostabile, parte già caricata e tempo; pulsanti rotondi con icona (il nome compare sotto il pulsante selezionato). Per i canali, al posto della barra, la guida «in onda / a seguire» in un riquadro;
  - **Prossimo episodio**: negli ultimi 90 secondi di un episodio (60, 90, 120 o 150: Impostazioni › Riproduzione) compare in basso a destra un riquadro grigio chiaro con il titolo del successivo; OK lo avvia, INDIETRO lo chiude. Con i comandi aperti sta sopra la barra di avanzamento: Su dalla barra lo seleziona (colore d'accento) e OK lo avvia. Mai sui film, nemmeno su quelli delle saghe che alcuni provider mettono tra le Serie (video di 75 minuti o più), né sulla TV in diretta;
  - **film in 4K e flussi lenti**: se i dati continuano ad arrivare, l'app aspetta che il buffer si riempia (fino a 2 minuti) invece di ricominciare da capo dopo 20 secondi; lo stesso vale per una pausa di caricamento durante la visione;
  - **video non decodificabile** (il TV riceve lo stream ma non sa decodificarlo): messaggio dedicato invece di tentativi infiniti, anche per i canali in diretta;
  - per film ed episodi: «Riprendi da…» o «Dall'inizio», ed episodio successivo automatico con conto alla rovescia (riprende dalla posizione salvata, se l'episodio era già iniziato);
  - oltre il 92% della durata un film o un episodio è considerato visto ed esce da «Continua a guardare»;
  - per i canali: zapping con Su/Giù/CH± (il nome del canale cambia subito, lo stream parte dopo 0,4 s, così più pressioni rapide aprono una sola connessione), numero canale, guida nell'OSD aggiornata a ogni apertura e al cambio di programma;
  - **canali in MPEG-TS** (uscita `.ts` di Xtream, quasi tutti i canali delle playlist M3U): vengono letti dall'app e passati al video con **mpegts.js** (Media Source Extensions), perché il player del TV con un flusso TS in diretta resta in «Connessione…». Ordine dei tentativi: HLS (`.m3u8`) al player del TV, poi TS con mpegts.js, poi TS al player del TV. Con Xtream vengono usati solo i formati permessi dall'account (`allowed_output_formats`). Il modo che ha funzionato viene ricordato e provato per primo ai canali successivi. Nel pannello Info del player il formato mostra «(MSE)» quando è in uso mpegts.js, e la riga **Codec** indica video e audio letti dallo stream (es. «H.265/HEVC 1920×1080 · Dolby AC-3»);
  - **codec che MSE non accetta** (spesso H.265/HEVC o audio Dolby AC-3/E-AC-3, secondo il TV): l'app lo capisce dallo stream e passa subito al tentativo successivo, cioè l'**HLS dello stesso canale** al player del TV, che decodifica in hardware. Con Xtream l'HLS viene provato anche se l'account dichiara solo TS; per le voci M3U in formato Xtream (`host/utente/password/ID`) l'indirizzo HLS viene ricavato (`host/live/utente/password/ID.m3u8`). Per quel canale MSE resta ultima scelta fino alla chiusura dell'app; se nessun modo funziona compare un messaggio con il codec, senza tentativi infiniti. Un flusso TS passato al player del TV porta il tipo `video/mp2t` quando il TV lo dichiara;
  - **riconnessione automatica** attiva di default: se un canale cade, l'app continua a riprovare (disattivabile in Impostazioni › Riproduzione);
  - **Formato** (pulsante nell'OSD e Impostazioni › Riproduzione): Adatta, Riempi (taglia i bordi), Estendi;
  - **Timer di spegnimento** (pulsante nell'OSD): 15–120 minuti; alla scadenza un avviso di 60 s permette di annullarlo, altrimenti VIPTV WebOS si chiude. Continua anche a player chiuso;
  - **Sottotitoli** esterni da indirizzo, WebVTT o SRT (convertiti in WebVTT).
- **Replay (Xtream)**: dal tasto GIALLO in TV in diretta o dalla scheda di un programma nella Guida. Prima viene provato l'archivio in HLS (`/timeshift/…/ID.m3u8`), che parte in fretta e si può mandare avanti e indietro, poi in MPEG-TS (`.ts`, al player del TV e poi con mpegts.js) e infine `timeshift.php`. Vale per i canali con archivio (`tv_archive`) e per i programmi conclusi entro i giorni d'archivio del canale. L'orario d'inizio viene passato nell'ora del server, ricavata dal provider. Il Replay si può mandare avanti e indietro e non entra nella cronologia.
- **Continua a guardare**: a sinistra l'anteprima della voce selezionata (locandina, titolo, stagione ed episodio, avanzamento); a destra prima i **FILM**, poi sotto l'intestazione **SERIE** una riga per serie con l'ultimo episodio visto. Il tasto **BLU** chiede conferma; per una serie rimuove tutti i suoi episodi. I canali della TV in diretta **non** compaiono, salvo attivare Impostazioni › «TV in diretta in Continua a guardare»: in quel caso vengono mostrati gli ultimi 20 canali visti, riapribili con OK.
- **Preferiti**: si riproducono direttamente, perché logo, numero ed estensione vengono salvati insieme al preferito. Riordinabili con la modalità spostamento.
- **Guida TV**: 8 canali × 3 ore, con dati in cache. OK su un programma apre la **scheda** (orario, descrizione) con «Guarda in diretta» o «Guarda in replay». Tornando nella Guida dopo più di 10 minuti si riparte dall'ora attuale.
- **Profili familiari** con preferiti e cronologia separati; profilo bambino con PIN.
- **Password Xtream**: il pulsante con l'occhio, dentro la riga del campo, la mostra o la nasconde.
- **Emoji nei nomi** delle playlist: salvate senza spezzarle al limite di lunghezza e mostrate con il font emoji del sistema.
- **Versione**: «VIPTV WebOS · Versione 1.0» nella schermata di benvenuto e in fondo alle Impostazioni. Nome e versione stanno in `js/boot.js` (`NAME`, `VERSION_NAME`; `VERSION` = `1.0.0` come in `appinfo.json`); il nome «VIPTV WebOS» è anche il titolo nel launcher LG.
- **Controllo genitori**:
  - PIN a 4–8 cifre, con blocco di 5 minuti dopo 5 errori;
  - categorie protette scelte da un elenco, oppure «Proteggi tutti i contenuti».
- **Stream Health**: statistiche locali delle ultime riproduzioni.
- **Nove temi di sfondo** (Impostazioni › Tema):
  - medi: Grafite (predefinito, grigio neutro), Ardesia (grigio con una punta d'azzurro), Salvia (grigio verde), Moka (marrone caldo), Prugna (grigio violaceo);
  - scuro: Nero (nero puro, per TV OLED e stanze buie);
  - chiari: Perla (grigio perla), Chiaro (grigio chiaro e bianco), Sabbia (toni caldi).
- **Colore d'accento** indipendente dal tema (Impostazioni › Colore d'accento): **Verde acqua (predefinito)**, viola, verde, corallo, rosso, rosa, arancio o neutro. Tema e accento vengono applicati già dallo splash d'avvio.
- **Logo** a lame tribali (lettere con grazie a lama, due lame laterali con stella) in Home, nella barra in alto, nel benvenuto e nella schermata d'avvio. È vettoriale e prende i colori dal tema: lettere nel colore d'accento, lame nel colore del testo. Le icone del launcher LG (`icon.png` 80×80, `largeIcon.png` 130×130): fondo color panna (`#F4EFE3`), V del logo in verde acqua (`#1fb5a3`) e stella a quattro punte grafite (`#3b3d41`) sopra, sulla stessa verticale della punta bassa della V (come l'icona Android TV).
- **Firma** «Pane&Vì» in basso a destra su ogni schermata, in corsivo (Crimson Text, incluso nell'app).
- **Memoria** (Impostazioni › Memoria):
  - *Categorie tenute in memoria* (1–12, predefinito 4): quante categorie Xtream già aperte restano caricate e si riaprono subito;
  - *Memoria per i cataloghi* (4–24 MiB, predefinito 12): spazio massimo per quelle categorie; una più grande si apre comunque, ma non viene conservata;
  - *Limite playlist M3U* (64–256 MiB, predefinito 128): memoria massima stimata per le voci della playlist M3U già lette (non la dimensione del file); oltre, il caricamento si ferma con un messaggio invece di bloccare il TV. Le voci sono compatte: indirizzi dello stream e del logo divisi in un prefisso comune, tenuto una volta sola, e una parte finale breve; testi copiati fuori dai blocchi scaricati, così il file non resta in memoria. Con una playlist di prova di 315.000 voci (83 MiB) la memoria occupata scende da 154 a 89 MiB.
- **Otto lingue** (Impostazioni › Lingua del menu): inglese, italiano, spagnolo, tedesco, francese, olandese, arabo e albanese; al primo avvio si usa quella del TV. I plurali seguono le regole di ogni lingua (in arabo sei forme). I nomi forniti dal provider non vengono mai tradotti.

## EPG

- **Xtream**: guida per canale dall'API del provider (`get_short_epg`, `get_simple_data_table`). Se imposti un URL XMLTV personale, viene usato quello.
- **M3U**: XMLTV dall'intestazione della playlist (`x-tvg-url`) o dall'URL impostato. Il file viene letto **mentre si scarica** e vengono tenuti solo:
  - i canali della playlist (per `tvg-id` o per nome);
  - la finestra da −3 a +36 ore;
  - descrizioni fino a 300 caratteri.

  Anche guide di decine di MB con migliaia di canali non devono stare in memoria intere. Senza playlist di riferimento (XMLTV personale con Xtream) il limite è di 60.000 programmi.
- Se il download della guida non riesce, non viene ritentato per 15 minuti (prima ogni canale ne avviava uno nuovo). Una guida più vecchia di 6 ore resta in uso mentre si scarica la nuova.
- Le guide compresse `.gz` non sono supportate (webOS 4 non sa decomprimerle) e l'app lo segnala.

## Sicurezza e privacy

- Nessuna pubblicità, telemetria o servizio cloud obbligatorio. Il meteo, se lo attivi, contatta Open-Meteo.
- **CSP**: solo script locali, nessun gestore inline, niente oggetti o frame. HTTP e HTTPS sono ammessi perché le sorgenti sono dell'utente.
- **Regola HTTPS**: gli URL con credenziali (API e stream costruiti dal server Xtream) seguono il protocollo del server. Loghi, poster, EPG e voci M3U possono essere HTTP, a meno che tu non attivi «Solo HTTPS» nelle impostazioni.
- **Redirect**: un'app web non può fermare un redirect prima che venga seguito. La regola HTTPS impedisce di *usare* una risposta arrivata da un redirect non consentito (per esempio HTTPS → HTTP), ma la richiesta reindirizzata, con le credenziali nell'URL, a quel punto è già partita.
- **Credenziali «salvate su questo TV»**: sono in chiaro nel localStorage dell'app. Proteggono dall'uso casuale, non da chi ha accesso al TV in modalità sviluppatore.
- **Cache della playlist M3U** (IndexedDB, valida 12 ore): solo per le playlist con credenziali «salvate su questo TV», perché le voci M3U contengono spesso nome utente e password. Le playlist cifrate o «solo per questa sessione» non vengono mai salvate. La cache si svuota quando dimentichi le credenziali, elimini una playlist o fai un ripristino completo.
- **Archivio cifrato**: PBKDF2-SHA256 (310.000 iterazioni) e AES-256-GCM. La passphrase non viene mai salvata.
- **PIN**: PBKDF2 (100.000 iterazioni; 4.000 in JavaScript puro se WebCrypto manca). Un PIN di 4–8 cifre non resiste a un attacco offline: non viene incluso nei backup ed è una protezione contro l'uso quotidiano, non contro l'accesso fisico.

## Sincronizzazione tra dispositivi (Supabase)

«Continua a guardare» (film ed episodi con il punto in cui eri arrivato) e i segni **VISTO** restano uguali su tutti i dispositivi dove accedi con lo **stesso account**: VIPTV WebOS, VIPTV AndroidTV e altri TV. Preferiti, canali e impostazioni restano su ogni dispositivo.

**Su Supabase (una volta sola, dal computer)**
1. Crea un progetto gratuito su [supabase.com](https://supabase.com).
2. In **SQL Editor › New query** incolla `supabase/viptv_sync.sql` e premi **Run** (si può rieseguire senza perdere dati).
3. Facoltativo: in **Authentication › Sign In / Providers** disattiva **Confirm email**, così l'account si usa subito senza aprire l'email di conferma.

**Sul TV: Impostazioni › Sincronizzazione**
1. **Collega Supabase**: un solo modulo con l'**indirizzo del progetto** e la **chiave pubblica**, presi da Supabase › **Project Settings › API Keys**. Per l'indirizzo basta il nome del progetto (`abcd` diventa `https://abcd.supabase.co`); la chiave è la *publishable* (`sb_publishable_…`; va bene anche la vecchia *anon*, mai la *secret*). L'app li verifica prima di salvarli e segnala chiave errata o script SQL mancante.
2. Subito dopo si apre **Accedi**: email e password. Se l'account non esiste ancora, l'app propone **Crea account** con gli stessi dati. Sugli altri dispositivi si ripetono i due passi con lo stesso progetto e lo stesso account.
3. Dopo l'accesso restano due righe: **Account** (OK per uscire da questo dispositivo) e **Sincronizza ora**, con l'ora dell'ultima sincronizzazione o l'errore. Per cambiare progetto: esci, poi **Progetto Supabase** (svuotando i due campi lo si rimuove).

Chi installa da sorgente può anche scrivere indirizzo e chiave una volta in `apps/webos/app/js/config.js` (e in `app/src/main/assets/js/config.js` di VIPTV AndroidTV): il primo passo sul TV allora si salta.

**Come funziona**
- **Abbinamento**: si allineano la stessa playlist (Xtream: stesso server e utente; M3U: stesso indirizzo) e lo stesso profilo familiare. Sul server c'è solo un hash della playlist: indirizzo e credenziali non vengono inviati. La password dell'account non viene salvata: il dispositivo riceve un token suo, che «Esci» revoca.
- **Senza Internet** l'app funziona normalmente con la cronologia salvata sul dispositivo; le modifiche partono quando la rete torna.
- **Quando**: la posizione si salva ogni 30 secondi di visione e subito a pausa, cambio episodio, uscita dal player e passaggio in background. L'invio parte pochi secondi dopo questi eventi, al massimo una volta al minuto durante la visione e subito quando l'app va in background; poi all'avvio, ogni 5 minuti e con Sincronizza ora.
- **Conflitti**: ogni modifica porta l'ora del server e il server tiene, parte per parte (posizione, VISTO, rimozione), la più recente. Una posizione vecchia inviata in ritardo da un dispositivo rimasto offline non sovrascrive quella giusta.

**Da sapere**
- I dati si vedono solo dal pannello del tuo progetto; le tabelle sono chiuse e l'app usa solo le funzioni dello script.
- Chi conosce la chiave pubblica può creare account nel tuo progetto: dopo aver creato il tuo puoi disattivare **Allow new users to sign up** in Authentication.
- Supabase mette in pausa i progetti gratuiti inutilizzati a lungo: si riattivano dal pannello.

## Test

```sh
node tests/core.test.js          # 50 test unitari (rete, parser, store, backup, player, servizi, Replay, ordine, traduzioni, sincronizzazione)
node tests/compat-check.js       # compatibilità webOS 4.0 / Chromium 53 (con acorn: npm i --no-save acorn)
python tests/e2e_test.py         # 31 controlli end-to-end in Chromium con telecomando simulato (playwright, ffmpeg)
python tests/ui_test.py          # 18 controlli dell'interfaccia con un <video> pilotato dal test (serie, player, prossimo episodio, Continua a guardare, VISTO)
python tests/supabase_test.py    # 9 controlli dello script SQL su un PostgreSQL vero (variabili PGHOST, PGPORT, PGUSER)
```

## Struttura

```
apps/webos/app/
  appinfo.json  index.html  icon.png  largeIcon.png
  css/app.css        stile unico; colori come variabili dei nove temi; font della firma incorporato
  fonts/             licenza OFL del font della firma (Crimson Text)
  js/boot.js         diagnostica di avvio, splash, scala della finestra, versione, elenco temi
  js/logo.js         logo vettoriale, colorato dal tema
  js/core.js         utilità, tasti del telecomando, SHA-256/HMAC/PBKDF2 in JS, ordine compatto
  js/i18n.js         testi italiano/inglese, plurali, scelta della lingua
  js/lang/*.js       spagnolo, tedesco, francese, olandese, arabo, albanese
  js/net.js          richieste in coda, download in streaming
  js/cache.js        cache IndexedDB (playlist M3U)
  js/api.js          client Xtream e M3U, parser M3U incrementale, Replay
  js/guide.js        parser XMLTV incrementale, servizio EPG
  js/store.js        persistenza, credenziali, backup
  js/config.js       indirizzo e chiave del progetto Supabase già pronti (facoltativo)
  js/sync.js         sincronizzazione tra dispositivi (Supabase, account con email e password)
  js/player.js       motore di riproduzione (player del TV o mpegts.js/MSE per i canali TS)
  js/vendor/         mpegts.js 1.8.2 in ES5 (Apache 2.0, licenza in LICENSE-mpegts.txt)
  js/nav.js, ui.js   focus, router, dialoghi, gestore tasti unico
  js/app.js          servizi: connessione, cache, controllo genitori, riproduzione
  js/player-ui.js    player a schermo intero con OSD, formato, timer di spegnimento
  js/views/*.js      Benvenuto, Home, TV in diretta, Film/Serie, Serie, Preferiti, Continua, Guida, Health, Playlist, Impostazioni
tests/               test unitari, compatibilità, end-to-end, script SQL (tests/supabase/)
supabase/            script SQL per la sincronizzazione tra dispositivi (viptv_sync.sql)
tools/mpegts/        ricostruzione di js/vendor/mpegts.min.js dai sorgenti (esbuild + TypeScript)
```

## Componenti di terze parti

- **mpegts.js** 1.8.2 (commit `34dd0d3`), © Bilibili e autori di mpegts.js, licenza Apache 2.0 (`apps/webos/app/js/vendor/LICENSE-mpegts.txt`). Modifiche: Web Worker rimossi, `events` sostituito da un EventEmitter minimo, polyfill Promise rimosso, conversione in ES5. Si ricostruisce con `sh tools/mpegts/build.sh`.
- **Crimson Text** (font della firma), SIL Open Font License (`apps/webos/app/fonts/OFL-CrimsonText.txt`).
