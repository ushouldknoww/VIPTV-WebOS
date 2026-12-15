# Registro modifiche

## 1.0 — prima versione di VIPTV WebOS

Per TV LG con webOS 4.0 e successivi (Chromium 53). Funzioni allineate a VIPTV AndroidTV 1.0.

- **Canali dall'anteprima di TV in diretta (webOS)**: il player a schermo intero apre un suo `<video>` invece di spostare quello dell'anteprima. Spostato nella pagina, Chromium 53 lo metteva in pausa (il canale partiva fermo) e il TV manteneva l'immagine preparata per il riquadro piccolo, sgranata a schermo intero.
- **Prima configurazione più semplice**: una playlist nuova viene salvata sul TV senza chiedere come conservare le credenziali (la scelta resta in Modifica). Con il Magic Remote, un pulsante premuto mentre si scrive in un campo (es. **Avanti**) funziona alla prima pressione: prima la tastiera del TV si chiudeva, la pagina si spostava e il clic andava perso, lasciando aperto il modulo.
- **Icona nel menu di webOS 4**: `iconColor` in `appinfo.json` è ora il crema dello sfondo dell'icona (`#f4efe3`) invece del viola `#9b7cf4`, che disegnava un riquadro viola intorno al logo.
- **Pronta per il LG Content Store**: `appinfo.json` dichiara `"requiredACG": []` (VIPTV non usa API Luna), come richiesto per la pubblicazione; `tests/compat-check.js` lo verifica.
- **Avvio su webOS 4.x** (Chromium 53, es. LG OLED C8): il Content-Security-Policy ammette anche `file:` accanto a `'self'`. Su quel browser `'self'` non vale per le pagine `file://` delle app installate: script e stili venivano bloccati e restava lo schermo nero. Il codice inline e i contenuti esterni restano bloccati.
- **Sorgenti**: playlist Xtream Codes e M3U/M3U8, con XMLTV facoltativo. Credenziali salvate sul TV, cifrate con passphrase o solo per la sessione.
- **Home**: data, ora, meteo facoltativo, scadenza dell'abbonamento, Aggiorna catalogo, Impostazioni.
- **TV in diretta**: categorie, canali, anteprima video e guida. Dall'anteprima allo schermo intero senza riconnessione. Numero canale e zapping con ritardo di 0,4 s.
- **Replay** (Xtream, canali con archivio): tasto GIALLO in TV in diretta e scheda programma nella Guida.
- **Film e Serie**: griglia paginata, ricerca in tutta la sezione dalla terza lettera con la tastiera aperta, scheda film, stagioni ed episodi, episodio successivo automatico.
- **Modalità spostamento** (ROSSO) per categorie, canali, titoli e preferiti. Viene salvata solo la parte dell'ordine che cambia.
- **Canali TS in diretta** con mpegts.js (MSE): Xtream `.ts` e canali M3U; formati permessi dall'account rispettati; il modo che funziona viene ricordato. Codec non accettati da MSE (H.265, Dolby) riconosciuti dallo stream: si passa subito all'HLS dello stesso canale; riga Codec nel pannello Info.
- **Player**: OSD, ripresa dalla posizione salvata, riconnessione automatica, formato immagine, timer di spegnimento, sottotitoli WebVTT/SRT, Stream Health.
- **Preferiti** (VERDE), **Continua a guardare**, **Guida TV** 8 canali × 3 ore.
- **Profili familiari** e controllo genitori con PIN: categorie protette o tutti i contenuti.
- **Interfaccia**:
  - nove temi (Grafite, Ardesia, Salvia, Moka, Prugna, Nero, Perla, Chiaro, Sabbia) e colore d'accento, Verde acqua predefinito;
  - logo vettoriale che cambia colore con tema e accento; icone del launcher con il monogramma V verde acqua;
  - firma «Powered by Pane&Ví» in basso a destra;
  - moduli: OK passa al campo successivo, un clic del puntatore fuori dal campo chiude la tastiera;
  - otto lingue, con la lingua del TV al primo avvio;
  - 1920×1080, compatibile con webOS 4.0 e successivi.
