# Live show data from the Kinoheld API

# Part 1: Current state

## Problem

Show data comes from a weekly job: a Puppeteer scraper (`scripts/scraper.mjs`, 13 to 22 minutes per run), a Python title matcher (`scripts/matcher.py`) and `scripts/transformData.mjs`. The result is six JSON files (date-view, room-view, movie-view, event-view, movies-reference, show-lookup; about 1.6 MB in the October 2026 snapshot) that the pages import at build time. The data is up to a week old, the scraper breaks when the source pages change, and it covers fewer shows than the source: on 2026-10-13 the scraped data had 266 shows and the API 380.

Goal: the site shows the shows the API returns, live in the browser, with the same look and behaviour. Under-the-hood changes are welcome where they make the code simpler.

## Decisions

| # | Decision |
|---|---|
| D1 | Three phases: A library, B provider plus page migration, C CI and cleanup. |
| D2 | The browser calls the GraphQL API directly. No proxy. |
| D3 | Old movie favorites (stored by array index) may silently disappear. Show favorites keep working. |
| D4 | Booking links start minimal (`?mode=widget&showId=<id>`) and are compared by hand with today's. |
| D5 | The GitHub Action stays, slimmed down (snapshot, poster variants, sitemap). Runs daily (see D11). |
| D6 | Internal refactors are welcome if the product looks and behaves the same. |
| D7 | Manual testing only. No test runner. |
| D8 | Event slugs switch to the German-locale slug function (old ones were an accident). No redirects. |
| D9 | Improvements P1 to P10 are all accepted (see working notes). |
| D10 | Reviewer findings R1 to R6 are accepted (R3 retry included). R7 (local edits in `scripts/scraper.mjs`): no action. |
| D11 | Phase C (decided 2026-12-07): the CI job runs daily. The poster-variants and sitemap scripts stay and read `snapshot.json` (the sitemap lists only `listed` events). The old pipeline is deleted only after one successful CI run of the new job. |
| D12 | Poster cache (decided 2026-12-07): `src/data/poster-manifest.json` maps slug to `{ url, lastSeen }`. Variants are rebuilt only when the clean poster URL changed (new movie, or placeholder replaced by the real poster; the URL carries a version stamp `.v<digits>`), and deleted 60 days after the movie was last in the snapshot. Originals are not kept (downloaded to a temp folder, deleted after the variants exist). Movies without a poster URL are skipped silently. Variants without a manifest entry get `lastSeen = today` on the first run. |

## The API (verified)

- Endpoint: `POST https://next-live.kinoheld.de/graphql`, JSON body `{query, variables, operationName}`. It answers `access-control-allow-origin: *`, so the browser may call it. Responses are gzip-compressed.
- Query `programByMovie(cinemaIds, first, page)`: movie, then `showGroups`, then `shows`. 3 cinemas, `first: 100`: one page (68 groups for 63 distinct movie IDs on 2026-12-01, 186,721 bytes uncompressed). Always follow `paginatorInfo.hasMorePages`.
- The same movie can appear in more than one group: **merge by `movie.id`**.
- Send the header `Accept-Language: de`, otherwise production countries come back in English ("Spain" instead of "Spanien").
- `show.urlSlug` is the public show ID used in booking links. `show.id` is the internal ID (do not use).
- Introspection works (`__type(name: "MovieInterface")`).

| Cinema | API id | Slug |
|---|---|---|
| Kino Blaue Brücke | 3623 | kino-blaue-bruecke-tuebingen |
| Kino Museum | 3625 | kino-museum-tuebingen |
| Kino Atelier | 3627 | kino-atelier-tuebingen |

| Auditorium id | API name | Room name in the app |
|---|---|---|
| 11115 | Saal 1 \| Tarantino | Saal Tarantino |
| 11117 | Saal 2 \| Spielberg | Saal Spielberg |
| 11119 | Saal 3 \| Kubrick | Saal Kubrick |
| 11121 | Saal 1 \| Almodóvar (trailing space) | Saal Almodóvar |
| 11123 | Saal 2 \| Coppola | Saal Coppola |
| 11125 | Saal 3 \| Arsenal | Saal Arsenal |
| 11127 | Atelier | Atelier |

## Target architecture

```
build time / CI:  API -> normalize -> src/data/snapshot.json (committed)
browser:          snapshot.json (initial state)  ->  live API fetch -> replaces state
                  state -> buildViews() -> date / room / movie / event views
```

New modules (names are proposals, final names in the plan):

