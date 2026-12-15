# VIPTV WebOS 1.0 — test report

App ID `com.viptv.app`, version 1.0 (`1.0.0`), declared resolution 1920×1080.

## Results

| Suite | Command | Result |
|---|---|---|
| Syntax | `node --check` on every JS file | PASS |
| webOS 4.0 compatibility (Chromium 53) | `node tests/compat-check.js` | PASS: strict ES5 parsing (acorn), Content-Security-Policy with `file:` next to `'self'` (otherwise a black screen on webOS 4), `iconColor` equal to the icon background (no coloured frame in the webOS 4 menu), `requiredACG` declared for the LG Content Store, no API or CSS property newer than Chromium 53, `boot.js` version equal to `appinfo.json` |
| Unit | `node tests/core.test.js` | 50/50 PASS |
| End-to-end | `python tests/e2e_test.py` | 31/31 PASS: headless Chromium, simulated remote control, fake Xtream/M3U/XMLTV server, real playback of a WebM clip |
| Interface | `python tests/ui_test.py` | 18/18 PASS: `<video>` driven by the test (duration and playhead), fake Xtream server with series of 2 and 12 seasons |
| Database | `python tests/supabase_test.py` | 9/9 PASS: `supabase/viptv_sync.sql` on PostgreSQL 16 with roles and `auth.uid()` as in Supabase |

## What the tests cover

- **Sync (Supabase)**:
  - part-by-part merge of the histories (item, position, WATCHED, removal, clearing), independent of the order and repeatable;
  - project from Settings (short address accepted, https only, key and script checked before saving) or from `config.js`, fields of earlier versions discarded; sign-in and device token, times on the server clock (100 s offset in the unit test, 50 s in the end-to-end test), an old position arriving late does not overwrite the new one, incremental download, second device with the same account, queue of changes while offline, sign-out revoking only that device's token;
  - in the browser: without a project, only **Connect Supabase** (one form, missing or wrong key refused, then the sign-in opens by itself); with the project, **Sign in** and **Supabase project**; wrong password → **Create account** / **Try again** (the email stays); after signing in, only **Account** and **Sync now**; sent within a few seconds after a pause; sign-out with confirmation; new account created from the sign-in;
  - SQL script on PostgreSQL 16: old position refused, future time clamped, WATCHED merged without losing the title, second TV with the same account, revoked device refused, direct access to the tables denied, registration only after signing in, live channels not accepted, linking functions of the earlier version removed. Upgrading from an earlier script that was already run is also verified (tables and data are kept).

- **Features aligned with VIPTV AndroidTV 1.0**: Home mosaic; password eye button; search above the categories; series page (header, season tabs even with 12 seasons, episode cards); progress bar with a cursor (jump on release, BACK cancels); movie and channel that cannot be decoded, with a message and no endless retries; Up next (90 s and 150 s, above the bar when the controls are open, never on movies, sagas or live TV); Continue watching (preview, movies then series, confirmation with BLUE); WATCHED on episodes and movies; Magic Remote wheel on the seasons and clickable episode arrows; favorites and "watched" history in the backup.

- **Sources**: incremental M3U parser (`#EXTGRP` before or after `#EXTINF`, entries without a group localized), compact entries with shared address prefixes and restore from the cache, limit on the memory of the entries, Xtream client, rows reduced to the fields used, expired or disabled accounts.
- **Network**: request queue, limits, redirects, malformed address told apart from the HTTPS rule, error pages never passed to the parser.
- **Memory and data**:
  - credentials (saved, encrypted, session only);
  - encrypted and plain backups, strict validation;
  - copies on the TV;
  - category cache (large categories open without entering the cache);
  - M3U cache only with saved credentials.
