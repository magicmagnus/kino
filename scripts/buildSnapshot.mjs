import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fetchLiveData } from "../src/lib/liveData.js";

const SNAPSHOT_PATH = "src/data/snapshot.json";

// fetchLiveData refuses an empty answer, so a good snapshot is never overwritten with nothing.
const { movies, shows } = await fetchLiveData();

const previous = existsSync(SNAPSHOT_PATH)
    ? JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8"))
    : null;
const unchanged =
    previous &&
    JSON.stringify([previous.movies, previous.shows]) ===
        JSON.stringify([movies, shows]);

if (unchanged) {
    console.log("snapshot unchanged, nothing written");
} else {
    const snapshot = { fetchedAt: new Date().toISOString(), movies, shows };
    writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot));
    console.log(
        `snapshot written: ${movies.length} movies, ${shows.length} shows`,
    );
}
