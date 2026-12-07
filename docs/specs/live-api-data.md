# Live show data from the Kinoheld API

Status: implemented and deployed (2026-12-07). The history of how it was built (audits, reviewer triage, experiments) is in git: the full spec is in commit `63cc777`.

## Problem

Show data used to come from a weekly job: a Puppeteer scraper (13 to 22 minutes per run), a Python title matcher and a 656-line transform. The result was six pre-built JSON files (about 1.6 MB) that the pages imported at build time. The data was up to a week old, the scraper broke whenever the source pages changed, and it covered fewer shows than the source: on 2026-10-13 the scraped data had 266 shows and the API 380.

Goal: the site shows the shows the API returns, live in the browser, with the same look and behaviour. A daily job keeps a bundled snapshot as the fallback.

## Decisions

IDs are kept stable on purpose; D1, D9 and D10 were process decisions (phases, accepted improvements, accepted reviewer findings) and live in git history.

| # | Decision |
|---|---|
| D2 | The browser calls the GraphQL API directly. No proxy. |
| D3 | Old movie favorites (stored by array index) are dropped silently. Show favorites keep working. |
| D4 | Booking links are minimal (`?mode=widget&showId=<id>`); the API's `deeplink` wins when it is an https link. Compared with the old links on 2026-12-07 for one show per cinema (see test 8): same show, same seat plan. |
| D5 | One GitHub Action (`daily-refresh.yml`, "Daily Data Refresh") produces the snapshot, the poster variants and the sitemap. |
| D6 | Internal refactors are fine if the product looks and behaves the same. |
| D7 | Manual testing only. No test runner. |
| D8 | Event slugs use the German-locale slug function (the old ones were an accident: `film-and-faden` became `film-und-faden`). No redirects. |
| D11 | The CI job runs daily. The sitemap lists only `listed` events. The old pipeline was deleted after one successful run of the new job. |
| D12 | Poster variants are cached in a manifest (see "CI job and poster cache"). |

## The API (verified)

