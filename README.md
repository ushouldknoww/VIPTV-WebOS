<p align="center">
  <img src="apps/webos/app/largeIcon.png" width="110" alt="VIPTV icon">
</p>

<h1 align="center">VIPTV WebOS</h1>

<p align="center">
  IPTV player for <b>LG webOS 4.0 TVs and later</b>, designed for the remote control.<br>
  <b>Xtream Codes</b> and <b>M3U/M3U8</b> playlists, TV guide, Replay, movies and series with “Continue watching”.
</p>

<p align="center">
  <img alt="Version 1.0" src="https://img.shields.io/badge/version-1.0-1fb5a3">
  <img alt="webOS 4.0+" src="https://img.shields.io/badge/webOS-4.0%2B-3b3d41">
  <img alt="JavaScript ES5" src="https://img.shields.io/badge/JavaScript-ES5%20%C2%B7%20Chromium%2053-f4efe3">
  <img alt="Languages" src="https://img.shields.io/badge/languages-8-6a4c93">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-2ea44f"></a>
</p>

<p align="center">
  <img src="docs/screenshots/home.jpg" alt="Home screen" width="100%">
</p>

> [!IMPORTANT]
> VIPTV **does not provide channels, playlists or subscriptions**. It is only a player: use it with sources and content you have the right to watch.

## Screenshots

| Live TV | TV guide |
|---|---|
| ![Live TV: categories, channels, preview and programmes](docs/screenshots/live.jpg) | ![TV guide](docs/screenshots/guide.jpg) |
| **Movies** | **Movie details** |
| ![Movie grid](docs/screenshots/movies.jpg) | ![Movie details page](docs/screenshots/movie-detail.jpg) |
| **Series** | **Series page** |
| ![Series grid](docs/screenshots/series.jpg) | ![Series page with seasons and episodes](docs/screenshots/series-detail.jpg) |
| **Player: live channel** | **Player: movie** |
| ![Player of a channel with the now / next guide](docs/screenshots/player-live.jpg) | ![Player of a movie](docs/screenshots/player-vod.jpg) |
| **First launch** | **Settings** |
| ![Welcome screen](docs/screenshots/welcome.jpg) | ![Settings](docs/screenshots/settings.jpg) |

**Themes and accent colours** (nine themes and eight accents, chosen independently):

![Four combinations of theme and accent](docs/screenshots/themes.jpg)

<sub>The channels, programmes, titles and images in the screenshots are made up and generated for the documentation. The interface is shown in Italian; the app speaks eight languages.</sub>

## Main features

- **Tiled home screen**: Live TV, Movies, Series, Continue watching, TV guide; date, time, optional weather and subscription expiry.
- **Live TV** in three columns: categories, channels, video preview with the “now / next” guide. Zapping with CH± and the channel number.
- **TV guide** (EPG) from Xtream or XMLTV, streamed while it downloads, even for very large files; programme card with “Watch replay”.
- **Replay** (Xtream catch-up) for channels with an archive.
- **Movies and series** with search across the whole section, a series page with seasons and episodes, “Resume from…”, automatic next episode and **WATCHED** marks.
- **Favorites** and a **custom order** of categories, channels and titles with the coloured keys.
- **Player** with audio tracks, subtitles (including external SRT/WebVTT), picture format, sleep timer and automatic reconnection; MPEG-TS through mpegts.js and native HLS.
- **Family profiles**, **parental control** with a PIN, optional **encrypted credentials** (AES-256-GCM), backups on the TV.
- Optional **sync** of “Continue watching” and WATCHED marks between several TVs (VIPTV AndroidTV included) through your own **Supabase** project.
- **8 languages**: Italian, English, Spanish, German, French, Dutch, Arabic and Albanian.
- No ads, no telemetry, no required cloud service.

## Compatibility

| | |
|---|---|
| System | webOS **4.0** (2018 TVs) and later. Tested on a webOS 6 TV; start-up verified on an LG OLED55C8PLA (webOS 4.4). |
| Engine | Chromium 53: all the JavaScript is ES5 and the CSS avoids newer features. `tests/compat-check.js` checks this. |
| Resolution | 1920×1080 interface (the maximum for LG web apps); video uses the hardware decoder, up to 4K. |

## Installing on the TV