| Module | Job |
|---|---|
| `src/lib/cinemaLayout.js` | CINEMA_LAYOUT (moved out of `scripts/utils.mjs`, which imports Node-only `readline`), plus cinema ids and the auditorium table above |
| `src/lib/kinoheldApi.js` | `fetchProgram()`: query, pagination, `Accept-Language` header |
| `src/lib/normalizeProgram.js` | API response to `{ movies, shows }` |
| `src/lib/buildViews.js` | `{ movies, shows }` to the view arrays the pages use, plus lookups |
| `src/context/CinemaDataContext.jsx` | holds the data, the live refresh, and exposes it to pages |
| `scripts/buildSnapshot.mjs` | CI: fetch, normalize, write `snapshot.json` (only when movies or shows changed) |
| `scripts/getPosters.py` | CI: `sync_posters` keeps `public/poster-variants` in step with the snapshot, using `src/data/poster-manifest.json` (D12) |
| `scripts/generateSitemap.mjs` | CI: sitemap from the snapshot through `buildViews` (listed events only) |

All `src/lib` modules must run in both Node and the browser (no `fs`, no `readline`).

The snapshot is the initial state, so the first render has data (no loading screen) and deep links such as `/rooms/saal-kubrick` stay valid. This matters because `usePageData` redirects when a slug is not in the data ([usePageData.js:139](../../src/hooks/usePageData.js)). When live data arrives and the selection is no longer valid, the existing refresh handling ([usePageData.js:97](../../src/hooks/usePageData.js)) picks the first option.

**Waiting for the first live result.** The provider exposes a `status`: `"loading"` (first live fetch running, the snapshot is shown), `"live"`, or `"failed"` (the first fetch failed or took longer than 10 seconds; the snapshot stays). While the status is `"loading"`, a `?show=` parameter or a page slug that the snapshot does not know is NOT dropped or redirected, because it may be newer than the snapshot: the show card stays closed and the pages show "Vorstellungen werden geladen…". Once the status is `"live"` the link opens normally; once it is `"failed"` unknown parameters and slugs are dropped or redirected as before. A failed fetch is retried when the browser reports it is online again, and when the tab becomes visible again (at most every 15 seconds after a failure, every 30 minutes after a success). The lookup of `?show=` uses an own-property check, so `?show=constructor` is just an unknown show.

## Data model

**Movie**

| Field | Type / rule |
|---|---|
| `id` | string (replaces the array index). The API's numeric movie id, which is stable. Entries of type `DynamicMovie` (a series such as "Ray Gunn") get a new random hash-like id on every request, so for those the group's `urlSlug` is used instead. Never treat the id as a number |
| `title`, `slug` | `slug = slugify(title)` as today (URLs `/movies/<slug>` stay) |
| `originalTitle` | string or null |
| `duration` | number, minutes (null if unknown; end time falls back to 120 minutes as today) |
| `fsk`, `genre`, `director`, `production`, `distributor`, `description` | strings, joined with ", " where the API gives lists; `production` needs the German header |
| `releaseDate` | as today, `DD.MM.YYYY` (API gives `YYYY-MM-DD`) |
| `actors` | string[] |
| `posterUrl` | `thumbnailImage.url` (already the original on `static.kinoheld.de`, no size parameters) |
| `trailerId` | YouTube video id or null (first trailer) |
| `languages`, `technique`, `series` | unique lists over the movie's shows: language variant ids (for example `["omdu", "ov"]`), technique names, event series names (see "Tags" below) |

**Show**

| Field | Type / rule |
|---|---|
| `id` | string, `urlSlug` (public show id) |
| `movieId` | string |
| `date`, `time` | `YYYY-MM-DD` and `HH:MM`, cut from `beginning` (already Europe/Berlin time with offset). `date` is the program day: a show before `START_HOUR` (09:00) belongs to the previous day, because the timelines run from 09:00 until 01:00 of the next morning. Only that rule uses date arithmetic (`addDays` in `src/lib/dates.js`). |
| `cinema` | cinema name as in CINEMA_LAYOUT (e.g. "Kino Blaue Brücke") |
| `room` | room name as in CINEMA_LAYOUT, from the auditorium id |
| `language` | language variant id (`"ov"`, `"omdu"`, `"omeu"`, `"omu"`) or `null` = German audio, no tag |
| `technique` | string[], for example `["Dolby Atmos", "4K"]` |
| `series` | string[] of event series names, for example `["Weird Wednesday"]` |
| `bookingUrl` | `https://www.kinoheld.de/kino/tuebingen/<cinema slug>/show/<id>?mode=widget&showId=<id>`; the API's `deeplink` wins if it is set |

**Rules**