- **XMLTV guide**: only the playlist's channels, truncated descriptions, no new download for 15 minutes after an error.
- **Start-up with the provider down**: repeated attempts with a visible state, immediate attempt on the `online` event.
- **Refresh catalog**: the M3U playlist is downloaded again.
- **Channel number**: only the channel's own number, also in other categories.
- **Editing a playlist**: the profile stays the same.
- **Search in Movies**: results from all categories from the third letter, every word searched, the field stays selected (keyboard open), OK goes to the first result.
- **Forms**: OK moves to the next field and, after the last one, to the main button; a click outside the box leaves the field. Playlists top bar with Home only.
- **Move mode** and **compact order**: also on random permutations.
- **Replay**:
  - archive window;
  - `timeshift` URL in server time;
  - GREEN key and programme card in the Guide.
- **Live TS channels**: an H.264/AAC MPEG-TS stream sent in real time without a length (like Xtream's `/live/…/N.ts`). With `video.src`, Chromium stays on “Connecting…”, the same symptom seen on the TV; with mpegts.js the video starts (320×180, `blob:` source). HLS refused → TS through MSE; the way that worked is tried first; formats allowed by the account (`allowed_output_formats`); classification of M3U entries and HLS derived from entries in Xtream format. H.265 channel: the codec refused by MSE is detected at once (`addSourceBuffer` message or stream information), the other ways are tried and in the end a message with the codec appears instead of retrying for ever.
- **Player**:
  - preview taken over by the player without reconnecting;
  - zapping, channel number;
  - picture format, sleep timer, SRT → WebVTT;
  - reconnection and resume.
- **Interface**: welcome screen and languages, parental control, nine themes and accent (Teal by default), “Powered by Pane&Ví” signature (embedded font loaded, at the bottom right, never covered by the key hints), logo that changes colour with the theme and accent, focus never lost, scaling for other window sizes, full reset, no JavaScript errors.

## Not verified

- Test on a real TV: LG OLED55C8PLA (webOS 4.4, Chrome 53), start-up up to the welcome screen after the Content-Security-Policy fix (made and verified on the TV by the user). The other features still have to be tried on the TV (list below).
- Replay was tested against a fake server: the format of the `timeshift` URLs and the time zone have to be checked with your own provider.
- The picture format uses `object-fit`: it has to be checked that the TV's hardware video plane respects it.
- Handing the `<video>` over from the preview to the player has to be checked on the hardware decoder.
- IndexedDB (M3U cache) is not available in the unit-test environment: the logic is tested with a stand-in, the browser integration with the end-to-end session.
- Codecs on the TV: which codecs MSE accepts (H.265, AC-3, E-AC-3) depends on the model; for the refused channels the provider has to offer HLS (`.m3u8`).
- Sync with a real Supabase project: tested with equivalent Auth and functions on the test server and with the SQL script on PostgreSQL 16, not on the Supabase service. To be checked: Supabase Auth confirmation emails, sending in the background when webOS suspends or closes the app (`visibilitychange`/`pagehide`: a request started at that moment may not arrive; in that case it is sent at the next start).
- mpegts.js on the TV: to be checked on webOS 4 (Chromium 53) and 6, with HD/FHD channels (the remuxing runs on the main thread) and with your own provider's stream (download with `fetch`; CORS not applied to installed apps: to be confirmed).
- Very large M3U playlists: memory was measured in desktop Chromium with a synthetic playlist of 315,000 entries (154 → 89 MiB); the real limit of the TV depends on the model.
- webOS virtual keyboard: that it closes when the field loses the focus (behaviour expected from webOS) has to be confirmed on the TV.
- The Spanish, German, French, Dutch, Arabic and Albanian translations have not been reviewed by native speakers.
- **To try on the TV**:
  - installation;
  - start-up on webOS 4.x and on a recent version;
  - Live (HLS and TS), VOD and Replay playback;
  - preview and switch to the player;
  - EPG with your own provider's XMLTV;
  - copies on the TV and restore;
  - suspend/resume (Home key on the remote);
  - sleep timer until the app closes.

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