- **Copie di backup sul TV**, anche cifrate.
- **Memoria**:
  - guida XMLTV letta durante il download e limitata ai canali della playlist;
  - playlist M3U grandi: voci compatte (prefissi degli indirizzi condivisi), limite sulla memoria delle voci e non sulla dimensione del file (predefinito 128 MiB, fino a 256);
  - playlist M3U in cache IndexedDB;
  - categorie grandi mostrate senza saturare la cache.
- **Pagina della serie**: intestazione con locandina, trama, genere, voto e sfondo; stagioni come schede che scorrono in orizzontale; episodi come schede con immagine, durata, trama e avanzamento; anteprime degli episodi cercate in più campi del provider.
- **Interfaccia del player**: titolo grande, barra di avanzamento con cursore spostabile (Sinistra/Destra, più veloce tenendo premuto, salto al rilascio, INDIETRO annulla), pulsanti rotondi con icona, guida dei canali in un riquadro; 0–9 saltano allo 0–90% di un film.
- **Prossimo episodio**: riquadro negli ultimi 60–150 secondi di un episodio (Impostazioni › Riproduzione, predefinito 90), mai sui film né sulla diretta.
- **Continua a guardare**: anteprima a sinistra, prima i film poi le serie (una riga per serie), conferma prima di rimuovere con BLU.
- **VISTO** in verde accanto alla durata di film ed episodi guardati fino alla fine.
- **Home**: mosaico di immagini sfocate dietro le tessere Film e Serie.
- **Film e Serie**: ricerca in alto a sinistra sopra le categorie.
- **Tasti colorati**: VERDE preferito ovunque, GIALLO Replay in TV in diretta.
- **Password Xtream** con pulsante per mostrarla; **emoji** nei nomi delle playlist; cursore alla fine del testo nei campi.
- **Replay**: prima l'archivio in HLS, poi MPEG-TS e `timeshift.php`.
- **Flussi lenti e 4K**: l'avvio aspetta finché arrivano dati (fino a 2 minuti); video non decodificabile con messaggio dedicato, anche per i canali in diretta (niente riconnessioni infinite).
- **Versione** nella schermata di benvenuto e nelle Impostazioni; firma «Pane&Vì»; icone del launcher come quelle Android TV.
- **Sincronizzazione con Supabase** (Impostazioni › Sincronizzazione): Continua a guardare e segni VISTO uguali su tutti i dispositivi con lo stesso account (VIPTV WebOS, VIPTV AndroidTV), per playlist e profilo familiare.
  - **Configurazione dal TV**: **Collega Supabase** (indirizzo del progetto, anche solo il nome, e chiave pubblica in un solo modulo, verificati prima di salvarli), poi **Accedi** con email e password, con **Crea account** proposto se l'account non esiste. Dopo l'accesso: Account (uscita) e Sincronizza ora. Facoltativo `js/config.js` per avere il progetto già pronto. Script `supabase/viptv_sync.sql`.
  - **Salvataggi** ogni 30 s di visione e subito a pausa, cambio episodio, uscita dal player e passaggio in background; invio entro pochi secondi, immediato in background.
  - **Conflitti**: ora del server e unione parte per parte sul server; una posizione vecchia arrivata in ritardo non sovrascrive quella giusta.
  - **Senza rete** l'app usa la cronologia locale e invia le modifiche al ritorno della connessione.
- **Magic Remote**: clic sulla barra di avanzamento per saltare; rotella sulle stagioni; frecce ai lati degli episodi cliccabili.
- Restano specifici di webOS: mpegts.js per i canali TS, tasti e puntatore Magic Remote, uscita con il tasto INDIETRO di webOS, OK nei moduli che passa al campo successivo.
