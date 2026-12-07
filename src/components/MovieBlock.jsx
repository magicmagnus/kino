import {
    timeToPixels,
    HOUR_WIDTH,
    HOUR_WIDTH_LARGE,
    HOUR_WIDTH_XL,
    TOTAL_HOURS,
} from "../utils/utils";
import { openShowModal } from "../hooks/useShowParameter";
import { getLanguageVariant } from "../lib/showTags";
import { useFavorites } from "../context/FavoritesContext";
import { useCinemaData } from "../context/CinemaDataContext";
import { getShowHash } from "../lib/buildViews";
import {
    sizedPoster,
    posterOnError,
    POSTER_WIDTH,
    PLACEHOLDER_POSTER,
} from "../lib/poster";

const MovieBlock = (props) => {
    const { show, showIdx } = props;

    const { isFavorited } = useFavorites();

    const { moviesById } = useCinemaData();
    const movieInfo = moviesById[show.movieId];
    const languageVariant = getLanguageVariant(show.language);
    const otherAttribute = show.series[0]; // the first event series, shown as the pink pill

    const showHash = show ? getShowHash(show) : null;
    const isAnyFavorite = isFavorited(show.movieId, showHash);
    const bookmarkSource = isAnyFavorite
        ? "/bookmark-solid-full.svg"
        : "/bookmark-regular-full.svg";

    const handleClick = () => {
        openShowModal(show);
    };

    // compute pixel positions using imported timeToPixels and expose them as CSS vars
    const left = timeToPixels(show.time, HOUR_WIDTH);
    const width = timeToPixels(show.endTime, HOUR_WIDTH) - left;
    const leftLg = timeToPixels(show.time, HOUR_WIDTH_LARGE);
    const widthLg = timeToPixels(show.endTime, HOUR_WIDTH_LARGE) - leftLg;
    const leftXl = timeToPixels(show.time, HOUR_WIDTH_XL);
    const widthXl = timeToPixels(show.endTime, HOUR_WIDTH_XL) - leftXl;

    return (
        <button
            onClick={handleClick}
            key={showIdx}
            style={{
                "--hour-width": `${HOUR_WIDTH}px`,
                "--hour-width-lg": `${HOUR_WIDTH_LARGE}px`,
                "--hour-width-xl": `${HOUR_WIDTH_XL}px`,
                "--total-hours": TOTAL_HOURS,
                "--left": `${left}px`,
                "--width": `${width}px`,
                "--left-lg": `${leftLg}px`,
                "--width-lg": `${widthLg}px`,
                "--left-xl": `${leftXl}px`,
                "--width-xl": `${widthXl}px`,
            }}
            className={`movieblock absolute left-[var(--left)] top-0 mt-[5px] flex h-[calc(var(--hour-width)-0.75rem)] w-[var(--width)] items-center rounded-lg bg-neutral-700 text-white transition-all duration-200 hover:scale-105 hover:bg-neutral-600 lg:left-[var(--left-lg)] lg:mt-[6px] lg:h-[calc(var(--hour-width-lg)-0.75rem)] lg:w-[var(--width-lg)] lg:rounded-lg 2xl:left-[var(--left-xl)] 2xl:mt-[8px] 2xl:h-[calc(var(--hour-width-xl)-1rem)] 2xl:w-[var(--width-xl)]`}
        >
            {/* poster */}
            <div className="aspect-[2/3] h-full shrink-0 overflow-hidden rounded-l-lg bg-neutral-800">
                <img
                    src={
                        sizedPoster(movieInfo.posterUrl, POSTER_WIDTH.block) ||
                        PLACEHOLDER_POSTER
                    }
                    alt={movieInfo.title}
                    className="h-full w-full object-cover"
                    onError={posterOnError(movieInfo.posterUrl)}
                />
            </div>
            {/* wrapper for title, tags, time */}
            <div className="relative flex h-full flex-grow flex-col justify-between overflow-hidden px-3 py-2 text-left">
                {/* Bookmark Icon */}
                {isAnyFavorite && (
                    <div className="absolute right-2 top-0 lg:right-2.5 2xl:right-3">
                        <img
                            src={bookmarkSource}
                            alt="Bookmark"
                            className="h-6 drop-shadow-lg lg:h-7 2xl:h-8"
                            style={{
                                filter: "drop-shadow(0 0 1px rgba(0, 0, 0, 0.7))",
                            }}
                        />
                    </div>
                )}
                {/* title */}
                <h1
                    className={
                        "text-sm font-semibold lg:text-base 2xl:-mt-0.5 2xl:text-lg" +
                        (languageVariant || otherAttribute
                            ? " line-clamp-2"
                            : " line-clamp-3")
                    }
                >
                    {movieInfo.title}
                </h1>
                {/* tags, time */}
                <div className="flex flex-col gap-1 text-xs lg:text-sm 2xl:text-base">
                    <div className="mx-[-0.2rem] flex max-w-full items-center gap-1.5 overflow-hidden">
                        {otherAttribute && (
                            <div
                                className={
                                    "max-w-fit overflow-hidden rounded-full px-1.5 py-0.5 " +
                                    (otherAttribute === "Apéro Film"
                                        ? " bg-[#fe5e08] text-[#fef2e6]"
                                        : " bg-pink-700 text-pink-200")
                                }
                            >
                                <p className="truncate font-medium">
                                    {otherAttribute}
                                </p>
                            </div>
                        )}
                        {languageVariant && (
                            <div className="flex-shrink-0 rounded-full bg-rose-700 px-1.5 py-0.5 text-rose-200">
                                <p className="font-medium">
                                    {languageVariant.label}
                                </p>
                            </div>
                        )}
                    </div>
                    <p className="line-clamp-1 font-notoSans">
                        {show.time} - {show.endTime}
                    </p>
                </div>
            </div>
        </button>
    );
};

export default MovieBlock;