- Endpoint: `POST https://next-live.kinoheld.de/graphql`, JSON body `{query, variables, operationName}`. It answers `access-control-allow-origin: *`, so the browser may call it. Responses are gzip-compressed.
- Query `programByMovie(cinemaIds, first, page)`: movie, then `showGroups`, then `shows`. 3 cinemas, `first: 100` gives one page (68 groups for 63 distinct movies on 2026-12-01, about 187 KB uncompressed). `fetchProgram` follows `paginatorInfo.hasMorePages`, with a cap of 20 pages.
- The same movie can appear in more than one group: movies are **merged by id**.
- Send the header `Accept-Language: de`, otherwise production countries come back in English. Verified in a real browser from `https://kinoschurke.de` on 2026-12-07: the header is allowed (the server's CORS answer lists `accept-language`) and honoured ("Spanien" with the header, "Spain" without).
- `show.urlSlug` is the public show id used in booking links. `show.id` is the internal id (not used).
- Flags (`flags { code name }`) are the only source for language, technique and series. The API's flag `category` is not reliable (4K is "event", Dolby Atmos is "language").
- Introspection works (`__type(name: "MovieInterface")`).

| Cinema | API id | Slug |
|---|---|---|
| Kino Blaue Brücke | 3623 | kino-blaue-bruecke-tuebingen |
| Kino Museum | 3625 | kino-museum-tuebingen |
| Kino Atelier | 3627 | kino-atelier-tuebingen |

| Auditorium id | Room name in the app |
|---|---|
| 11115 | Saal Tarantino |
| 11117 | Saal Spielberg |
| 11119 | Saal Kubrick |
| 11121 | Saal Almodóvar |
| 11123 | Saal Coppola |
| 11125 | Saal Arsenal |
| 11127 | Atelier |

## Architecture

```
CI (daily):  API -> normalize -> src/data/snapshot.json (committed)
browser:     snapshot.json (initial state) -> live API fetch -> replaces the state
             state -> buildViews() -> date / room / movie / event views
```

| Module | Job |
|---|---|
| `src/lib/cinemaLayout.js` | `CINEMA_LAYOUT` (cinema order, rooms), cinema ids, auditorium table |
| `src/lib/kinoheldApi.js` | `fetchProgram()`: query, pagination, `Accept-Language` header |
| `src/lib/normalizeProgram.js` | API groups to flat `{ movies, shows }`; also `getSlug` |
| `src/lib/showTags.js` | `LANGUAGE_VARIANTS`, `TECHNIQUES`, `classifyFlag` (see "Tags") |
| `src/lib/liveData.js` | `fetchLiveData()`: fetch plus normalize; throws on an empty answer so callers keep their old data |
| `src/lib/buildViews.js` | `{ movies, shows }` to the views the pages use, plus lookups |
| `src/lib/dates.js` | `addDays` (noon UTC, no daylight-saving surprises) |
| `src/lib/poster.js` | `sizedPoster`, `posterOnError`, `POSTER_WIDTH` (see "Posters") |
| `src/context/CinemaDataContext.jsx` | holds the data, the live refresh, `status`, and "today" |
| `scripts/buildSnapshot.mjs`, `getPosters.py`, `generateSitemap.mjs` | the CI steps (see "CI job and poster cache") |

All `src/lib` modules run in both Node and the browser (no `fs`, no `readline`).

The snapshot is the initial state, so the first render has data (no loading screen) and deep links such as `/rooms/saal-kubrick` stay valid. This matters because `usePageData` redirects when a slug is not in the data.

**Waiting for the first live result.** The provider exposes a `status`: `"loading"` (first live fetch running, the snapshot is shown), `"live"`, or `"failed"` (the first fetch failed or took longer than 10 seconds; the snapshot stays). While the status is `"loading"`, a `?show=` parameter or a page slug that the snapshot does not know is NOT dropped or redirected, because it may be newer than the snapshot: the show card stays closed and the pages show "Vorstellungen werden geladen…". Once the status is `"live"` the link opens normally; once it is `"failed"`, unknown parameters and slugs are dropped or redirected as before. After a failed fetch the provider retries by timer (after 15, 30 and 60 seconds, then stops), when the browser reports it is online again, and when the tab becomes visible again (at most every 15 seconds after a failure, every 30 minutes after a success). The lookup of `?show=` uses an own-property check, so `?show=constructor` is just an unknown show.

**"Today".** `today` is a local date held in provider state. It is refreshed when the tab becomes visible, and a timer moves it at the next local midnight (+1 s) and reschedules. The timelines run from 09:00 (`START_HOUR`) until 01:00 of the next morning (`END_HOUR` 25); the red time indicator is drawn only from 09:00 on.

**Posters.** Kinoheld's image server resizes on request: `<url>?w=<px>&fm=webp&q=85` (the parameters are not documented by Kinoheld). Widths: thumb 120, block 200, card 900 (`POSTER_WIDTH`). If a sized link fails, the image falls back to the original, then to `/placeholder-poster.png`. The card shows the `w=200` image (already loaded by the timeline block) blurred behind the big poster. Measured on 48 posters on 2026-12-07: originals 25.2 MB in total (average 537 KB, largest 5.4 MB), `w=200` 0.61 MB, `w=900` 6.5 MB. `index.html` has a `preconnect` to `static.kinoheld.de`. Poster boxes have a fixed `aspect-[2/3]` with `object-cover`, so wide posters do not stretch buttons or blocks. Known and accepted: when switching movies or dates, a block or the header can show the previous poster until the new one arrives. Timeline blocks are keyed by position on purpose, so reused elements animate to their new place (`transition-all` on `MovieBlock`); fixing the poster would need `key={show.id}` and lose that effect.

## CI job and poster cache

The workflow `.github/workflows/daily-refresh.yml` ("Daily Data Refresh", job `refresh-data`) runs at 03:00 UTC every day and on `workflow_dispatch`. Steps: install (`npm ci`), `buildSnapshot.mjs`, `getPosters.py`, `generateSitemap.mjs`, commit and push "[BOT] Update Movie Data" only if something changed. Netlify deploys `main` on every push (branch deploys off; a pull request gets a deploy preview). No secrets are needed beyond the default `GITHUB_TOKEN`. **Keep `@netlify/blobs` in `package.json`:** no code in the repo imports it, but the Netlify extensions installed on the site (prerender, user-agent blocker) generate edge functions at build time that import it from the site's `node_modules`. Without it the Netlify build fails at "Edge Functions bundling" with `Could not resolve "@netlify/blobs"` (this happened on 2026-12-07 after it was removed as "unused").

- `buildSnapshot.mjs` fetches live data and writes `src/data/snapshot.json` (`{ fetchedAt, movies, shows }`) only when movies or shows differ from the committed snapshot. An empty API answer is an error, so a good snapshot is never overwritten with nothing.
- `generateSitemap.mjs` builds the views from the snapshot with `buildViews` and lists the static pages, every movie, every room, every date and only the listed events (about 130 URLs).
- `getPosters.py` (`sync_posters`) keeps `public/poster-variants/{og,square}/<slug>.png` in step with the snapshot, using `src/data/poster-manifest.json` (slug to `{ url, lastSeen }`):
  - A variant is rebuilt only when the poster URL (without query) changed: a new movie, or a placeholder replaced by the real poster (the URL carries a version stamp `.v<digits>`), or the variant files are missing.
  - The original is downloaded to a temporary folder and deleted after the variants exist; originals are not kept in the repo.
  - `lastSeen` is refreshed at most every 7 days, so an unchanged program leaves the manifest unchanged.
  - A manifest entry (and its variants) is deleted 60 days after the movie was last in the snapshot.
  - A movie without a poster URL is skipped silently; a failed download keeps the old variants and retries on the next run.
  - Variants without a manifest entry (first run) start their 60-day countdown on that day.

## Data model

**Movie**

| Field | Type / rule |
|---|---|
| `id` | string. The API's numeric movie id, which is stable. Entries of type `DynamicMovie` (a series such as "Ray Gunn") get a new random id on every request, so for those the group's `urlSlug` is used. Never treat the id as a number |
| `title`, `slug` | `slug = getSlug(title)` (URLs `/movies/<slug>`) |
| `originalTitle` | string or null |
| `duration` | number, minutes (null if unknown; the end time falls back to 120 minutes) |
| `fsk`, `genre`, `director`, `production`, `distributor`, `description` | strings (or null), joined with ", " where the API gives lists; `production` needs the German header |
| `releaseDate` | `DD.MM.YYYY` (the API gives `YYYY-MM-DD`) |
| `actors` | string[] |
| `posterUrl` | `thumbnailImage.url` (the original on `static.kinoheld.de`, no size parameters) |
| `trailerId` | video id of the first YouTube trailer, or null |
| `languages`, `technique`, `series` | unique lists over the movie's shows: language variant ids (for example `["omdu", "ov"]`), technique names, event series names |

Movies are sorted by id in the snapshot.

**Show**

| Field | Type / rule |
|---|---|
| `id` | string, `urlSlug` (public show id) |
| `movieId` | string |
| `date`, `time` | `YYYY-MM-DD` and `HH:MM`, cut from `beginning` (already Europe/Berlin time with offset). `date` is the program day: a show before `START_HOUR` (09:00) belongs to the previous day, because the timelines run until 01:00 of the next morning. Only that rule uses date arithmetic (`addDays`) |
| `cinema` | cinema name as in `CINEMA_LAYOUT` |
| `room` | room name as in `CINEMA_LAYOUT`, from the auditorium id |
| `language` | language variant id (`"ov"`, `"omdu"`, `"omeu"`, `"omu"`) or `null` = German audio, no tag |
| `technique` | string[], for example `["Dolby Atmos", "4K"]` |
| `series` | string[] of event series names, for example `["Weird Wednesday"]` |
| `bookingUrl` | `https://www.kinoheld.de/kino/tuebingen/<cinema slug>/show/<id>?mode=widget&showId=<id>`; the API's `deeplink` wins if it starts with `https://` |

Shows are sorted by date, time, id.

**Rules**

- A show with an unknown cinema or auditorium id is skipped with a console warning. A group without a movie is skipped with a warning.
- "Today" is the local date computed when it is needed, never a UTC date computed once at module load.
- URLs and persisted values that must not change: `?show=<showId>-<HH-MM>` (`getShowHash`); slugs of movies, rooms and events; the favorites `showHash`.
- Favorites: on load, movie favorites whose `movieId` is not a string (old list-position ids) are removed. The cleanup needs no movie data, so it cannot delete a favorite for a movie newer than the snapshot.
- Display order: the date view, room view and event view follow date, then the layout order of cinemas and rooms, then event name. Inside a room, showings are sorted by time. The movie list is ordered like a program: most showings in the next 7 days first, then first upcoming screening, then title. (Measured against the old order on 48 movies: rank correlation 0.84, 7 of the old top 8 in the new top 8. Kinoheld's `sortByShowsCount` ranks far-future presales first, so it is not used.) `buildViews(data, today)` takes today's local date as a parameter, so it stays a pure function.

## Tags: language, technique, series

Every API flag is classified once, in `src/lib/showTags.js` (`classifyFlag({ code, name })`), into exactly one group:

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

Language flags are matched by `code` first (their display names change with the request language: `subtitled` is "OmU" with `Accept-Language: de` but "subtitled OV" without it), then by lowercase name, so a returning "OmeU" is recognised.

Rules:

- An empty flag name is dropped. A show with more than one language flag keeps the first and logs a warning (does not occur today). Duplicate technique or series names on one show are collapsed.
- Adding a language case is one row in `LANGUAGE_VARIANTS`, a technique is one entry in `TECHNIQUES`, a series needs no code.
- Event pages: the event view has one entry per tag (`kind` is `series`, `language` or `technique`; `listed` is true only for series). Only listed entries get a button on `/events`. The language and technique pages are an easter egg: clicking a tag pill on a card goes to `/events/<slug>` (for example `/events/omdu`, `/events/4k`), and the URL also works when typed. Listed entries are sorted first, so `/events` and every redirect land on a real series. With no listed series, `/events` stays on `/events` with "Keine Events verfügbar".
- Filter: the filter buttons are the language variants (keys are variant ids, matched against `show.language`). Technique tags are not filters.
- Movie page: one language pill per variant over the movie's shows (a movie with OmdU and OV shows gets two pills); technique pills are shown on the show card only, because technique differs per show.

## Views

The four view shapes (date, room, movie, event: nested date, cinema, room, showings) are built in the browser by `buildViews()`. Lookups: `moviesById` and `showsByHash` (each value is `{ show, movieInfo, date }`). A showing inside the views is `{ id, time, endTime, movieId, language, technique, series, bookingUrl }`. `endTime` is computed with plain minute arithmetic (wraps past midnight), not with `Date`. The room view keeps all cinemas and rooms, even empty ones; the other views leave out empty cinemas and rooms.

## Examples

API show to app show:

```
beginning "2026-10-13T14:45:00+02:00", urlSlug "79543", auditorium {id "11117"}, cinema {id "3623"},
flags [{name "OMdU"}]
->
{ id: "79543", date: "2026-10-13", time: "14:45", cinema: "Kino Blaue Brücke", room: "Saal Spielberg",
  language: "omdu", technique: [], series: [],
  bookingUrl: "https://www.kinoheld.de/kino/tuebingen/kino-blaue-bruecke-tuebingen/show/79543?mode=widget&showId=79543" }
```

(Checked by running `normalizeProgram` on this input on 2026-12-07.) The same show at `00:30` gets `date: "2026-10-12"`, and an `http://` deeplink is ignored in favour of the minimal link.

Share link hash: show `79543` at 14:45 gives `?show=79543-14-45`.

## Manual test list

1. `/dates`, `/rooms`, `/movies`, `/events` open and show the same layout as before, for several dates.
2. All 7 rooms appear in the room view with correct names; room URLs like `/rooms/saal-kubrick` work.
3. A deep link to an existing movie, room, date and event loads without redirecting away.
4. An old share link `?show=<id>-<HH-MM>` for a still-listed show opens the movie card.
5. Favorites: a show favorite survives a reload; an old movie favorite disappears without an error.
6. Filters (OmdU, OmeU, OmU, OV) work, and the label list looks right.
7. Movie card: runtime, FSK, genre, description, poster, trailer button and cast display.
8. The booking button opens the booking page (new tab) for the right show at every cinema. Checked 2026-12-07 for Blaue Brücke, Museum and Atelier: title, date, time, room and the seat plan are right. The old links also carried `cid`, `layout`, `design`, `hostTheme`, `checkoutHost`, `rb` and `setConsentCookie`; the page looks the same without them (cookie banner in both). Unknown: what `cid` is for (see "Open items").
9. A movie with two trailers or none, and a movie without a poster, do not break the card.
10. Events with no Kinoheld booking (concerts, comedy) still open a booking page.
11. Offline or blocked API: the snapshot data is shown, with no crash.
12. Keep the tab open across midnight: the past-date filter updates (no stale "today").
13. Past days no longer appear; today's already-started shows still appear.
14. The daily job (`workflow_dispatch` on `main`) produces a snapshot (only when the program changed), the sitemap, poster variants and `poster-manifest.json`, and Netlify builds the commit. A second run with an unchanged program commits nothing.
15. A share link to a show newer than the bundled snapshot still opens its card once the live data has arrived.
16. A direct link to a movie page newer than the snapshot shows "Vorstellungen werden geladen…" for a moment and then that movie, not the first one.
17. With the network offline: unknown links fall back (parameter dropped, redirect to the first option) at the latest after 10 seconds; going online again loads the live data without a reload.
18. `?show=constructor` and `?show=toString` do not crash the page.
19. Old movie favorites (a number as `movieId`) are removed on the next page load; the favorites page then says "Keine Favoriten vorhanden".
20. A week without any listed event series: `/events` stays on `/events` with "Keine Events verfügbar"; `/events/omdu` still opens.
21. Between 00:00 and 09:00 the red time indicator is not drawn; the page scrolls to the first showing of the day. From 09:00 it is back.
22. Any page with the loading or "no data" notice keeps the header, the hour bar and (on mobile) the bottom navbar; on mobile the footer is hidden while no timelines are shown.
23. A show that starts before 09:00 (for example 00:30) appears on the previous day's timeline, at the right end. Checked with synthetic data only: no such show exists in the live data yet.
24. Network tab on `/movies`: every poster request carries `?w=`; thumbs `w=120`, blocks `w=200`, the header `w=900`. A broken poster URL falls back to the original and then to the placeholder, without a loop.

## Out of scope

- A Netlify proxy or other backend for the API (D2).
- Migrating old movie favorites (D3).
- Service worker or offline caching changes.
- New features or visual changes.

## Open items

Known, low risk, not scheduled:

- **TMDB token (accepted risk, decided 2026-12-07):** a read-only bearer token is committed at `src/utils/utils.js:75`, so it is in git history and in the browser bundle (used by `getMovieIMDBID` for the IMDb link on the movie card). The worst case is that its rate limit gets used up, which has not happened. Options if that changes: rotate the token and move it to a build env var (`VITE_TMDB_TOKEN`, keeps it out of git but not out of the bundle), a Netlify function (token stays secret), or look up the IMDb id in the daily job and store it in the snapshot (token becomes a GitHub secret).
- **`cid`:** the old booking links carried a per-cinema `cid` parameter (Blaue Brücke and Atelier had the same value, Museum another). The new links omit it and the booking page works, but only Kinoheld or the cinemas can say whether it attributes bookings (for example in their statistics).
- **Stale-data hint:** no hint is shown when the live fetch fails (console warning only).
- **`fetchedAt`:** written to the snapshot, never read.
- **Time zone:** "today" and the time indicator use the browser's local time, the cinemas run on Berlin time. Fine for a local site.
- **After midnight:** `removePastDates` drops the old day at 00:00, although its timeline runs until 01:00, so shows between 00:00 and 01:00 disappear early.
- **Nits:** the tab title shows an unknown date after a failed fetch; the 404 page hot-links an external image; `MovieCard` renders a `<button>` inside a `<button>` (React warning, older than this work); the movie-page header requests the `w=900` poster even when collapsed.