- Unknown auditorium id: skip the show, log a warning (as `transformData.mjs` does for unknown rooms today).
- Every API flag is classified once by `classifyFlag({ code, name })` in `src/lib/showTags.js` into language, technique or series (see "Tags" below). Language flags are matched by their API `code` first (`omdu`, `original`, `subtitled`; see open question 1), because their display names change with the request language, then by lowercase name. The API's flag `category` is not reliable for this (4K is "event", Dolby Atmos is "language").
- "Today" is the local date computed when it is needed, not a UTC date computed once at module load.
- URLs and persisted values that must not change: `?show=<showId>-<HH-MM>`; slugs of movies, rooms and events; the favorites `showHash`.
- Event slugs now use the same slug function as movies and rooms (German locale). Old event slugs were made without the locale by accident (`film-and-faden`, `premieren-and-gaste`); they change on purpose to `film-und-faden`, `premieren-und-gaeste` (decision D8, nobody has them bookmarked, no redirects). The sitemap is regenerated from the data, so it follows.
- Display order: the date view, room view and event view are ordered as before (date; layout order of cinemas and rooms; event name). The movie list is ordered like a program: most showings in the next 7 days first, then first upcoming screening, then title. The old order was the order of the cinema's program page, where the biggest film of the week usually came first. On a 48-movie overlap this rule reproduced the old order best (rank correlation 0.84, 7 of the old top 8 in the new top 8). Alternatives measured: Kinoheld's default order 0.80 and 5 of 8; "first screening" 0.80 and 5 of 8; Kinoheld's `sortByShowsCount` 0.85 and 5 of 8, but it ranks far-future presales (for example "Avengers: Doomsday", 31 shows, none in the next 7 days) first. `buildViews(data, today)` takes today's local date as a parameter, so it stays a pure function. Inside a room, showings are sorted by time, and cinemas always follow the layout order.

## Tags: language, technique, series

Every API flag is classified once, in `src/lib/showTags.js`, into exactly one group:

| Group | Meaning | Source of truth | Own page `/events/<slug>` | Pill |
|---|---|---|---|---|
| Language | audio plus subtitles | table `LANGUAGE_VARIANTS` | yes, but hidden (see below) | rose pill with explanation |
| Technique | how it is shown | list `TECHNIQUES` (2D, 3D, 4K, Dolby Atmos, IMAX, Infinity Vision) | yes, but hidden | neutral grey pill, only on the show card |
| Series | everything else (default for unknown flags) | none | yes, listed | pink pill (first series), on blocks and cards |

Language variants (`audio` is `original` for all of them; German audio without a tag is `language: null`):

| id | label | subtitles | API code | explanation shown on the card |
|---|---|---|---|---|
| `omdu` | OmdU | German | `omdu` | Original mit deutschen Untertiteln |
| `omeu` | OmeU | English | none today (matched by name) | Original mit englischen Untertiteln |
| `omu` | OmU | unspecified | `subtitled` | Original mit Untertiteln |
| `ov` | OV | none | `original` | Originalversion ohne Untertitel |

Rules:

- Matching: by `code` first, then by lowercase name (so a returning "OmeU" is recognised). An empty flag name is dropped. A show with more than one language flag keeps the first and logs a warning (does not occur today).
- Adding a language case is one row in `LANGUAGE_VARIANTS`, a technique is one entry in `TECHNIQUES`, a series needs no code.
- Event pages: the event view has one entry per tag (`kind` is `series`, `language` or `technique`, `listed` is true only for series). Only listed entries get a button on `/events`. The language and technique pages are an easter egg: clicking a tag pill on a card goes to `/events/<slug>` (for example `/events/omdu`, `/events/4k`), and the URL also works when typed. Listed entries are sorted first, so `/events` and every redirect land on a real series. Sitemap (phase C): list only listed entries.
- Filter: the filter buttons are the language variants (keys are variant ids, matched against `show.language`). Technique tags are not filters.
- Movie page: one language pill per variant over the movie's shows (a movie with OmdU and OV shows gets two pills); technique pills are shown on the show card only, because technique differs per show.

## Views

The four view shapes the components use stay unchanged (date, room, movie, event: nested cinema, room, showings), so `TimelineGroup`, `Timeline` and the other components keep working. They are built in the browser by `buildViews()`. The two lookup JSON files become derived maps: `moviesById` (replaces movies-reference) and `showsByHash` (replaces show-lookup; each value is `{ show, movieInfo, date }` as before, where `show` is the normalized Show).

A showing inside the views is `{ id, time, endTime, movieId, language, technique, series, bookingUrl }`. The old `movieTitle` is dropped (no component reads it) and `iframeUrl` becomes `bookingUrl`. `endTime` is computed with plain minute arithmetic (wraps past midnight), not with `Date`.

## Examples

API show to app show:

```
beginning "2026-10-13T14:45:00+02:00", urlSlug "79543", auditorium {id "11117", name "Saal 2 | Spielberg"},
cinema "Kino Blaue Brücke Tübingen", flags [{name "OMdU"}]
->
{ id: "79543", date: "2026-10-13", time: "14:45", cinema: "Kino Blaue Brücke", room: "Saal Spielberg",
  language: "omdu", technique: [], series: [],
  bookingUrl: "https://www.kinoheld.de/kino/tuebingen/kino-blaue-bruecke-tuebingen/show/79543?mode=widget&showId=79543" }
```

Share link hash: show `79543` at 14:45 gives `?show=79543-14-45`.

## Manual test list

