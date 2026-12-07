import {
    createContext,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import snapshot from "../data/snapshot.json";
import { buildViews } from "../lib/buildViews";
import { fetchLiveData } from "../lib/liveData";
import { todayLocal } from "../utils/utils";

const CinemaDataContext = createContext(null);

const REFRESH_AFTER_MS = 30 * 60 * 1000; // refetch when the tab comes back after 30 minutes
const RETRY_AFTER_MS = 15 * 1000; // after a failed fetch, try again at most this often
const FETCH_TIMEOUT_MS = 10 * 1000; // give up on a request that takes longer than this
const MAX_RETRIES = 3; // timer retries after a failure: 15 s, 30 s, 60 s (then wait for tab focus / online)

/**
 * CinemaDataProvider - holds the cinema data and the views built from it
 * (dateView, roomView, movieView, eventView, moviesById, showsByHash) and a `status`:
 *   "loading" the first live fetch is still running (the snapshot is shown meanwhile)
 *   "live"    live data arrived
 *   "failed"  the first live fetch failed, the snapshot stays
 *
 * The bundled snapshot is the initial data, so the first render already has data.
 * Wrap the app with this provider.
 */
export const CinemaDataProvider = ({ children }) => {
    const [data, setData] = useState({
        movies: snapshot.movies,
        shows: snapshot.shows,
    });
    const [today, setToday] = useState(todayLocal);
    const [status, setStatus] = useState("loading");
    const lastAttempt = useRef(0);
    const lastFailed = useRef(false);

    useEffect(() => {
        let controller = new AbortController();

        let retryTimer;
        let failures = 0;

        const load = async () => {
            controller.abort(); // cancel a request that is still running
            clearTimeout(retryTimer); // a manual retry replaces a scheduled one
            controller = new AbortController();
            const current = controller;
            lastAttempt.current = Date.now();

            let timedOut = false;
            const timer = setTimeout(() => {
                timedOut = true;
                current.abort();
            }, FETCH_TIMEOUT_MS);

            try {
                setData(await fetchLiveData(current.signal));
                lastFailed.current = false;
                failures = 0;
                setStatus("live");
            } catch (error) {
                // An abort we did not cause by the timeout means: replaced by a newer request, or unmounted.
                if (error.name === "AbortError" && !timedOut) return;
                lastFailed.current = true;
                console.warn(
                    "Live data failed, showing the saved snapshot:",
                    error,
                );
                if (failures < MAX_RETRIES) {
                    retryTimer = setTimeout(
                        load,
                        RETRY_AFTER_MS * 2 ** failures,
                    );
                    failures += 1;
                }
                setStatus((current) =>
                    current === "loading" ? "failed" : current,
                );
            } finally {
                clearTimeout(timer);
            }
        };

        // Tab came back: pick up a new day, and refresh data that got old (or retry after a failure).
        const handleVisibilityChange = () => {
            if (document.visibilityState !== "visible") return;
            setToday(todayLocal());
            const waitMs = lastFailed.current
                ? RETRY_AFTER_MS
                : REFRESH_AFTER_MS;
            if (Date.now() - lastAttempt.current > waitMs) load();
        };

        // The browser is online again: retry right away if the last fetch failed.
        const handleOnline = () => {
            if (lastFailed.current) load();
        };

        load();
        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("online", handleOnline);
        return () => {
            controller.abort();
            clearTimeout(retryTimer);
            document.removeEventListener(
                "visibilitychange",
                handleVisibilityChange,
            );
            window.removeEventListener("online", handleOnline);
        };
    }, []);

    // Move "today" at local midnight, for a tab that stays open and visible all night.
    useEffect(() => {
        let timer;
        const scheduleNextMidnight = () => {
            const now = new Date();
            const nextMidnight = new Date(
                now.getFullYear(),
                now.getMonth(),
                now.getDate() + 1,
            );
            // +1 s so todayLocal() is certainly the new day when the timer fires
            timer = setTimeout(
                () => {
                    setToday(todayLocal());
                    scheduleNextMidnight();
                },
                nextMidnight - now + 1000,
            );
        };
        scheduleNextMidnight();
        return () => clearTimeout(timer);
    }, []);

    const views = useMemo(() => buildViews(data, today), [data, today]);
    const value = useMemo(() => ({ ...views, status }), [views, status]);

    return (
        <CinemaDataContext.Provider value={value}>
            {children}
        </CinemaDataContext.Provider>
    );
};

export const useCinemaData = () => {
    const context = useContext(CinemaDataContext);
    if (!context) {
        throw new Error("useCinemaData must be used within CinemaDataProvider");
    }
    return context;
};
