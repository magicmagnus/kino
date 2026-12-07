import { CINEMA_LAYOUT } from "./cinemaLayout.js";
import { getSlug } from "./normalizeProgram.js";
import { getLanguageVariant } from "./showTags.js";
import { addDays } from "./dates.js";

const DEFAULT_DURATION = 120; // minutes, used when the API has no runtime

/** The id used in share links (?show=...) and in favorites. Keep this format. */
export const getShowHash = (show) =>
    `${show.id}-${show.time.replace(":", "-")}`;

/** "19:45" + 96 minutes -> "21:21". Wraps past midnight ("23:00" + 120 -> "01:00"). */
export function calculateEndTime(time, duration) {
    const [hours, minutes] = time.split(":").map(Number);
    const total = hours * 60 + minutes + (duration ?? DEFAULT_DURATION);
    const endHours = Math.floor(total / 60) % 24;
    const endMinutes = total % 60;
    return `${String(endHours).padStart(2, "0")}:${String(endMinutes).padStart(2, "0")}`;
}

function groupBy(items, getKey) {
    const groups = new Map();
    for (const item of items) {
        const key = getKey(item);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    }
    return groups;
}

const byTime = (a, b) => a.time.localeCompare(b.time);
const byDate = ([a], [b]) => a.localeCompare(b);

/** The small object the timeline components render for one screening. */
const toShowing = (show, moviesById) => ({
    id: show.id,
    time: show.time,
    endTime: calculateEndTime(show.time, moviesById[show.movieId].duration),
    movieId: show.movieId,
    language: show.language,
    technique: show.technique,
    series: show.series,
    bookingUrl: show.bookingUrl,
});

/**
 * date -> cinema -> room -> showings, in the order of CINEMA_LAYOUT.
 * Cinemas and rooms without showings are left out.
 * Used for the date view, for each movie, and for each event.
 */
function buildDayTree(shows, moviesById) {
    return [...groupBy(shows, (show) => show.date)]
        .sort(byDate)
        .map(([date, dayShows]) => ({
            date,
            theaters: Object.values(CINEMA_LAYOUT)
                .map((cinema) => ({
                    name: cinema.name,
                    rooms: cinema.rooms
                        .map((room) => ({
                            name: room,
                            showings: dayShows
                                .filter(
                                    (s) =>
                                        s.cinema === cinema.name &&
                                        s.room === room,
                                )
                                .sort(byTime)
                                .map((s) => toShowing(s, moviesById)),
                        }))
                        .filter((room) => room.showings.length > 0),
                }))
                .filter((theater) => theater.rooms.length > 0),
        }));
}

/** cinema -> room -> date -> showings. All cinemas and rooms are kept, even when empty. */
function buildRoomView(shows, moviesById) {
    return Object.values(CINEMA_LAYOUT).map((cinema) => ({
        name: cinema.name,
        rooms: cinema.rooms.map((room) => {
            const roomShows = shows.filter(
                (s) => s.cinema === cinema.name && s.room === room,
            );
            return {
                name: room,
                slug: getSlug(room),
                dates: [...groupBy(roomShows, (s) => s.date)]
                    .sort(byDate)
                    .map(([date, list]) => ({
                        date,
                        showings: list
                            .sort(byTime)
                            .map((s) => toShowing(s, moviesById)),
                    })),
            };
        }),
    }));
}

/**
 * One entry per movie, each with its own day tree.
 * Ordered like a program: the movies with the most showings in the next 7 days first,
 * then by first upcoming screening, then by title.
 */
function buildMovieView(movies, shows, moviesById, today) {
    const showsByMovie = groupBy(shows, (s) => s.movieId);
    const weekEnd = addDays(today, 7); // exclusive
    const rank = new Map(
        movies.map((movie) => {
            const upcoming = (showsByMovie.get(movie.id) ?? []).filter(
                (s) => s.date >= today,
            );
            return [
                movie.id,
                {
                    thisWeek: upcoming.filter((s) => s.date < weekEnd).length,
                    first: upcoming[0]
                        ? `${upcoming[0].date} ${upcoming[0].time}`
                        : "9999", // shows are sorted
                },
            ];
        }),
    );
    return [...movies]
        .sort((a, b) => {
            const ra = rank.get(a.id);
            const rb = rank.get(b.id);
            return (
                rb.thisWeek - ra.thisWeek ||
                ra.first.localeCompare(rb.first) ||
                a.title.localeCompare(b.title)
            );
        })
        .map((movie) => ({
            ...movie,
            dates: buildDayTree(showsByMovie.get(movie.id) ?? [], moviesById),
        }));
}

/**
 * One entry per tag page, each with its own day tree: event series (listed), plus language
 * and technique tags (kept as hidden pages, reachable by clicking a tag or by URL).
 */
function buildEventView(shows, moviesById) {
    const eventShows = new Map(); // slug -> { slug, name, shows }
    for (const show of shows) {
        const entries = [
            ...(show.language
                ? [
                      {
                          kind: "language",
                          name:
                              getLanguageVariant(show.language)?.label ??
                              show.language,
                      },
                  ]
                : []),
            ...show.technique.map((name) => ({ kind: "technique", name })),
            ...show.series.map((name) => ({ kind: "series", name })),
        ];
        for (const { kind, name } of entries) {
            const slug = getSlug(name);
            if (!eventShows.has(slug))
                eventShows.set(slug, {
                    slug,
                    name,
                    kind,
                    listed: kind === "series",
                    shows: [],
                });
            eventShows.get(slug).shows.push(show);
        }
    }
    return [...eventShows.values()]
        .sort(
            (a, b) =>
                Number(b.listed) - Number(a.listed) ||
                a.name.localeCompare(b.name),
        )
        .map(({ slug, name, kind, listed, shows: list }) => ({
            slug,
            name,
            kind,
            listed,
            dates: buildDayTree(list, moviesById),
        }));
}

/**
 * Turns the flat { movies, shows } into everything the pages need.
 * Pure function: same input, same output, no I/O, so it runs in Node and in the browser.
 * `today` ("YYYY-MM-DD", local date) is a parameter instead of reading the clock in here.
 */
export function buildViews({ movies, shows }, today) {
    const moviesById = Object.fromEntries(
        movies.map((movie) => [movie.id, movie]),
    );
    const showsByHash = Object.fromEntries(
        shows.map((show) => [
            getShowHash(show),
            { show, movieInfo: moviesById[show.movieId], date: show.date },
        ]),
    );
    return {
        dateView: buildDayTree(shows, moviesById),
        roomView: buildRoomView(shows, moviesById),
        movieView: buildMovieView(movies, shows, moviesById, today),
        eventView: buildEventView(shows, moviesById),
        moviesById,
        showsByHash,
    };
}