1. `/dates`, `/rooms`, `/movies`, `/events` open and show the same layout as before, for several dates.
2. All 7 rooms appear in the room view with correct names; room URLs like `/rooms/saal-kubrick` still work.
3. A deep link to an existing movie, room, date and event loads without redirecting away.
4. An old share link `?show=<id>-<HH-MM>` for a still-listed show opens the movie card.
5. Favorites: a show favorite survives a reload; an old movie favorite disappears without an error.
6. Filters (OmdU, 3D, 4K and event filters) still work, and the label list looks right (look for odd names such as "subtitled OV").
7. Movie card: runtime, FSK, genre, description, poster, trailer button and cast display.
8. Booking button opens the booking page for the right show; compare one show per cinema with the current site.
9. A movie with two trailers or none, and a movie without a poster, do not break the card.
10. Events with no Kinoheld booking (concerts, comedy) still open a booking page.
11. Offline or blocked API: the snapshot data is shown, with no crash.
12. Keep the tab open across midnight: the past-date filter updates (no stale "today").
13. Past days no longer appear; today's already-started shows still appear (as today).
14. The daily job (`workflow_dispatch` on `main` for the first run) produces a snapshot, the sitemap, poster variants and `poster-manifest.json`, and Netlify builds the commit. A second run with an unchanged program commits nothing.
15. A share link to a show that is newer than the bundled snapshot (for example sent right after the cinema updated its program) still opens its card once the live data has arrived.
16. A direct link to a movie page that is newer than the snapshot shows "Vorstellungen werden geladen…" for a moment and then that movie, not the first one.
17. With the network offline: unknown links fall back (parameter dropped, redirect to the first option) at the latest after 10 seconds; going online again loads the live data without a reload.
18. `?show=constructor` and `?show=toString` in the URL do not crash the page.
19. Old movie favorites (a number as `movieId`, from the old list-position ids) are removed on the next page load; the favorites page then says "Keine Favoriten vorhanden" instead of "Keine kommenden Vorstellungen". Show favorites keep working.
20. A week without any listed event series: `/events` stays on `/events` with "Keine Events verfügbar" (no redirect to a hidden tag page); `/events/omdu` still opens.
21. Between 00:00 and 09:00 the red time indicator is not drawn; the page scrolls to the first showing of the day. From 09:00 it is back.
22. Any page with the loading or "no data" notice keeps the header, the hour bar and (on mobile) the bottom navbar; on mobile the footer is hidden while no timelines are shown.
23. A show that starts before 09:00 (for example 00:30) appears on the previous day's timeline, at the right end. Checked with synthetic data only: no such show exists in the live data yet.

## Out of scope

- A Netlify proxy or other backend for the API (D2).
- Migrating old movie favorites (D3).
- Rotating the committed TMDB token at `src/utils/utils.js:96` (separate follow-up, still needs doing).
- Service worker or offline caching changes.
- New features or visual changes.

---

# Part 2: Working notes

## What was checked and when

- 2026-10-13: both Kinoheld endpoints probed. 129 shows and 27 movies for Blaue Brücke from both; GraphQL `id` equals ajax `internalId`; GraphQL `urlSlug` equals ajax `id` (the id in booking links).
- 2026-10-13: scraped data had dense coverage only for the first 2 to 3 days, the API for 2026-10-13 to 2027-01-20 (cause not investigated).
- 2026-12-01: CORS: GraphQL allows any origin; the ajax endpoint reflects the request origin.
- 2026-12-01: `Accept-Language: de` gives German country names.
- 2026-12-01 prototype (scratchpad, not in the repo) of the phase A modules: 63 movies and 244 shows, snapshot 148,741 bytes (39,677 gzipped). Show ids equal the ajax endpoint's ids exactly (244 of 244); date and time match for all of them. 7 shows differ only in `movieId` because two special entries use different ids in GraphQL and ajax (not a defect). 0 unknown cinemas or auditoriums. Shows run from 2026-12-01 to 2027-12-14.
- 2026-12-01 (review of phase A1): the hash-like movie id of `DynamicMovie` entries changes on every request (three different values for "Ray Gunn" within about 40 minutes; 1 of 68 groups affected). Numeric ids and the group `uuid` and `urlSlug` were stable across two consecutive calls. Fix: key by numeric id, else by group `urlSlug`. Verified on a scratch copy: two consecutive snapshot builds were identical.
- 2026-12-01 (phase A2 prototype and parity check, scratchpad): the real legacy `transformTo*` functions were run on the same snapshot (converted to the old source shape) and compared with `buildViews`. Identical: date view (47 dates), room view (7 rooms), event view content (21 events) after sorting, movie view dates for all 63 movies, the 244 share-link hashes and their date, time, room, cinema and movie. The parity check found that event slugs must be made without the German locale (see rules). Known and accepted differences: the legacy event view had cinemas in first-seen order (11 event days differ from layout order) and 3 rooms with showings not sorted by time; `buildViews` is consistent.
- 2026-12-01 (phase B1 checked): all pages, the share-link lookup, favorites and the card components now read from the provider (snapshot only, no live fetch yet). Verified by server-rendering the real routes and the movie card: `/dates`, `/rooms`, `/events`, `/movies`, `/favorites` render; the card renders for complete data and for movies without runtime, description, trailer, poster, FSK, genre, director or production, with no "Unknown" text and no "0h 0min" row. Found and fixed on the way: a crash in `MovieAttributes` for a movie without poster (`posterUrl.split` on null); the YouTube button called undefined names (`openYouTube`, `showData`), now fixed with a `trailerId` prop; event links built their own no-locale slug (now `getSlug`). Bundle: 1,387,457 bytes before the switch, 464,363 after (the six old JSON files are no longer imported).
- Current iframe URLs carry a per-cinema `cid` parameter (three distinct values) and 14 have no parameters at all.

