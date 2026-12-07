import slugify from "slugify";
import { CINEMA_BY_ID, ROOM_BY_AUDITORIUM_ID } from "./cinemaLayout.js";
import { classifyFlag } from "./showTags.js";
import { addDays } from "./dates.js";
import { START_HOUR } from "../utils/utils.js";

export const getSlug = (text) =>
    slugify(text, { lower: true, strict: true, locale: "de" });

const joinNames = (list) =>
    list?.length ? list.map((x) => x.name).join(", ") : null;

// "2026-11-19" -> "19.11.2026"
const formatReleaseDate = (iso) =>
    iso ? iso.split("-").reverse().join(".") : null;

function toBookingUrl(show, cinema) {
    // events sold elsewhere; only https links are used as a link target
    if (show.deeplink?.startsWith("https://")) return show.deeplink;
    return (
        `https://www.kinoheld.de/kino/tuebingen/${cinema.slug}/show/${show.urlSlug}` +
        `?mode=widget&showId=${show.urlSlug}`
    );
}

// Normal movies have a stable numeric id. "DynamicMovie" entries (a series, for
// example) get a new random id on every request, so use the group's urlSlug.
const getMovieKey = (group) => {
    const id = String(group.movie.id);
    return /^\d+$/.test(id) ? id : group.urlSlug;
};

// Sorts the flags of one show into the three groups.
function classifyFlags(flags, showId) {
    const tags = { language: null, technique: [], series: [] };
    for (const flag of flags) {
        const c = classifyFlag(flag);
        if (!c) continue;
        if (c.kind === "language") {
            if (tags.language && tags.language !== c.id) {
                console.warn(
                    `Show ${showId}: more than one language flag, keeping "${tags.language}"`,
                );
            } else {
                tags.language = c.id;
            }
        } else if (c.kind === "technique") {
            if (!tags.technique.includes(c.name)) tags.technique.push(c.name);
        } else {
            if (!tags.series.includes(c.name)) tags.series.push(c.name);
        }
    }
    return tags;
}

function toMovie(raw, id) {
    const youtube = raw.trailers?.find((t) => t.format === "YOUTUBE");
    return {
        id,
        title: raw.title,
        slug: getSlug(raw.title),
        originalTitle: raw.titleOriginal || null,
        duration: raw.duration || null, // minutes
        fsk: raw.contentRating?.name ?? null,
        genre: joinNames(raw.genres),
        director: joinNames(raw.directors),
        production: joinNames(raw.productionCountries),
        distributor: raw.distributor || null,
        releaseDate: formatReleaseDate(raw.released),
        description: raw.description || null,
        actors: (raw.actors ?? []).map((a) => a.name),
        posterUrl: raw.thumbnailImage?.url ?? null,
        trailerId: youtube?.remoteVideoId ?? null,
        languages: [], // language variant ids over all shows of the movie
        technique: [],
        series: [],
    };
}

/**
 * API groups -> flat { movies, shows }.
 * The same movie can appear in several groups, so movies are merged by id.
 */
export function normalizeProgram(groups) {
    const movies = new Map();
    const shows = new Map();

    for (const group of groups) {
        if (!group.movie) {
            console.warn(`Skipping group ${group.urlSlug}: it has no movie`);
            continue;
        }
        const movieId = getMovieKey(group);
        if (!movies.has(movieId)) {
            movies.set(movieId, toMovie(group.movie, movieId));
        }
        const movie = movies.get(movieId);

        for (const showGroup of group.showGroups ?? []) {
            for (const raw of showGroup.shows?.data ?? []) {
                // cinema and auditorium can be null in the API
                const cinema = CINEMA_BY_ID[raw.cinema?.id];
                const room = ROOM_BY_AUDITORIUM_ID[raw.auditorium?.id];
                if (!cinema || !room) {
                    console.warn(
                        `Skipping show ${raw.urlSlug}: unknown cinema ${raw.cinema?.id} or auditorium ${raw.auditorium?.id}`,
                    );
                    continue;
                }
                // "2026-10-13T14:45:00+02:00": already local time, so just cut it
                const [calendarDate, rest] = raw.beginning.split("T");
                const time = rest.slice(0, 5);
                // A late show ("00:30") belongs to the program day that started the evening
                // before: the timelines run from START_HOUR until 1 AM of the next day.
                const date =
                    Number(time.slice(0, 2)) < START_HOUR
                        ? addDays(calendarDate, -1)
                        : calendarDate;
                const tags = classifyFlags(raw.flags, raw.urlSlug);
                shows.set(raw.urlSlug, {
                    id: raw.urlSlug,
                    movieId: movie.id,
                    date,
                    time,
                    cinema: cinema.name,
                    room,
                    language: tags.language, // "omdu" | ... | null (German, no tag)
                    technique: tags.technique,
                    series: tags.series,
                    bookingUrl: toBookingUrl(raw, cinema),
                });
                if (tags.language && !movie.languages.includes(tags.language))
                    movie.languages.push(tags.language);
                for (const name of tags.technique)
                    if (!movie.technique.includes(name))
                        movie.technique.push(name);
                for (const name of tags.series)
                    if (!movie.series.includes(name)) movie.series.push(name);
            }
        }
    }

    return {
        movies: [...movies.values()].sort((a, b) => a.id.localeCompare(b.id)),
        shows: [...shows.values()].sort(
            (a, b) =>
                a.date.localeCompare(b.date) ||
                a.time.localeCompare(b.time) ||
                a.id.localeCompare(b.id),
        ),
    };
}