You need **Developer Mode** enabled on the TV (the “Developer Mode” app from the LG Content Store) and the [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-installation):

```sh
npm install -g @webos-tools/cli
ares-setup-device                        # add the TV (IP address and Developer Mode passphrase)

ares-package apps/webos/app -o dist      # builds dist/com.viptv.app_1.0.0_all.ipk
ares-install -d TV_NAME dist/com.viptv.app_1.0.0_all.ipk
ares-launch  -d TV_NAME com.viptv.app
```

A ready-made IPK is attached to each [release](https://github.com/ushouldknoww/VIPTV-WebOS/releases). GitHub Actions also builds the IPK on every push (**Actions** tab › latest run › *Artifacts*).

## Remote control

| Key | Action |
|---|---|
| Arrows, OK, BACK | Navigation |
| 🔴 RED | Move a category, channel or title (arrows to move, OK to confirm) |
| 🟢 GREEN | Add to / remove from favorites |
| 🟡 YELLOW | Replay of the selected channel |
| 🔵 BLUE | Remove from “Continue watching” |
| CH+ / CH− | Next/previous page; in the player, next/previous channel |
| 0–9 | Channel number; in a movie's player, jump to 0–90% |

The full list, including the Magic Remote pointer, is in the [detailed guide](docs/GUIDA.md#telecomando) (in Italian).

## Sync between devices (optional)

1. Create a free project on [Supabase](https://supabase.com) and run [`supabase/viptv_sync.sql`](supabase/viptv_sync.sql) in the SQL Editor.
2. On the TV: **Settings › Synchronisation › Connect Supabase**, with the project address and the *publishable* key (never the *secret* one).
3. Sign in with email and password; repeat on the other TVs with the same account.

Only a hash of the playlist reaches the server: the provider's address and credentials stay on the TV. Details in the [guide](docs/GUIDA.md#sincronizzazione-tra-dispositivi-supabase) (in Italian).

## Project structure

```
apps/webos/app/        the webOS app (appinfo.json, index.html, css/, js/, img/, fonts/)
  js/api.js            Xtream and M3U client, incremental M3U parser, Replay
  js/guide.js          incremental XMLTV parser and EPG
  js/player.js         playback engine (formats, reconnection, statistics)
  js/store.js          storage, encrypted credentials, backups
  js/sync.js           Supabase sync
  js/views/            screens (home, live, catalog, series, guide, settings, …)
  js/lang/             translations
  js/vendor/           mpegts.js (ES5 build)
supabase/              SQL script for the sync
tests/                 unit, compatibility and end-to-end tests
tools/mpegts/          scripts to rebuild mpegts.js as ES5
docs/                  full guide and screenshots
```

## Tests

```sh
npm i --no-save acorn
node tests/core.test.js          # 50 unit tests
node tests/compat-check.js       # webOS 4 / Chromium 53 compatibility
pip install -r tests/requirements.txt && playwright install chromium
python tests/e2e_test.py         # 31 end-to-end checks with a simulated remote (needs ffmpeg)
python tests/ui_test.py          # 18 interface checks
python tests/supabase_test.py    # 9 checks of the SQL script on PostgreSQL
```

The results are in [`TEST_REPORT.md`](TEST_REPORT.md) and the changes in [`CHANGELOG.md`](CHANGELOG.md).

## Documentation

The [**full guide**](docs/GUIDA.md) (in Italian) describes every feature: first launch, remote control, player, EPG, security and privacy, sync, backups and file structure.

## Third-party components

- [mpegts.js](https://github.com/xqq/mpegts.js) 1.8.2, Apache 2.0 license ([`LICENSE-mpegts.txt`](apps/webos/app/js/vendor/LICENSE-mpegts.txt)), rebuilt as ES5.
- **Crimson Text** font, SIL Open Font License ([`OFL-CrimsonText.txt`](apps/webos/app/fonts/OFL-CrimsonText.txt)).

## License

Released under the [MIT](LICENSE) license. The third-party components, mpegts.js (Apache 2.0) and the Crimson Text font (SIL OFL), keep their own licenses.

---

<p align="center"><sub>VIPTV WebOS 1.0 · <i>Powered by Pane&amp;Vì</i> · also available: <b>VIPTV AndroidTV</b>, with the same interface</sub></p>