## Proposed improvements (waiting for yes/no)

| # | Improvement | Evidence |
|---|---|---|
| P1 | One normalized snapshot plus runtime view building, instead of six pre-built JSON files and a 656-line transform | movie-info block repeated 4 times at `scripts/transformData.mjs:114, 237, 339, 585` |
| P2 | `show.id` and `bookingUrl` replace parsing `iframeUrl` | parsed in `favoritesUtils.js:18`, `favoritesUtils.js:67`, `useShowParameter.js:66`; used as a link at `MovieCard.jsx:158` |
| P3 | `duration` as a number of minutes | `.split(" ")[0]` at `MovieCard.jsx:102`, `MovieInfo.jsx:22`, `transformData.mjs:10` |
| P4 | Rename `trailerUrl` to `trailerId` (it already holds only the video id) | `cleanUpUrl` returns the part after `=`; used at `MovieAttributes.jsx:301` |
| P5 | Kinoheld movie id as `movie.id` | today it is the array index (`matcher.py` writes `"id": idx`) |
| P6 | `todayLocal()` instead of `TODAY_FORMATTED` | `utils.js:9` is a UTC date computed once at load; 14 references in `src` |
| P7 | De-duplicate the movie's tag lists | current data contained repeats, e.g. `['4K','Dolby Atmos','OmdU','4K',...]`; done: `languages`, `technique`, `series` are unique lists |
| P8 | Delete dead files in phase C | `scripts/scraper copy.mjs`, `scripts/transformData copy.mjs`, `src/data/source_movie_data JS.json` |
| P9 | Missing values are `null`, not placeholder strings; the UI checks truthiness (accepted) | `MovieAttributes.jsx:194, 212, 222, 230, 240, 250` compare against "Unknown Director" etc.; `MovieSelectionButton.jsx:19`, `FavoriteSelectionButton.jsx:28`, `MovieBlock.jsx:72` compare against "Unknown Poster URL" |
| P10 | Descriptions are split on newlines, not on `<br>` (accepted) | `MovieAttributes.jsx:400` does `description.split("<br>")`; the API's descriptions contain real newlines (20 of 63) and can be `null` (4 of 63), which would crash `.split` |
| P11 | DONE 2026-12-07 (sizing): posters are requested at the size they are shown. Kinoheld's image server resizes on request (`<url>?w=<px>&fm=webp&q=85`); helper and fallback in `src/lib/poster.js` (`sizedPoster`, `posterOnError`, `POSTER_WIDTH`: thumb 120, block 200, card 900). Measured on 48 posters: originals 25.2 MB in total (average 537 KB, largest 5.4 MB), `w=120` 0.28 MB, `w=200` 0.61 MB, `w=900` 6.5 MB. A date page needs 11 to 14 posters: about 8 to 10 MB as originals, about 160 to 185 KB at `w=200`. If a sized link fails the image falls back to the original, then to `/placeholder-poster.png` (checked in a real browser: no loop). Touchpoints: `MovieBlock`, `MovieSelectionButton`, `FavoriteSelectionButton`, `MovieAttributes` (card and movie-page header). Risk: the `w`, `fm`, `q` parameters are not documented by Kinoheld. Blurred small version behind the big poster: DONE 2026-12-07 (`MovieAttributes`, the small version is the `w=200` image the timeline block already loaded). Known and accepted: when switching movies or dates, a block or the header can show the previous poster until the new one arrives, because the browser keeps painting the old picture while a swapped `src` loads. Fixing it needs new keys (`key={show.id}` in `Timeline`, `key={movieData.id}` in `MovieInfo`), but the blocks are keyed by position on purpose: reused elements animate to their new place (`transition-all` on `MovieBlock`), which is the wanted effect. Edge case, left as is. |
| P12 | **DONE (2026-12-06):** limit the width of the poster in the small components. They use `h-full w-auto`, so a wide image makes the whole button or block wide. 2 of 62 posters are wider than tall ("Ray Gunn" 1920x1280, "Sneak Impro" 140x44, ratio 3.18). Use a fixed poster box (for example `aspect-[2/3]` with `object-cover`) at the same three places as P11 |
| P13 | **DONE (2026-12-06):** language, technique and series tags are classified once (`src/lib/showTags.js`) and every place reads the result. See "Tags" in the current state and the audit in the section below |

