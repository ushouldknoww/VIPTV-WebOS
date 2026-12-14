/* Interface strings: Italian and English here, the other languages in js/lang/*.js. Every string of the interface is a key;
   provider data (channel, category, title names) is never translated. */
(function (window) {
  'use strict';
  var has = Object.prototype.hasOwnProperty;
  var T = { it: {}, en: {} };
  function add(key, it, en) { T.it[key] = it; T.en[key] = en; }
  function plural(key, it1, itN, en1, enN) { T.it[key] = { one: it1, other: itN }; T.en[key] = { one: en1, other: enN }; }

  /* Common */
  add('common.ok', 'OK', 'OK'); add('common.cancel', 'Annulla', 'Cancel'); add('common.close', 'Chiudi', 'Close');
  add('common.next', 'Avanti', 'Next'); add('common.on', 'Sì', 'On'); add('common.off', 'No', 'Off');
  add('common.loading', 'Caricamento…', 'Loading…'); add('common.empty', 'Nessuna voce', 'No items');
  /* Navigation */
  add('nav.home', 'Home', 'Home'); add('nav.live', 'TV in diretta', 'Live TV'); add('nav.movies', 'Film', 'Movies');
  add('nav.series', 'Serie', 'Series'); add('nav.favorites', 'Preferiti', 'Favorites'); add('nav.history', 'Continua a guardare', 'Continue watching');
  add('nav.historyShort', 'Continua', 'Continue'); add('nav.guide', 'Guida TV', 'TV guide'); add('nav.playlists', 'Playlist', 'Playlists'); add('nav.settings', 'Impostazioni', 'Settings');
  /* Hints */
  /* Colour-key menu and its hint: used by the Android TV build (holding OK); kept for shared translations. */
  add('remote.colorKeys', 'Tasti colorati', 'Color keys'); add('remote.hint', 'OK tenuto premuto: tasti colorati', 'Hold OK: color keys');
  add('app.version', 'Versione {v}', 'Version {v}'); add('remote.red', 'Rosso', 'Red'); add('remote.green', 'Verde', 'Green'); add('remote.yellow', 'Giallo', 'Yellow'); add('remote.blue', 'Blu', 'Blue');
  add('field.showPassword', 'Mostra la password', 'Show password'); add('field.hidePassword', 'Nascondi la password', 'Hide password');
  add('hint.moveUp', 'Sposta', 'Move'); add('hint.favorite', 'Preferito', 'Favorite'); add('hint.number', 'Numero canale', 'Channel number');
  add('hint.favoriteSeries', 'Serie preferita', 'Favorite series'); add('hint.removeFavorite', 'Rimuovi dai preferiti', 'Remove favorite');
  add('hint.remove', 'Rimuovi', 'Remove'); add('history.removeTitle', 'Rimuovere da Continua a guardare?', 'Remove from Continue watching?');
  add('history.removeText', '«{name}» non comparirà più in Continua a guardare.', '"{name}" will no longer appear in Continue watching.'); add('hint.pages', 'Pagina canali', 'Channel page'); add('hint.time', '± 3 ore', '± 3 hours');
  /* Units (plural) */
  plural('unit.channels', '{n} canale', '{n} canali', '{n} channel', '{n} channels');
  plural('unit.movies', '{n} film', '{n} film', '{n} movie', '{n} movies');
  plural('unit.series', '{n} serie', '{n} serie', '{n} series', '{n} series');
  plural('unit.episodes', '{n} episodio', '{n} episodi', '{n} episode', '{n} episodes');
  plural('unit.results', '{n} risultato', '{n} risultati', '{n} result', '{n} results');
  plural('unit.days', '{n} giorno', '{n} giorni', '{n} day', '{n} days');
  plural('unit.categories', '{n} categoria', '{n} categorie', '{n} category', '{n} categories');
  plural('unit.copies', '{n} copia', '{n} copie', '{n} copy', '{n} copies');
  plural('unit.playlists', '{n} playlist', '{n} playlist', '{n} playlist', '{n} playlists');
  /* Errors */
  add('err.http', 'Il server ha risposto con errore {code}.', 'The server returned error {code}.');
  add('err.cancelled', 'Richiesta annullata.', 'Request cancelled.'); add('err.timeout', 'Tempo di connessione esaurito.', 'Connection timed out.');
  add('err.tooLarge', 'Contenuto oltre il limite di memoria impostato.', 'Content exceeds the configured memory limit.');
  add('err.https', 'Indirizzo non consentito dalla regola HTTPS.', 'Address not allowed by the HTTPS rule.');
  add('err.invalid', 'Risposta del server non valida.', 'Invalid server response.'); add('err.account', 'Account non attivo.', 'Account not active.');
  add('err.auth', 'Credenziali rifiutate.', 'Credentials rejected.'); add('err.network', 'Errore di rete: server non raggiungibile.', 'Network error: server unreachable.');
  add('err.storage', 'Memoria del TV piena: modifica non salvata.', 'TV storage full: change not saved.');
  add('err.crypto', 'Cifratura non disponibile su questo TV.', 'Encryption is not available on this TV.');
  /* Categories, items */
  add('cat.favorites', '♥ Preferiti', '♥ Favorites'); add('cat.uncategorized', 'Senza categoria', 'Uncategorized');
  add('item.protected', 'Contenuto protetto', 'Protected content'); add('item.untitled', 'Senza titolo', 'Untitled'); add('item.untitledChannel', 'Canale senza nome', 'Unnamed channel');
  add('fav.added', 'Aggiunto ai preferiti', 'Added to favorites'); add('fav.removed', 'Rimosso dai preferiti', 'Removed from favorites');
  add('order.fixed', 'I Preferiti restano sempre in cima', 'Favorites always stay at the top'); add('order.closeSearch', 'Cancella la ricerca per riordinare', 'Clear the search to reorder');
  /* Exit, start */
  add('exit.title', 'Uscire da VIPTV WebOS?', 'Exit VIPTV WebOS?'); add('exit.text', 'Preferiti, posizioni e impostazioni restano salvati.', 'Favorites, positions and settings stay saved.'); add('exit.ok', 'Esci', 'Exit');
  add('start.connectFailed', 'Provider salvato non raggiungibile:', 'Saved provider unreachable:');
  add('demo.title', 'Modalità demo', 'Demo mode'); add('demo.play', 'La demo mostra solo l’interfaccia. Aggiungi una playlist da Impostazioni › Playlist per guardare i contenuti.', 'The demo only shows the interface. Add a playlist from Settings › Playlists to watch content.');
  /* Home */
  add('home.refresh', 'Aggiorna catalogo', 'Refresh catalog');
  add('home.refreshing', 'Aggiornamento del catalogo…', 'Refreshing catalog…'); add('home.refreshed', 'Catalogo aggiornato', 'Catalog refreshed');
  add('home.mode', 'Modalità', 'Mode'); add('home.demo', 'Demo', 'Demo'); add('home.expiry', 'Scadenza abbonamento', 'Subscription expiry');
  add('home.expiryUnknown', 'non disponibile', 'not available'); add('home.expiryNever', 'nessuna', 'none'); add('home.expired', 'scaduto', 'expired'); add('home.expiresIn', 'Scade tra', 'Expires in');
  add('home.demoNotice', 'Modalità demo: apri Impostazioni › Playlist per collegare il tuo provider.', 'Demo mode: open Settings › Playlists to connect your provider.');
  add('home.connectedTo', 'Collegato a: {name}', 'Connected to: {name}');
  /* Live */
  add('live.pick', 'Scegli una categoria', 'Choose a category'); add('live.noCats', 'Nessuna categoria', 'No categories'); add('live.noSource', 'Nessuna sorgente collegata', 'No source connected');
  add('live.noChannels', 'Nessun canale in questa categoria', 'No channels in this category'); add('live.noFavorites', 'Nessun canale preferito: premi VERDE su un canale', 'No favorite channels: press GREEN on a channel');
  add('live.loadingChannels', 'Caricamento canali…', 'Loading channels…'); add('live.now', 'IN ONDA', 'ON NOW'); add('live.next', 'A SEGUIRE', 'UP NEXT');
  add('live.noGuide', 'Guida non disponibile', 'No guide available'); add('live.loadingGuide', 'Caricamento guida…', 'Loading guide…');
  add('live.guideCompressed', 'L’EPG XMLTV è compresso (.gz): usa un indirizzo non compresso', 'The XMLTV guide is compressed (.gz): use an uncompressed address');
  add('live.previewDemo', 'Anteprima non disponibile in demo', 'Preview not available in demo'); add('live.previewOff', 'Anteprima disattivata nelle impostazioni', 'Preview disabled in settings');
  add('live.previewLoading', 'Caricamento anteprima…', 'Loading preview…'); add('live.goTo', 'Canale {n}…', 'Channel {n}…');
  /* Catalog */ add('catalog.pick', 'Scegli una categoria a sinistra o cerca un titolo', 'Choose a category on the left or search for a title');
  add('catalog.noCats', 'Nessuna categoria', 'No categories'); add('catalog.loading', 'Caricamento…', 'Loading…'); add('catalog.empty', 'Nessun contenuto in questa categoria', 'No content in this category');
  add('catalog.noResults', 'Nessun risultato per la ricerca', 'No search results'); add('catalog.noFavorites', 'Nessun preferito: premi VERDE su un titolo', 'No favorites: press GREEN on a title');
  add('catalog.page', 'pagina {n} di {total}', 'page {n} of {total}');
  add('detail.play', 'Riproduci', 'Play'); add('detail.loadingPlot', 'Caricamento trama…', 'Loading plot…'); add('detail.noPlot', 'Trama non disponibile', 'No plot available');
  add('detail.demoPlot', 'Titolo dimostrativo.', 'Demo title.'); add('detail.genre', 'Genere', 'Genre'); add('detail.director', 'Regia', 'Director'); add('detail.cast', 'Cast', 'Cast'); add('detail.duration', 'Durata', 'Duration');
  /* Series */
  add('series.loading', 'Caricamento episodi…', 'Loading episodes…'); add('series.noEpisodes', 'Nessun episodio disponibile', 'No episodes available');
  add('series.error', 'Impossibile caricare gli episodi.', 'Unable to load episodes.'); add('series.season', 'Stagione {n}', 'Season {n}');
  add('series.episode', 'Episodio {n}', 'Episode {n}'); add('series.ep', 'E{n}', 'E{n}'); add('series.seasonEpisode', 'S{s} E{e}', 'S{s} E{e}');
  /* Lists */
  add('favorites.empty', 'Nessun preferito in questa sezione. Premi VERDE su un canale o un titolo per aggiungerlo.', 'No favorites here. Press GREEN on a channel or title to add it.');
  add('history.empty', 'Niente da riprendere: i film e gli episodi iniziati compaiono qui.', 'Nothing to resume: started movies and episodes appear here.');
  /* Guide */
  add('guide.category', 'Categoria', 'Category'); add('guide.pickCategory', 'Scegli una categoria', 'Choose a category'); add('guide.prev', '← 3 ore prima', '← 3 hours earlier');
  add('guide.now', 'Adesso', 'Now'); add('guide.next', '3 ore dopo →', '3 hours later →'); add('guide.loading', 'Caricamento…', 'Loading…');
  add('guide.noData', 'Programmazione non disponibile', 'No schedule available'); add('guide.noChannels', 'Nessun canale', 'No channels');
  /* Player */
  add('player.playPause', 'Play / Pausa', 'Play / Pause'); add('player.back30', '−30 s', '−30 s'); add('player.fwd30', '+30 s', '+30 s');
  add('player.chUp', 'CH +', 'CH +'); add('player.chDown', 'CH −', 'CH −'); add('player.nextEpisode', 'Episodio successivo', 'Next episode'); add('player.upNext', 'Prossimo episodio', 'Up next');
  add('player.audio', 'Audio', 'Audio'); add('player.subtitles', 'Sottotitoli', 'Subtitles'); add('player.info', 'Info', 'Info'); add('player.close', 'Chiudi', 'Close');
  add('player.favorite', '♡ Aggiungi ai preferiti', '♡ Add to favorites'); add('player.unfavorite', '♥ Togli dai preferiti', '♥ Remove from favorites');
  add('player.paused', 'In pausa', 'Paused'); add('player.noStream', 'Nessuno stream disponibile', 'No stream available');
  add('player.resumeFrom', 'Riprendi da {time}', 'Resume from {time}'); add('player.fromStart', 'Dall’inizio', 'From the beginning');
  add('player.nextIn', 'Prossimo episodio tra {n} s: {title} (INDIETRO per annullare)', 'Next episode in {n} s: {title} (BACK to cancel)');
  add('player.noNext', 'Nessun episodio successivo', 'No next episode'); add('player.noChannelNumber', 'Numero canale non trovato', 'Channel number not found');
  add('player.audioUnavailable', 'Questo TV non permette di scegliere la traccia audio da un’app web: viene usata quella predefinita.', 'This TV does not let web apps choose the audio track: the default track is used.');
  add('player.track', 'Traccia {n}', 'Track {n}'); add('player.subsOff', 'Disattivati', 'Off'); add('player.subsUrl', 'Carica sottotitoli da indirizzo (WebVTT o SRT)…', 'Load subtitles from address (WebVTT or SRT)…');
  add('player.subsUrlText', 'Indirizzo di un file .vtt o .srt (il server deve consentire CORS).', 'Address of a .vtt or .srt file (the server must allow CORS).');
  add('player.subsInvalid', 'File sottotitoli non valido', 'Invalid subtitle file'); add('player.subsUnavailable', 'Sottotitoli non disponibili (rete o CORS)', 'Subtitles unavailable (network or CORS)');
  add('player.msg.connecting', 'Connessione allo stream…', 'Connecting to the stream…'); add('player.msg.buffering', 'Caricamento…', 'Buffering…');
  add('player.msg.reconnecting', 'Riconnessione…', 'Reconnecting…'); add('player.msg.offline', 'Rete non disponibile: in attesa della connessione…', 'Network unavailable: waiting for connection…');
  add('player.msg.cycle', 'Nuovo tentativo di riconnessione…', 'Trying to reconnect again…'); add('player.msg.unavailable', 'Stream non disponibile. Riprova più tardi o verifica il provider.', 'Stream unavailable. Try again later or check the provider.');
  add('player.msg.decoder', 'Il TV non riesce a decodificare il video ({codec}).', 'The TV cannot decode the video ({codec}).');
  add('player.msg.pressPlay', 'Premi Play per avviare', 'Press Play to start'); add('player.msg.ended', 'Riproduzione terminata', 'Playback finished');
  /* Health */
  add('health.title', 'Stream Health', 'Stream Health'); add('health.intro', 'Statistiche locali delle ultime riproduzioni. Non misurano la disponibilità del provider né la velocità di Internet.', 'Local statistics of recent playback. They do not measure provider availability or Internet speed.');
  add('health.state', 'Stato', 'State'); add('health.format', 'Formato', 'Format'); add('health.startup', 'Avvio', 'Startup'); add('health.buffer', 'Buffer', 'Buffer');
  add('health.stalls', 'Interruzioni', 'Stalls'); add('health.attempts', 'Tentativi', 'Attempts'); add('health.reconnects', 'Riconnessioni', 'Reconnections'); add('health.lastError', 'Ultimo errore', 'Last error');
  add('health.score', 'Qualità osservata', 'Observed quality'); add('health.availability', 'Disponibilità', 'Availability'); add('health.meanBuffer', 'Buffer medio', 'Mean buffer');
  add('health.rate', 'Interruzioni/ora', 'Interruptions/hour'); add('health.downtime', 'Tempo perso', 'Downtime'); add('health.recovered', 'Recuperate', 'Recovered'); add('health.observed', 'Tempo osservato', 'Observed time');
  add('health.legend', 'Ultimi 60 minuti: verde riproduzione, rosso interruzione, grigio nessun dato. Pausa esclusa.', 'Last 60 minutes: green playing, red interrupted, grey no data. Pause excluded.');
  add('health.checkApi', 'Misura risposta del server', 'Measure server response'); add('health.apiTime', 'Risposta del server: {ms} ms', 'Server response: {ms} ms');
  add('health.apiDown', 'Server non raggiungibile', 'Server unreachable'); add('health.noProvider', 'Nessun provider collegato', 'No provider connected');
  add('health.none', 'Nessuna sessione registrata', 'No recorded sessions'); add('health.sessions', 'Ultime sessioni', 'Recent sessions');
  ['idle|inattivo|idle', 'connecting|connessione|connecting', 'playing|in riproduzione|playing', 'buffering|caricamento|buffering', 'paused|in pausa|paused',
    'retry-wait|nuovo tentativo|retrying', 'offline|rete assente|offline', 'failed|non riuscito|failed', 'stopped|fermato|stopped', 'suspended|sospeso|suspended',
    'ended|terminato|ended', 'awaiting-play|in attesa di Play|waiting for Play'].forEach(function (s) { var p = s.split('|'); add('health.st.' + p[0], p[1], p[2]); });
  /* Connection */
  add('connect.checking', 'Verifica della sorgente…', 'Checking the source…'); add('connect.loadingPlaylist', 'Lettura playlist: {n} voci…', 'Reading playlist: {n} entries…');
  add('connect.httpSkipped', '{n} voci HTTP ignorate per la regola «Solo HTTPS»', '{n} HTTP entries skipped by the “HTTPS only” rule');
  add('connect.err.hls', 'L’indirizzo è un singolo stream HLS, non una playlist IPTV.', 'The address is a single HLS stream, not an IPTV playlist.');
  add('connect.err.expired', 'L’abbonamento risulta scaduto.', 'The subscription has expired.'); add('connect.err.account', 'Account non attivo ({status}).', 'Account not active ({status}).');
  add('connect.err.credentials', 'Nome utente o password rifiutati dal server.', 'Username or password rejected by the server.');
  add('connect.err.empty', 'La playlist non contiene voci riproducibili.', 'The playlist has no playable entries.'); add('connect.err.playlist', 'Il file scaricato non è una playlist M3U.', 'The downloaded file is not an M3U playlist.');
  add('connect.err.url', 'Indirizzo non valido.', 'Invalid address.'); add('connect.err.size', 'Playlist troppo grande per il limite impostato (Impostazioni › Memoria).', 'Playlist larger than the configured limit (Settings › Memory).');
  add('connect.err.https', 'Il server usa HTTP: conferma l’uso di HTTP oppure usa un indirizzo HTTPS.', 'The server uses HTTP: confirm HTTP or use an HTTPS address.');
  add('connect.err.network', 'Server non raggiungibile. Controlla indirizzo e rete; alcuni provider bloccano le richieste dalle app TV (CORS).', 'Server unreachable. Check address and network; some providers block requests from TV apps (CORS).');
  /* Unlock and PIN */
  add('unlock.title', 'Sblocca provider', 'Unlock provider'); add('unlock.text', 'Inserisci la passphrase dell’archivio cifrato di «{name}».', 'Enter the passphrase of the encrypted vault of “{name}”.');
  add('unlock.passphrase', 'Passphrase', 'Passphrase'); add('unlock.ok', 'Sblocca', 'Unlock'); add('unlock.working', 'Decifratura in corso…', 'Decrypting…'); add('unlock.wrong', 'Passphrase errata', 'Wrong passphrase');
  add('pin.title', 'PIN controllo genitori', 'Parental control PIN'); add('pin.label', 'PIN', 'PIN'); add('pin.current', 'PIN attuale', 'Current PIN');
  add('pin.wrong', 'PIN errato', 'Wrong PIN'); add('pin.locked', 'Troppi tentativi: riprova tra 5 minuti', 'Too many attempts: try again in 5 minutes');
  add('pin.childBlocked', 'Contenuto non disponibile per questo profilo', 'Content not available for this profile');
  add('pin.newTitle', 'Nuovo PIN', 'New PIN'); add('pin.newText', 'Da 4 a 8 cifre. Serve per contenuti protetti, impostazioni e profili bambino.', '4 to 8 digits. Required for protected content, settings and child profiles.');
  add('pin.new', 'Nuovo PIN', 'New PIN'); add('pin.repeat', 'Ripeti PIN', 'Repeat PIN'); add('pin.format', 'Il PIN deve avere da 4 a 8 cifre', 'The PIN must have 4 to 8 digits');
  add('pin.mismatch', 'I due PIN non coincidono', 'The PINs do not match'); add('pin.saving', 'Salvataggio PIN…', 'Saving PIN…'); add('pin.set', 'PIN impostato', 'PIN set');
  add('pin.removed', 'PIN rimosso', 'PIN removed'); add('pin.removeChildFirst', 'Prima riporta ad amministratore i profili bambino', 'First change child profiles back to administrator');
  add('pin.needPin', 'Imposta prima un PIN', 'Set a PIN first'); add('pin.setup', 'Imposta PIN', 'Set PIN'); add('pin.change', 'Cambia PIN', 'Change PIN');
  add('pin.remove', 'Rimuovi PIN', 'Remove PIN'); add('pin.active', 'attivo', 'active'); add('pin.notSet', 'non impostato', 'not set');
  /* Parental */
  add('parental.title', 'Controllo genitori', 'Parental control'); add('parental.detail', 'Protegge tutti i contenuti o le categorie scelte', 'Protects all content or the chosen categories');
  add('parental.blockAll', 'Proteggi tutti i contenuti', 'Protect all content'); add('parental.blocked', 'Categorie protette', 'Protected categories');
  add('parental.blockedText', 'OK seleziona o deseleziona. Le categorie scelte richiedono il PIN.', 'OK selects or deselects. Chosen categories require the PIN.');
  add('parental.kind', 'Quale sezione?', 'Which section?'); add('parental.needProvider', 'Collega prima un provider', 'Connect a provider first');
  /* Families */
  add('family.title', 'Profilo familiare', 'Family profile'); add('family.detail', 'Preferiti, cronologia e preferenze separati', 'Separate favorites, history and preferences');
  add('family.default', 'Principale', 'Main'); add('family.admin', 'Amministratore', 'Administrator'); add('family.child', 'Bambino', 'Child'); add('family.current', 'in uso', 'in use');
  add('family.add', 'Nuovo profilo', 'New profile'); add('family.name', 'Nome', 'Name'); add('family.added', 'Profilo creato e attivato', 'Profile created and activated');
  add('family.use', 'Usa questo profilo', 'Use this profile'); add('family.rename', 'Rinomina', 'Rename'); add('family.makeChild', 'Rendi profilo bambino', 'Make child profile');
  add('family.makeAdmin', 'Rendi amministratore', 'Make administrator'); add('family.delete', 'Elimina profilo', 'Delete profile');
  add('family.deleteText', 'Eliminare «{name}» con i suoi preferiti e la sua cronologia?', 'Delete “{name}” with its favorites and history?'); add('family.switched', 'Profilo attivo: {name}', 'Active profile: {name}');
  /* Playlists */
  add('playlists.intro', 'Le tue sorgenti IPTV. OK su una voce per collegarla o modificarla.', 'Your IPTV sources. OK on an entry to connect or edit it.');
  add('playlists.introDemo', 'Aggiungi la tua playlist Xtream o M3U.', 'Add your Xtream or M3U playlist.');
  add('playlists.add', '+ Aggiungi playlist', '+ Add playlist'); add('playlists.disconnect', 'Scollega (demo)', 'Disconnect (demo)');
  add('playlists.legal', 'VIPTV WebOS non fornisce canali né abbonamenti. Usa solo sorgenti e contenuti che hai il diritto di vedere.', 'VIPTV WebOS provides no channels or subscriptions. Use only sources and content you are entitled to watch.');
  add('playlists.active', 'in uso', 'in use'); add('playlists.type', 'Tipo di playlist', 'Playlist type');
  add('playlists.typeXtream', 'Server, nome utente e password', 'Server, username and password'); add('playlists.typeM3u', 'Indirizzo di un file .m3u / .m3u8', 'Address of an .m3u / .m3u8 file');
  add('playlists.formXtream', 'Playlist Xtream Codes', 'Xtream Codes playlist'); add('playlists.formM3u', 'Playlist M3U', 'M3U playlist');
  add('playlists.formHint', 'Puoi anche incollare l’intero link get.php: nome utente e password vengono letti da lì.', 'You can also paste the full get.php link: username and password are read from it.');
  add('playlists.name', 'Nome', 'Name'); add('playlists.namePlaceholder', 'Es. Casa', 'E.g. Home'); add('playlists.server', 'Server', 'Server'); add('playlists.m3uUrl', 'Indirizzo playlist', 'Playlist address');
  add('playlists.username', 'Nome utente', 'Username'); add('playlists.password', 'Password', 'Password'); add('playlists.xmltv', 'Guida XMLTV (EPG)', 'XMLTV guide (EPG)'); add('playlists.optional', 'facoltativo', 'optional');
  add('playlists.err.url', 'Inserisci un indirizzo valido', 'Enter a valid address'); add('playlists.err.credentials', 'Inserisci nome utente e password', 'Enter username and password');
  add('playlists.err.xmltv', 'Indirizzo XMLTV non valido', 'Invalid XMLTV address'); add('playlists.err.passLength', 'Almeno 10 caratteri', 'At least 10 characters'); add('playlists.err.passMatch', 'Le passphrase non coincidono', 'The passphrases do not match');
  add('playlists.mode.title', 'Dove salvare le credenziali?', 'Where to keep the credentials?');
  add('playlists.mode.remember', 'Salva su questo TV', 'Save on this TV'); add('playlists.mode.rememberDetail', 'Collegamento automatico all’avvio. Non incluse nei backup.', 'Automatic connection at start. Not included in backups.');
  add('playlists.mode.vault', 'Cifra con passphrase', 'Encrypt with passphrase'); add('playlists.mode.vaultDetail', 'All’avvio viene chiesta la passphrase.', 'The passphrase is asked at start.');
  add('playlists.mode.session', 'Solo per questa sessione', 'This session only'); add('playlists.mode.sessionDetail', 'Dimenticate quando chiudi l’app.', 'Forgotten when the app closes.');
  add('playlists.vaultTitle', 'Passphrase dell’archivio', 'Vault passphrase'); add('playlists.vaultText', 'Almeno 10 caratteri. Senza passphrase le credenziali non si possono recuperare.', 'At least 10 characters. Without it the credentials cannot be recovered.');
  add('playlists.passphrase', 'Passphrase', 'Passphrase'); add('playlists.passphraseRepeat', 'Ripeti passphrase', 'Repeat passphrase');
  add('playlists.httpTitle', 'Connessione non cifrata', 'Unencrypted connection'); add('playlists.httpText', 'Il server usa HTTP: nome utente, password e video viaggiano in chiaro sulla rete. Continuare?', 'The server uses HTTP: username, password and video travel unencrypted. Continue?');
  add('playlists.httpOk', 'Usa HTTP', 'Use HTTP'); add('playlists.encrypting', 'Cifratura in corso…', 'Encrypting…');
  add('playlists.connected', 'Sorgente collegata', 'Source connected'); add('playlists.connectFailed', 'Collegamento non riuscito', 'Connection failed');
  add('playlists.connect', 'Collega', 'Connect'); add('playlists.reconnect', 'Ricollega', 'Reconnect'); add('playlists.unlock', 'Sblocca e collega', 'Unlock and connect');
  add('playlists.edit', 'Modifica', 'Edit'); add('playlists.rename', 'Rinomina', 'Rename'); add('playlists.duplicate', 'Duplica', 'Duplicate');
  add('playlists.forget', 'Dimentica credenziali salvate', 'Forget saved credentials'); add('playlists.forgetText', 'Le credenziali salvate su questo TV verranno cancellate. Preferiti e cronologia restano.', 'Credentials saved on this TV will be deleted. Favorites and history stay.');
  add('playlists.removeVault', 'Elimina archivio cifrato', 'Delete encrypted vault'); add('playlists.removeVaultText', 'Le credenziali cifrate verranno eliminate definitivamente.', 'The encrypted credentials will be permanently deleted.');
  add('playlists.delete', 'Elimina playlist', 'Delete playlist'); add('playlists.deleteText', 'Eliminare «{name}» con preferiti, cronologia e ordine personalizzato?', 'Delete “{name}” with favorites, history and custom order?');
  add('playlists.demoOn', 'Modalità demo attiva', 'Demo mode on');
  /* Settings */
  add('settings.locked', 'Le impostazioni sono protette dal PIN del controllo genitori.', 'Settings are protected by the parental control PIN.'); add('settings.unlock', 'Sblocca con PIN', 'Unlock with PIN');
  add('settings.saved', 'Impostazione salvata', 'Setting saved'); add('settings.general', 'Generale', 'General'); add('settings.language', 'Lingua del menu', 'Menu language'); add('settings.theme', 'Tema', 'Theme');
  add('theme.light', 'Chiaro', 'Light'); add('theme.lightDetail', 'Grigio chiaro e bianco', 'Light grey and white');
  add('theme.sand', 'Sabbia', 'Sand'); add('theme.sandDetail', 'Toni caldi chiari, color sabbia', 'Light warm sandy tones');
  add('theme.black', 'Nero', 'Black'); add('theme.blackDetail', 'Nero puro, ideale per TV OLED e stanze buie', 'Pure black, ideal for OLED TVs and dark rooms');
  add('settings.playlists', 'Playlist', 'Playlists'); add('settings.playlistsDetail', 'Aggiungi, modifica o collega le tue playlist Xtream e M3U', 'Add, edit or connect your Xtream and M3U playlists');
  add('settings.liveHistory', 'TV in diretta in «Continua a guardare»', 'Live TV in “Continue watching”'); add('settings.liveHistoryDetail', 'Mostra gli ultimi canali visti per riaprirli subito', 'Shows the last channels watched to reopen them quickly');
  add('history.liveAt', 'TV in diretta · {time}', 'Live TV · {time}');
  add('welcome.title', 'Benvenuto in VIPTV WebOS', 'Welcome to VIPTV WebOS'); add('welcome.text', 'Aggiungi la tua playlist per iniziare. Scegli il tipo che ti ha dato il tuo fornitore.', 'Add your playlist to get started. Choose the type your provider gave you.');
  add('welcome.xtream', 'Server, nome utente e password', 'Server, username and password'); add('welcome.m3u', 'Indirizzo di un file .m3u o .m3u8', 'Address of an .m3u or .m3u8 file');
  add('welcome.language', 'Lingua', 'Language');
  add('welcome.skip', 'Salta per ora', 'Skip for now'); add('welcome.later', 'Potrai aggiungere le playlist in qualsiasi momento da Impostazioni › Playlist.', 'You can add playlists at any time from Settings › Playlists.');
  add('theme.graphite', 'Grafite', 'Graphite'); add('theme.graphiteDetail', 'Grigio medio neutro: meno luce la sera', 'Neutral mid grey: less light at night');
  add('settings.accent', 'Colore d’accento', 'Accent colour');
  add('accent.teal', 'Verde acqua (predefinito)', 'Teal (default)'); add('accent.green', 'Verde', 'Green'); add('accent.coral', 'Corallo', 'Coral'); add('accent.red', 'Rosso', 'Red');
  add('accent.pink', 'Rosa', 'Pink'); add('accent.violet', 'Viola', 'Violet'); add('accent.orange', 'Arancio', 'Orange'); add('accent.mono', 'Bianco / grafite (neutro)', 'White / graphite (neutral)');
    add('settings.playback', 'Riproduzione', 'Playback'); add('settings.liveFormat', 'Formato TV in diretta', 'Live TV format'); add('settings.vodFormat', 'Formato film e serie', 'Movie and series format');
  add('settings.liveHlsFirst', 'HLS, poi MPEG-TS', 'HLS, then MPEG-TS'); add('settings.liveTsFirst', 'MPEG-TS, poi HLS', 'MPEG-TS, then HLS'); add('settings.liveHlsOnly', 'Solo HLS', 'HLS only'); add('settings.liveTsOnly', 'Solo MPEG-TS', 'MPEG-TS only');
  add('settings.vodMp4', 'Estensione del provider, poi MP4', 'Provider extension, then MP4'); add('settings.vodHls', 'Estensione del provider, poi HLS', 'Provider extension, then HLS'); add('settings.vodMkv', 'Estensione del provider, poi MKV', 'Provider extension, then MKV');
  add('settings.preview', 'Anteprima video in TV in diretta', 'Video preview in Live TV'); add('settings.previewDetail', 'Disattivala sui TV più lenti', 'Turn it off on slower TVs');
  add('settings.autoNext', 'Episodio successivo automatico', 'Automatic next episode'); add('item.watched', 'Visto', 'Watched'); add('settings.upNext', 'Popup «Prossimo episodio»', '“Up next” card'); add('settings.upNextValue', '{n} s prima della fine', '{n} s before the end'); add('settings.upNextDetail', 'Quanto prima della fine di un episodio compare il riquadro', 'How long before the end of an episode the card appears');
  add('settings.continuous', 'Riconnessione automatica', 'Automatic reconnection'); add('settings.continuousDetail', 'Ritenta senza fermarsi se un canale cade', 'Keeps retrying when a channel drops');
  add('settings.alternative', 'Canale alternativo automatico', 'Automatic alternative channel'); add('settings.alternativeDetail', 'Prova canali con stesso nome e stesso ID EPG', 'Tries channels with the same name and EPG ID');
  add('settings.home', 'Home', 'Home'); add('settings.memory', 'Memoria e rete', 'Memory and network');
  add('settings.cacheLimit', 'Categorie tenute in memoria', 'Categories kept in memory'); add('settings.cacheMiB', 'Memoria per i cataloghi', 'Memory for catalogs');
  add('settings.m3uMiB', 'Limite playlist M3U', 'M3U playlist limit'); add('settings.m3uDetail', 'Memoria massima per la playlist M3U; oltre, il caricamento si ferma per non bloccare il TV', 'Maximum memory for the M3U playlist; beyond it loading stops so the TV does not freeze');
  add('settings.httpsOnly', 'Solo HTTPS per loghi, EPG e voci M3U', 'HTTPS only for logos, EPG and M3U entries'); add('settings.httpsDetail', 'Le credenziali seguono sempre il protocollo del server', 'Credentials always follow the server protocol');
  add('settings.reconnectNeeded', 'Effetto al prossimo collegamento', 'Applies at next connection'); add('settings.clearHistory', 'Cancella cronologia e posizioni', 'Clear history and positions');
  add('settings.clearHistoryText', 'Cancellare «Continua a guardare» e le posizioni di ripresa del profilo in uso?', 'Clear “Continue watching” and resume positions of the current profile?');
  add('settings.about', 'Informazioni', 'About'); add('settings.connected', 'Collegato', 'Connected'); add('settings.resolution', 'Risoluzione interfaccia', 'Interface resolution'); add('settings.storage', 'Memoria usata', 'Storage used');
  add('settings.legal', 'Nessuna pubblicità né telemetria. Il meteo, se attivo, usa Open-Meteo.', 'No ads or telemetry. Weather, when enabled, uses Open-Meteo.');
  add('settings.reset', 'Ripristino completo', 'Full reset'); add('settings.resetText', 'Eliminare playlist, credenziali, preferiti, cronologia e impostazioni da questo TV? Le copie di backup sul TV restano.', 'Delete playlists, credentials, favorites, history and settings from this TV? Backup copies on the TV are kept.');
  add('settings.resetOk', 'Elimina tutto', 'Delete everything'); add('settings.resetDone', 'App ripristinata', 'App reset');
  /* Weather */
  add('weather.show', 'Meteo nella Home', 'Weather on Home'); add('weather.detail', 'Servizio Open-Meteo, senza account', 'Open-Meteo service, no account');
  add('weather.city', 'Località', 'Location'); add('weather.cityText', 'Nome della città', 'City name'); add('weather.choose', 'Scegli la località', 'Choose the location');
  add('weather.notFound', 'Località non trovata', 'Location not found'); add('weather.failed', 'Servizio meteo non raggiungibile', 'Weather service unreachable'); add('weather.notSet', 'non impostata', 'not set');
  /* Backup */
  add('backup.title', 'Backup', 'Backup'); add('backup.intro', 'Il backup contiene playlist (senza credenziali salvate), preferiti, cronologia e impostazioni. Il PIN non è incluso.', 'The backup contains playlists (without saved credentials), favorites, history and settings. The PIN is not included.');
  add('backup.createLocal', 'Crea copia sul TV', 'Create copy on the TV'); add('backup.restoreLocal', 'Ripristina copia dal TV', 'Restore copy from the TV');
  add('backup.passTitle', 'Passphrase del backup', 'Backup passphrase'); add('backup.passOptionalText', 'Facoltativa (almeno 10 caratteri): se la inserisci, il backup viene cifrato. Lascia vuoto per non cifrare.', 'Optional (at least 10 characters): if set, the backup is encrypted. Leave empty for no encryption.');
  add('backup.passText', 'Inserisci la passphrase usata per creare il backup.', 'Enter the passphrase used to create the backup.');
  add('backup.creating', 'Creazione backup…', 'Creating backup…'); add('backup.created', 'Copia salvata sul TV (massimo 3 copie)', 'Copy saved on the TV (3 copies max)');
  add('backup.noSpace', 'Spazio insufficiente per la copia sul TV', 'Not enough space for the copy on the TV'); add('backup.failed', 'Backup non riuscito', 'Backup failed');
  add('backup.noSnapshots', 'Nessuna copia salvata sul TV', 'No copies saved on the TV'); add('backup.snapshots', 'Copie sul TV', 'Copies on the TV'); add('backup.snapshot', 'Copia', 'Copy');
  add('backup.encrypted', 'cifrata', 'encrypted'); add('backup.plain', 'non cifrata', 'not encrypted'); add('backup.deleteSnapshot', 'Elimina copia', 'Delete copy'); add('backup.deleted', 'Copia eliminata', 'Copy deleted');
  add('backup.verifying', 'Verifica del backup…', 'Verifying backup…'); add('backup.restoreTitle', 'Ripristinare il backup?', 'Restore the backup?');
  add('backup.restoreText', 'Playlist, preferiti, cronologia e impostazioni attuali verranno sostituiti. Il PIN attuale resta.', 'Current playlists, favorites, history and settings will be replaced. The current PIN stays.');
  add('backup.restoreOk', 'Ripristina', 'Restore'); add('backup.restored', 'Backup ripristinato', 'Backup restored'); add('backup.invalid', 'Backup non valido', 'Invalid backup');
  add('backup.wrongPass', 'Passphrase errata', 'Wrong passphrase'); add('backup.corrupt', 'Backup danneggiato', 'Backup corrupted'); add('backup.passRequired', 'Questo backup richiede la passphrase', 'This backup requires the passphrase');

  /* Move mode, Replay, picture format, sleep timer, connection */
  add('err.url', 'Indirizzo non valido.', 'Invalid address.');
  add('home.connecting', 'Collegamento a «{name}» in corso…', 'Connecting to “{name}”…');
  add('home.refreshFailed', 'Aggiornamento non riuscito:', 'Refresh failed:');
  add('start.retrying', 'Provider non raggiungibile: nuovo tentativo tra {n} s', 'Provider unreachable: retrying in {n} s');
  add('move.started', 'Sposta con le frecce, OK per confermare, INDIETRO per annullare', 'Move with the arrows, OK to confirm, BACK to cancel');
  add('move.arrows', 'Frecce: sposta', 'Arrows: move');
  add('move.ok', 'OK: conferma', 'OK: confirm');
  add('move.back', 'INDIETRO: annulla', 'BACK: cancel');
  add('move.saved', 'Nuovo ordine salvato', 'New order saved');
  add('move.cancelled', 'Spostamento annullato', 'Move cancelled');
  add('hint.replay', 'Replay', 'Replay');
  add('replay.badge', 'REPLAY', 'REPLAY');
  add('replay.title', 'Replay · {name}', 'Replay · {name}');
  add('replay.loading', 'Caricamento programmi registrati…', 'Loading recorded programmes…');
  add('replay.none', 'Nessun programma disponibile in replay', 'No programmes available for replay');
  add('replay.unavailable', 'Replay non disponibile per questo canale', 'Replay not available for this channel');
  add('guide.watchLive', 'Guarda in diretta', 'Watch live');
  add('guide.watchChannel', 'Vai al canale', 'Go to channel');
  add('guide.replay', 'Guarda in replay', 'Watch replay');
  add('guide.past', 'Già trasmesso', 'Already aired');
  add('guide.future', 'In programma', 'Coming up');
  add('guide.noDescription', 'Nessuna descrizione disponibile', 'No description available');
  add('player.aspect', 'Formato', 'Format');
  add('aspect.contain', 'Adatta', 'Fit');
  add('aspect.cover', 'Riempi', 'Fill');
  add('aspect.fill', 'Estendi', 'Stretch');
  add('settings.aspect', 'Formato immagine', 'Picture format');
  add('settings.aspectDetail', 'Adatta mostra tutta l’immagine; Riempi taglia i bordi; Estendi la deforma', 'Fit shows the whole picture; Fill crops the edges; Stretch distorts it');
  add('player.sleep', 'Timer', 'Timer');
  add('sleep.title', 'Timer di spegnimento', 'Sleep timer');
  add('sleep.off', 'Disattivato', 'Off');
  add('sleep.left', 'Spegnimento tra {n} min', 'Turning off in {n} min');
  add('sleep.set', 'VIPTV WebOS si chiuderà tra {n} minuti', 'VIPTV WebOS will close in {n} minutes');
  add('sleep.cancelled', 'Timer di spegnimento annullato', 'Sleep timer cancelled');
  add('sleep.warnTitle', 'Spegnimento', 'Turning off');
  add('sleep.warnText', 'VIPTV WebOS si chiude tra {n} s.', 'VIPTV WebOS closes in {n} s.');
  add('sleep.keep', 'Continua a guardare', 'Keep watching');
  add('health.apiM3u', 'Disponibile solo per Xtream: la playlist M3U è già in memoria', 'Xtream only: the M3U playlist is already in memory');

  /* Themes added later and default accent */
  add('theme.slate', 'Ardesia', 'Slate');
  add('theme.slateDetail', 'Grigio con una punta d’azzurro, mai blu', 'Grey with a hint of blue, never blue');
  add('theme.sage', 'Salvia', 'Sage');
  add('theme.sageDetail', 'Grigio verde, rilassante', 'Green grey, relaxing');
  add('theme.mocha', 'Moka', 'Mocha');
  add('theme.mochaDetail', 'Marrone caldo, avvolgente', 'Warm brown, cosy');
  add('theme.plum', 'Prugna', 'Plum');
  add('theme.plumDetail', 'Grigio violaceo, si abbina al viola', 'Purple grey, pairs with violet');
  add('theme.pearl', 'Perla', 'Pearl');
  add('theme.pearlDetail', 'Grigio perla chiaro, più morbido di Chiaro', 'Light pearl grey, softer than Light');

  /* Explanations of the memory settings */
  add('settings.cacheLimitDetail', 'Categorie Xtream già aperte che si riaprono subito, senza riscaricarle', 'Opened Xtream categories that reopen instantly, without downloading again');
  add('settings.cacheMiBDetail', 'Spazio massimo per quelle categorie; una più grande si apre ma non viene conservata', 'Maximum space for those categories; a larger one opens but is not kept');

  /* Default accent: teal */

  /* Search in Movies/Series */
  add('catalog.searchMovies', 'Cerca tra tutti i film', 'Search all movies');
  add('catalog.searchSeries', 'Cerca tra tutte le serie', 'Search all series');
  add('catalog.searching', 'Ricerca in corso…', 'Searching…');

  /* Live codecs */
  add('health.codecs', 'Codec', 'Codecs');

  /* Live codecs */
  add('player.msg.codec', 'Il TV non riesce a riprodurre questo canale: formato {codec} non supportato in questa modalità e nessuna alternativa ha funzionato.', 'The TV cannot play this channel: {codec} is not supported in this mode and no alternative worked.');

  /*  */

  /* Synchronisation (Supabase) */
  add('sync.title', 'Sincronizzazione', 'Synchronisation');
  add('sync.intro', 'Continua a guardare e i segni VISTO restano uguali su tutti i dispositivi dove accedi con lo stesso account (VIPTV WebOS e VIPTV AndroidTV), per ogni playlist e profilo. Senza Internet l\'app funziona lo stesso.', 'Continue watching and the WATCHED marks stay the same on every device where you sign in with the same account (VIPTV WebOS and VIPTV AndroidTV), for each playlist and profile. Without Internet the app works anyway.');
  add('sync.now', 'Sincronizza ora', 'Sync now');
  add('sync.st.waiting', 'In attesa di una playlist collegata', 'Waiting for a connected playlist');
  add('sync.st.syncing', 'In corso…', 'In progress…');
  add('sync.st.ok', 'Ultima: {time}', 'Last: {time}');
  add('sync.err.setup', 'Funzioni non trovate: esegui lo script SQL in Supabase', 'Functions not found: run the SQL script in Supabase');
  add('sync.err.key', 'Chiave non accettata da Supabase', 'Key not accepted by Supabase');
  add('sync.err.network', 'Supabase non raggiungibile', 'Supabase cannot be reached');
  add('sync.err.other', 'Errore di sincronizzazione', 'Synchronisation error');
  add('sync.done', 'Sincronizzazione completata', 'Synchronisation complete');

  /* Synchronisation v2 (account, devices, code/QR) */
  add('sync.login', 'Accedi', 'Sign in');
  add('sync.loginDetail', 'Email e password, le stesse su ogni dispositivo', 'Email and password, the same on every device');
  add('sync.signIn', 'Accedi', 'Sign in');
  add('sync.signUp', 'Crea account', 'Create account');
  add('sync.email', 'Email', 'Email');
  add('sync.password', 'Password', 'Password');
  add('sync.account', 'Account', 'Account');
  add('sync.signOut', 'Esci da questo dispositivo', 'Sign out of this device');
  add('sync.signedIn', 'Accesso eseguito: {email}', 'Signed in: {email}');
  add('sync.err.auth', 'Email o password non corrette', 'Wrong email or password');
  add('sync.err.confirm', 'Conferma l\'indirizzo email con il link che hai ricevuto, poi accedi', 'Confirm your email address with the link you received, then sign in');
  add('sync.err.device', 'Questo dispositivo è stato scollegato: accedi di nuovo', 'This device was signed out: sign in again');
  add('sync.err.exists', 'Esiste già un account con questa email: controlla la password', 'An account with this email already exists: check the password');
  add('sync.err.password', 'Password troppo corta (almeno 6 caratteri)', 'Password too short (at least 6 characters)');

  /* Synchronisation */
  add('sync.accountDetail', 'OK per uscire da questo dispositivo', 'OK to sign out of this device');
  add('sync.signOutText', 'La sincronizzazione si ferma su questo dispositivo ({email}). La cronologia resta.', 'Synchronisation stops on this device ({email}). The history stays.');
  add('sync.noAccount', 'Se non hai ancora un account, puoi crearlo adesso con questa email e questa password.', 'If you do not have an account yet, you can create it now with this email and password.');
  add('sync.retry', 'Riprova', 'Try again');
  add('sync.signingIn', 'Accesso in corso…', 'Signing in…');
  add('sync.err.email', 'Indirizzo email non valido', 'Invalid email address');

  /* Synchronisation: Supabase project */
  add('sync.setup', 'Collega Supabase', 'Connect Supabase');
  add('sync.setupDetail', 'Indirizzo del progetto e chiave pubblica, una volta sola', 'Project address and public key, only once');
  add('sync.setupText', 'Li trovi in Supabase › Project Settings › API Keys. Per l\'indirizzo basta il nome del progetto (es. abcd).', 'Find them in Supabase › Project Settings › API Keys. For the address the project name is enough (e.g. abcd).');
  add('sync.url', 'Indirizzo del progetto', 'Project address');
  add('sync.key', 'Chiave pubblica (publishable)', 'Public key (publishable)');
  add('sync.project', 'Progetto Supabase', 'Supabase project');
  add('sync.projectDetail', 'OK per cambiarlo', 'OK to change it');
  add('sync.checking', 'Verifica in corso…', 'Checking…');
  add('sync.connected', 'Supabase collegato', 'Supabase connected');
  add('sync.err.url', 'Indirizzo non valido (es. abcd.supabase.co)', 'Invalid address (e.g. abcd.supabase.co)');
  add('sync.err.keyMissing', 'Inserisci la chiave pubblica', 'Enter the public key');

  var lang = 'en';
  var LANGS = [{ code: 'en', name: 'English', locale: 'en-GB' }, { code: 'it', name: 'Italiano', locale: 'it-IT' }, { code: 'es', name: 'Español', locale: 'es-ES' },
    { code: 'de', name: 'Deutsch', locale: 'de-DE' }, { code: 'fr', name: 'Français', locale: 'fr-FR' }, { code: 'nl', name: 'Nederlands', locale: 'nl-NL' },
    { code: 'ar', name: 'العربية', locale: 'ar-u-nu-latn' }, { code: 'sq', name: 'Shqip', locale: 'sq-AL' }];
  var locales = {};
  LANGS.forEach(function (l) { locales[l.code] = l.locale; });
  /* Plural categories (CLDR, simplified): Arabic has six forms, French treats 0 as singular. */
  function category(code, n) {
    n = Math.abs(Number(n) || 0);
    if (code === 'ar') {
      var m = n % 100;
      return n === 0 ? 'zero' : n === 1 ? 'one' : n === 2 ? 'two' : (m >= 3 && m <= 10) ? 'few' : (m >= 11 && m <= 99) ? 'many' : 'other';
    }
    if (code === 'fr') return n < 2 ? 'one' : 'other';
    return n === 1 ? 'one' : 'other';
  }
  function format(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, function (all, k) {
      if (!has.call(vars, k)) return all;
      var v = vars[k];
      return typeof v === 'number' && isFinite(v) ? v.toLocaleString(locales[lang]) : String(v);
    });
  }
  function t(key, vars) {
    var d = T[lang] || T.en, s = has.call(d, key) ? d[key] : (has.call(T.en, key) ? T.en[key] : key);
    if (typeof s === 'object') s = s.other;
    return format(s, vars);
  }
  window.VIPTVI18n = {
    t: t,
    plural: function (key, n, vars) {
      var d = (T[lang] && T[lang][key]) || T.en[key];
      if (!d || typeof d !== 'object') return t(key, vars);
      var c = category(T[lang] && T[lang][key] ? lang : 'en', n);
      return format(d[c] || d.other, Object.assign({ n: Number(n) || 0 }, vars || {}));
    },
    /* Registers a language dictionary (js/lang/*.js). Missing keys fall back to English. */
    define: function (code, dict) { T[code] = dict; },
    languages: function () { return LANGS.filter(function (l) { return !!T[l.code]; }); },
    languageName: function (code) { var l = LANGS.filter(function (x) { return x.code === code; })[0]; return l ? l.name : code; },
    detect: function () {
      var nav = String(window.navigator && (navigator.language || navigator.userLanguage) || 'en').toLowerCase().slice(0, 2);
      return T[nav] ? nav : 'en';
    },
    setLang: function (code) {
      lang = T[code] ? code : 'en';
      var el = typeof document !== 'undefined' && document.documentElement;
      if (el) {
        el.setAttribute('lang', lang);
        if (typeof el.className === 'string') el.className = el.className.replace(/\blang-[a-z]+\b/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '') + ' lang-' + lang;
      }
    },
    locale: function () { return locales[lang]; },
    get lang() { return lang; },
    has: function (key) { return has.call(T.it, key) && has.call(T.en, key); },
    keys: function () { var out = {}; Object.keys(T).forEach(function (c) { out[c] = Object.keys(T[c]); }); return out; },
    dictionary: function (code) { return T[code] || null; },
    category: category
  };
}(window));
