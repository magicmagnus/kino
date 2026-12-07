import { fetchProgram } from "./kinoheldApi.js";
import { normalizeProgram } from "./normalizeProgram.js";

/**
 * Fetches the current program from the API and returns { movies, shows }.
 * Throws when the answer is empty, so callers keep their old data instead of showing nothing.
 */
export async function fetchLiveData(signal) {
    const groups = await fetchProgram(undefined, signal);
    const data = normalizeProgram(groups);
    if (data.movies.length === 0 || data.shows.length === 0) {
        throw new Error("API returned no movies or no shows");
    }
    return data;
}