## P13: language and attribute tag logic (audit of 2026-12-01, implemented 2026-12-06)

Status: implemented in steps 1 to 5 (see the decisions below). The table is the audit of the state **before** the change; every conflict listed in it is gone because there is now one source of truth, `src/lib/showTags.js`. The old flat `attributes` list was removed from shows, movies and showings.

Meaning decided with the user (display logic only; reading the source by flag `code` stays as is): **OmdU** = original version with German subtitles (most non-regular shows); **OV** = original version without subtitles; keep **OmU** (original with subtitles, language not stated; the API flag `subtitled`, 2 shows today) and keep **OmeU** (English subtitles; no such flag today, but it may come back).

Places that decide something about language tags today (all read-only findings, nothing changed yet):

| Place | What it does | Conflict or duplication |
|---|---|---|
| `src/lib/normalizeProgram.js:8-18` | source side: language flags by `code`, other flags by name rule ("omd" gives OmdU, "ome" gives OmeU) | the name rule duplicates `scripts/utils.mjs:290` (`formatOmduInAttributes`), which dies with the scraper in phase C |
| `src/utils/utils.js:70-78` `containsOmdu` | one label per show: OmdU or OmU gives "OmdU", then OmeU, then OV | maps OmU to OmdU only for display |
| `src/utils/dataUtils.js:169` (`filterByAttributes`) and `src/utils/favoritesUtils.js:84` | filter by exact, case-insensitive attribute equality | **conflict:** a show with attribute `OmU` is displayed as "OmdU" (card and block) but is NOT found when filtering by "OmdU" |
| `src/components/FilterModal.jsx:4-10` | hardcoded options OmdU, OmeU, OV | no option for OmU, so those shows can only be reached through the OmdU label (which does not match them, see above) |
| `src/components/MovieAttributes.jsx:72-106` | explainer text, 3 branches plus an empty fallback | the same three labels are repeated in a third place (with `FilterModal` explanations and `containsOmdu`) |
| `src/components/MovieAttributes.jsx:332-343`, `MovieBlock.jsx:119` | the pill shows `isOmdu`; the pill click goes to `/events/<slug>` | an OmU show links to `/events/omdu`, while `/events/omu` also exists in the event list but cannot be reached from a card |
| `src/lib/buildViews.js:5` `NOT_AN_EVENT` (2D, 3D, Dolby Atmos, IMAX) | what is not an event series | language tags are NOT excluded, so `/events` contains the pages `omdu`, `omu`, `ov` (and `omeu` when it returns); the old scraper's blacklist had them commented out, so this may be an accident |
| `src/utils/utils.js:80-91` `getOtherAttribute` | the tag that is not a language or "technical" | excludes 2D and Dolby Atmos but not 3D, 4K, Infinity Vision, IMAX; `NOT_AN_EVENT` above excludes 3D and IMAX but not 4K and Infinity Vision. Two different lists of "technical" attributes |

Direction (implemented, see "Tags" in the current state): one small module that classifies every attribute into **language**, **technique** or **event series**, with its label, its explanation, whether it gets a pill, and whether it has an event page. The normalizer, `buildViews`, `MovieBlock`, `MovieAttributes`, `FilterModal` and both filter functions would all read from it. Questions to settle then: should language tags be event pages at all (or only filters)? Should filtering by "OmdU" include OmU shows? Which attributes count as technique?

### P13 decisions (2026-12-06)

Model: every API flag is classified once into **language** (audio `de`/`original` plus subtitles `null`/`de`/`en`/`original`; table `LANGUAGE_VARIANTS`: OV, OmdU, OmeU, OmU), **technique** (list `TECHNIQUES`: 2D, 3D, 4K, Dolby Atmos, IMAX, Infinity Vision) or **series** (default for everything else). One module `src/lib/showTags.js` with the tables and `classifyFlag({code, name})`; the normalizer gives each show `language` (variant id or null = German default, no tag), `technique[]`, `series[]`.

Decisions: (A) language and technique tags are NOT listed as event buttons, but their tag pages still exist as an easter egg: clicking a tag pill goes to `/events/<slug>` (same URLs as today, e.g. `/events/omdu`), and the page can be opened directly; the pill does not set the filter. (B) OmU is its own variant, shown as "OmU" with its own filter button (to revisit once the two OmU shows are checked). (C) technique pills are neutral small pills, never the pink series pill.

Event view entries get `kind` (`series` | `language` | `technique`) and `listed` (`kind === "series"`). Listed entries come first in the sort, so the default and redirect target (`availableOptions[0]`) is always a series. `EventPage` shows buttons only for listed entries; `usePageData` still validates the slug against all entries. Sitemap (phase C): list only listed entries.

