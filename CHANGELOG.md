# Changelog

## 1.0 — first release of VIPTV WebOS

For LG TVs with webOS 4.0 and later (Chromium 53). Features aligned with VIPTV AndroidTV 1.0.

- **Channels from the Live TV preview (webOS)**: the full-screen player opens its own `<video>` instead of moving the preview's one. When it was moved in the page, Chromium 53 paused it (the channel started frozen) and the TV kept the picture prepared for the small box, blurry at full screen.
- **Simpler first setup**: a new playlist is saved on the TV without asking how to keep the credentials (the choice stays in Edit). With the Magic Remote, a button pressed while typing in a field (e.g. **Next**) works on the first press: before, the TV keyboard closed, the page moved and the click was lost, leaving the form open.
- **Icon in the webOS 4 menu**: `iconColor` in `appinfo.json` is now the cream of the icon background (`#f4efe3`) instead of the purple `#9b7cf4`, which drew a purple frame around the logo.
- **Ready for the LG Content Store**: `appinfo.json` declares `"requiredACG": []` (VIPTV uses no Luna API), as required for publication; `tests/compat-check.js` checks it.
- **Start-up on webOS 4.x** (Chromium 53, e.g. LG OLED C8): the Content-Security-Policy also allows `file:` next to `'self'`. On that browser `'self'` does not cover the `file://` pages of installed apps: scripts and styles were blocked and the screen stayed black. Inline code and external content are still blocked.
- **Sources**: Xtream Codes and M3U/M3U8 playlists, with optional XMLTV. Credentials saved on the TV, encrypted with a passphrase, or kept for the session only.
- **Home**: date, time, optional weather, subscription expiry, Refresh catalog, Settings.
- **Live TV**: categories, channels, video preview and guide. From the preview to full screen without reconnecting. Channel number and zapping with a 0.4 s delay.
- **Replay** (Xtream, channels with an archive): YELLOW key in Live TV and programme card in the Guide.
- **Movies and Series**: paged grid, search across the whole section from the third letter with the keyboard open, movie details, seasons and episodes, automatic next episode.
- **Move mode** (RED) for categories, channels, titles and favorites. Only the part of the order that changes is saved.
- **Live TS channels** with mpegts.js (MSE): Xtream `.ts` and M3U channels; the formats allowed by the account are respected; the way that works is remembered. Codecs that MSE refuses (H.265, Dolby) are detected from the stream: the app switches at once to the HLS of the same channel; Codec row in the Info panel.
- **Player**: OSD, resume from the saved position, automatic reconnection, picture format, sleep timer, WebVTT/SRT subtitles, Stream Health.
- **Favorites** (GREEN), **Continue watching**, **TV guide** with 8 channels × 3 hours.
- **Family profiles** and parental control with a PIN: protected categories or all content.
- **Interface**:
  - nine themes (Graphite, Slate, Sage, Mocha, Plum, Black, Pearl, Light, Sand) and an accent colour, Teal by default;
  - vector logo that changes colour with the theme and accent; launcher icons with the teal V monogram;
  - “Powered by Pane&Ví” signature at the bottom right;
  - forms: OK moves to the next field, a pointer click outside the field closes the keyboard;
  - eight languages, starting with the TV's language on first launch;
  - 1920×1080, compatible with webOS 4.0 and later.
- **Backup copies on the TV**, encrypted too.
- **Memory**:
  - XMLTV guide parsed while it downloads and limited to the playlist's channels;
  - large M3U playlists: compact entries (shared address prefixes), limit on the memory of the entries rather than on the file size (128 MiB by default, up to 256);
  - M3U playlists cached in IndexedDB;
  - large categories shown without filling the cache.
- **Series page**: header with poster, plot, genre, rating and backdrop; seasons as tabs that scroll horizontally; episodes as cards with image, duration, plot and progress; episode thumbnails looked up in several provider fields.
- **Player interface**: large title, progress bar with a movable cursor (Left/Right, faster when held, jump on release, BACK cancels), round buttons with icons, channel guide in a panel; 0–9 jump to 0–90% of a movie.
- **Up next**: card in the last 60–150 seconds of an episode (Settings › Playback, 90 by default), never on movies or live TV.
- **Continue watching**: preview on the left, movies first and then series (one row per series), confirmation before removing with BLUE.
- **WATCHED** in green next to the duration of movies and episodes watched to the end.
- **Home**: mosaic of blurred images behind the Movies and Series tiles.
- **Movies and Series**: search at the top left, above the categories.
- **Coloured keys**: GREEN for favorites everywhere, YELLOW for Replay in Live TV.
- **Xtream password** with a button to show it; **emoji** in playlist names; cursor at the end of the text in fields.
- **Replay**: the archive in HLS first, then MPEG-TS and `timeshift.php`.
- **Slow and 4K streams**: start-up waits until data arrives (up to 2 minutes); video that cannot be decoded gets its own message, live channels included (no endless reconnections).
- **Version** on the welcome screen and in Settings; “Pane&Vì” signature; launcher icons like the Android TV ones.
- **Sync with Supabase** (Settings › Synchronisation): Continue watching and WATCHED marks are the same on every device with the same account (VIPTV WebOS, VIPTV AndroidTV), per playlist and family profile.
  - **Setup from the TV**: **Connect Supabase** (project address, even just its name, and publishable key in a single form, checked before they are saved), then **Sign in** with email and password, with **Create account** offered if the account does not exist. After signing in: Account (sign out) and Sync now. Optional `js/config.js` to have the project ready. Script `supabase/viptv_sync.sql`.
  - **Saving** every 30 s of viewing and at once on pause, episode change, leaving the player and going to the background; sent within a few seconds, immediately in the background.
  - **Conflicts**: server time and part-by-part merge on the server; an old position that arrives late does not overwrite the right one.
  - **Offline**, the app uses the local history and sends the changes when the connection comes back.
- **Magic Remote**: click on the progress bar to jump; wheel on the seasons; clickable arrows beside the episodes.
- Specific to webOS: mpegts.js for TS channels, Magic Remote keys and pointer, exit with the webOS BACK key, OK in forms moving to the next field.