Order: (1) `showTags.js`, (2) normalizer plus snapshot, (3) `buildViews` and both filter functions, (4) UI (block, card, filter modal, explainers from the table), (5) delete `containsOmdu`, `getOtherAttribute`, `NOT_AN_EVENT`, `AVAILABLE_FILTERS`, the name rule; update this spec.

## Phase B UI touchpoints (found while prototyping)

Files that read fields whose shape changes: `MovieCard.jsx:102`, `MovieInfo.jsx:22` (duration), `MovieCard.jsx:158`, `favoritesUtils.js:18, 67`, `useShowParameter.js:66` (booking link and show id), `MovieAttributes.jsx:301` (`trailerId`), `MovieAttributes.jsx:194-250, 400` (nulls, description), the three poster checks in P9, and the 7 JSON importers listed under the problem statement.

## Reviewer pass (2026-12-01): triage of an independent review of phases A, B1 and B2

An independent reviewer (fresh agent, given the code and this spec) reported 15 items. Each was re-checked here; the reviewer's line numbers were partly wrong, the ones below are corrected.

| # | Finding | Checked | Status |
|---|---|---|---|
| R1 | Share links and deep links to things that are not in the bundled snapshot lose their `?show=` parameter or get redirected before the live data arrives | Confirmed by reading: `useShowParameter.js:14-25` deletes an unknown `show` parameter on the first run; `usePageData.js:88-95` and `:139` redirect to the first option. Matters most between a program update and the next snapshot refresh | proposed: the provider exposes a status (loading, live, failed); unknown parameters and slugs are only dropped once the first live fetch has settled; the fetch gets a timeout so it always settles |
| R2 | One malformed record in the live answer makes the whole refresh fail silently | Partly confirmed: the API schema says `Show.auditorium`, `Show.cinema`, `ShowGroup.shows` and the group's `movie` are nullable (so `normalizeProgram.js:70, 77-79` can throw); `flags`, flag fields and `title` are non-null (those cases cannot happen) | proposed: guard the nullable fields, skip and warn |
| R3 | No retry after a failed first fetch (next try only after a hide and show cycle more than 30 minutes later) | Confirmed by reading `CinemaDataContext.jsx:27-47` | proposed: retry when the browser reports it is online again; optional sanity check against the snapshot |
| R4 | `showsByHash[showParam]` on a plain object: `?show=constructor` returns a function and crashes the card | Confirmed by running it (`constructor`, `toString` and `__proto__` are truthy) | proposed: own-property check, `useShowParameter.js:15` |
| R5 | Hardening: a booking link from the API is used as an `href` unchecked (`normalizeProgram.js:27`); the YouTube id is not encoded (`utils.js:145, 167, 169, 172`); no page cap and no timeout (`kinoheldApi.js:74-78`); the movie id regex test would coerce a number (`normalizeProgram.js:37`) | Confirmed by reading | proposed: https-only booking links, `encodeURIComponent`, 20 page cap, `String(id)` |
| R6 | Stale leftovers | Confirmed: `SEOHead.jsx:2` imports `useShowParameter` and never uses it; `favoritesUtils.js` comments at lines 9, 10 and 33 still name the old JSON files | proposed: delete and reword |
| R7 | Local edits in `scripts/scraper.mjs` that are not part of this migration | Confirmed: `--start-maximized` was added to the launch args and 7 `debugger;` statements exist (the poster steps are commented out on purpose) | user decision; the file is deleted in phase C anyway |
| - | Browser time zone for "today" and the time indicator vs the cinemas' Berlin wall time | Intl-based "today in Berlin" works (tested), but the time indicator and the other date code would need the same treatment | accepted limitation for a local site |
| - | Tab open across midnight does not move "today" until it is left and re-entered | Known | RESOLVED 2026-12-07: a timer moves "today" at local midnight (see reviewer pass 2) |
| - | Same show id in two groups; two movies with the same slug | Not occurring (0 in snapshot and live data) | no action; optionally warn |
| - | `fetchedAt` in the snapshot is never read | Confirmed | could drive a "snapshot is old" rule later |

Status 2026-12-05: R1 to R6 accepted and prepared, R7 no action. Verification on a scratch copy of the repo: the real `App` was run in a simulated browser DOM (jsdom, installed only in the scratchpad) against a fake live API that adds one movie and one show the snapshot does not contain. On the unfixed code the share link lost `?show=` immediately and the card never opened; with the fix it is kept and the card opens when the live data arrives. The first version of the fix still redirected after the live data arrived (a race between two effects in `usePageData`: URL to state and state to URL); the selection now stays equal to the URL's slug while waiting, and the "selection became invalid" effect is quiet while waiting. Scenarios that pass with the fix: share link and deep link to new content; a show in the snapshot opens instantly; `?show=constructor` does not crash; API failing (parameter dropped, redirect); API hanging (timeout after 10 seconds); first fetch failing and then an `online` event (data loads); all routes and 8 card variants server-rendered.

Also confirmed from the reviewer's "checked and fine" list: the server's CORS preflight explicitly allows the `accept-language` request header (`access-control-allow-headers: content-type,accept-language`). The browser-side check is still open (open question 4).

## Reviewer pass 2 (2026-12-07): triage of an independent review of the whole live-data branch

An independent reviewer (fresh agent, given the diff and this spec) found no must-fix item. Each finding was re-checked in the code before it was accepted.

| # | Finding | Checked | Status |
|---|---|---|---|
| 1 | Old movie favorites (number ids) stay in `localStorage`, are hidden in the list, and keep the favorites page in the wrong empty state | Confirmed by reading; the old ids were list positions (`movies-reference.json` keyed `"0"`, `"1"`, ...), the new ones are Kinoheld movie ids as strings (all 57 current ones) | DONE: the on-mount cleanup in `FavoritesContext.jsx` drops movie favorites whose `movieId` is not a string (needs no movie data, so it cannot delete a favorite for a movie newer than the snapshot); confirmed in the browser |
| 2 | A tab that stays open across midnight keeps yesterday | Confirmed; fake-clock run (23:59:57): without the fix the page stays on the old day | DONE: a timer in `CinemaDataContext.jsx` sets "today" at the next local midnight (+1 s) and reschedules; confirmed in the browser with the system clock |
| 3 | Duplicate technique or series names on one show put the show twice on a tag page | Confirmed by reading (`classifyFlags` pushed without a check); 0 cases in live data | DONE: `includes` check before `push` |
| 4 | A show right after midnight (for example 00:30) would be filed under its own date and drawn a day late | Reproduced with synthetic shows (00:30 and 08:59 landed on the next day, 09:00 correctly stayed); 0 of 130 live shows and 0 old shows start before 09:00 today | DONE 2026-12-07 as a precaution: the normalizer files such shows under the previous program day; live data is unchanged by it. Not changed: `removePastDates` still drops a day at midnight although its timeline runs until 01:00, and the time indicator stays hidden from 00:00 to 09:00 |
| 5 | With no listed series, `/events` redirected to a hidden tag page with an empty button row | Confirmed by reading; reproduced on a scratch copy | DONE: `usePageData` has a `defaultOption` (events: the first listed one, or none); `EventPage` shows the empty notice when nothing is listed |
| N1 | Retry timer not cleared on unmount | Confirmed (my earlier statement that it was cleared was wrong) | DONE |
| N2 | `buildViews` throws on an unknown language id | Hypothesis (old snapshot plus changed variants) | DONE: `?.label ?? show.language` |
| N3 | Dead code and stale comments | Confirmed with ESLint (`no-unused-vars` 36 before) | DONE 2026-12-07: unused variables and imports (including all unused `React` imports), `TIMELINE_WIDTH`, stale JSDoc and filter comments, and the `URL` shadow in `kinoheldApi.js` removed; ESLint `no-unused-vars` went from 36 to 0. The old pipeline files wait for phase C |
| - | Time indicator drawn in the `0h` slot of the new day after midnight (found while testing the timer) | Reproduced with a fake clock (00:05 and 00:55 drew it; 03:00 did not) | DONE: drawn only from `START_HOUR` on |
| - | Partial API answer silently replaces full data (`liveData.js`); `deeplink` accepted for any https host; `fetchedAt` never read | Confirmed by reading | open, low risk (R3 sanity check against the snapshot is still optional) |

## Open questions

1. RESOLVED (2026-12-01): "subtitled OV" is the English display name of the flag with code `subtitled`. With `Accept-Language: de` its name is "OmU", without the header or with English it is "subtitled OV" (tested all three). Rule: language flags are recognised by `code`, never by name: `omdu` gives "OmdU", `original` gives "OV", `subtitled` gives "OmU" (the card shows OmU like OmdU, as before). Other flags keep their name. Language flags in today's data: `omdu` 70 shows, `original` 9, `subtitled` 2; no `OmeU` flag exists today (the old scraped data had one such show), the old name rule ("ome" gives "OmeU") stays as a fallback.
2. Show a small "stale data" hint when the live fetch fails? Default: no, console warning only.
3. RESOLVED (2026-12-07): the CI job runs daily (D11). A run commits only when something changed: `buildSnapshot.mjs` skips writing when movies and shows are unchanged, and the poster manifest refreshes `lastSeen` at most weekly.
4. Hypothesis to confirm in a browser: setting `Accept-Language` from `fetch` is allowed and preserved on the GraphQL call. Check: DevTools Network tab, request headers. If not, the fallback is to map country names ourselves.
5. Booking link parameters (`cid`, `layout`, `design`, `hostTheme`, `checkoutHost`): compare the minimal link with today's link for each cinema.
