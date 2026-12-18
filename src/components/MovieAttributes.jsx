import React, { useState, useEffect } from "react";
import { getMovieIMDBID, openYouTube } from "../utils/utils";
import { useNavigate } from "react-router-dom";
import { getSlug } from "../lib/normalizeProgram";
import { getLanguageVariant } from "../lib/showTags";
import { closeShowModal } from "../hooks/useShowParameter";
import {
    sizedPoster,
    posterOnError,
    POSTER_WIDTH,
    PLACEHOLDER_POSTER,
} from "../lib/poster";

const CINEMA_ICONS = {
    "Kino Blaue Brücke": { path: "/bb.svg", color: "#1611FF", extraStyles: "" },
    "Kino Museum": {
        path: "/museum.svg",
        color: "#ED2C00",
        extraStyles: " mb-1 pl-0.5",
    },
    "Kino Atelier": {
        path: "/atelier.svg",
        color: "#6DEAD8CC",
        extraStyles: " mb-0.5 pl-0.5",
    },
};

const MovieAttributes = (props) => {
    const {
        children,
        posterUrl,
        title,
        duration,
        genre,
        director,
        actors,
        releaseDate,
        originalTitle,
        production,
        fsk,
        languages = [],
        technique = [],
        series = [],
        description,
        isCard,
        cinema,
        trailerId,
    } = props;

    const navigate = useNavigate();

    // fade-in for the big poster, on top of the blurred small one
    const imageStyles = {
        transition: "opacity 0.3s ease-in-out",
    };

    const [imageLoaded, setImageLoaded] = useState(false);

    const languageVariants = languages.map(getLanguageVariant).filter(Boolean);
    const otherAttribute = series[0]; // the first event series, shown as the pink pill
    const shownTechnique = isCard ? technique : []; // technique differs per show, so only the show card lists it

    const cinemaIcon = CINEMA_ICONS[cinema];

    // Simplified event navigation handler
    const handleEventClick = (slug) => {
        if (isCard) {
            // Close modal first, then navigate
            closeShowModal();
            navigate(`/events/${slug}`);
        } else {
            navigate(`/events/${slug}`);
        }
    };

    let hours = Math.floor(duration / 60);
    let minutes = duration % 60;
    let durationText = `${hours}h ${minutes}min`;

    const [imdbUrl, setImdbUrl] = useState("");
    const [letterboxdUrl, setLetterboxdUrl] = useState("");

    useEffect(() => {
        const fetchMovieIds = async () => {
            const id = await getMovieIMDBID(title);

            if (id) {
                setImdbUrl(`https://www.imdb.com/title/${id}`);
                setLetterboxdUrl(`https://letterboxd.com/imdb/${id}/`);
            }
        };

        fetchMovieIds();
    }, [title]);

    const classNameExternalButton =
        "flex h-auto flex-shrink-0 items-center justify-center gap-1.5 rounded-lg bg-neutral-700 p-2 px-2.5 text-xs font-medium text-neutral-200 lg:px-3 lg:text-base 2xl:gap-3 lg:gap-2 2xl:px-4 2xl:text-lg hover:bg-neutral-600";

    return (
        <>
            {/* container poster, title, attributes, descripction */}
            <div
                className={
                    "relative flex h-full w-full flex-col overflow-auto portrait:flex-col landscape:flex-row" +
                    (isCard
                        ? " justify-start rounded-2xl landscape:before:absolute landscape:before:bottom-0 landscape:before:left-0 landscape:before:h-28 landscape:before:w-full landscape:before:bg-gradient-to-t landscape:before:from-neutral-950 landscape:before:to-transparent"
                        : " ")
                }
            >
                {/* poster  */}
                <div className="w-full bg-neutral-800 landscape:h-full landscape:w-auto">
                    <div className="relative w-full overflow-hidden pb-[150%] landscape:aspect-[2/3] landscape:h-full landscape:w-auto landscape:pb-0">
                        {/* small version, blurred, while the big one loads (it is usually cached already from the timeline) */}
                        {posterUrl && (
                            <img
                                src={sizedPoster(posterUrl, POSTER_WIDTH.block)}
                                alt=""
                                aria-hidden="true"
                                className="absolute left-0 top-0 h-full w-full scale-100 object-cover blur-xl"
                            />
                        )}
                        <img
                            src={
                                sizedPoster(posterUrl, POSTER_WIDTH.card) ||
                                PLACEHOLDER_POSTER
                            }
                            style={{
                                ...imageStyles,
                                opacity: imageLoaded ? 1 : 0,
                            }}
                            onLoad={() => setImageLoaded(true)}
                            alt={title}
                            className="absolute left-0 top-0 h-full w-full object-cover"
                            onError={posterOnError(posterUrl)}
                        />
                    </div>
                </div>
                {/* title, attributes, descripction */}
                <div
                    className={
                        "flex w-full flex-1 flex-col justify-start gap-4 p-4 pt-0 lg:p-6 lg:pt-0 landscape:overflow-scroll landscape:2xl:p-8 landscape:2xl:pt-0 " +
                        (isCard
                            ? " portrait:mb-28 landscape:mb-20 landscape:lg:mb-24"
                            : " max-w-[750px]")
                    }
                >
                    {/* title and bookmark */}

                    <div className="mx-1 flex items-start justify-between gap-1 landscape:mr-10">
                        <h2 className="-mb-1 mt-3 text-left font-antonsc text-4xl leading-tight lg:-mb-0 lg:mt-4 lg:text-5xl lg:leading-tight 2xl:mb-2 2xl:mt-5 2xl:text-6xl 2xl:leading-tight landscape:mr-12">
                            {title}
                        </h2>

                        <div className="flex-shrink-0">{children}</div>
                    </div>

                    {/* just attributes */}
                    <div className="flex flex-col items-start justify-center gap-2 rounded-xl bg-neutral-800 px-2 py-2 text-left text-sm lg:text-base 2xl:text-base portrait:pb-2 landscape:block landscape:columns-2 landscape:gap-x-6 landscape:px-3">
                        {/* Always visible content */}
                        {duration && (
                            <div className="flex break-inside-avoid items-center gap-2 landscape:mb-2">
                                <div className="flex w-4 items-center justify-center">
                                    <i className="fa-solid fa-clock"></i>
                                </div>
                                <p className="font-notoSans">{durationText}</p>
                            </div>
                        )}
                        {director && (
                            <div className="flex break-inside-avoid items-center gap-2 landscape:mb-2">
                                <div className="flex w-4 items-center justify-center">
                                    <i className="fa-solid fa-clapperboard"></i>
                                </div>
                                <p className="font-notoSans">{director}</p>
                            </div>
                        )}
                        {actors.length > 0 && (
                            <div className="flex break-inside-avoid items-center gap-2 landscape:mb-2">
                                <div className="flex w-4 items-center justify-center">
                                    <i className="fa-solid fa-users"></i>
                                </div>
                                <p className="font-notoSans">
                                    {actors.slice(0, 5).join(", ")}
                                </p>
                            </div>
                        )}
                        {genre && (
                            <div className="flex break-inside-avoid items-center gap-2 landscape:mb-2">
                                <div className="flex w-4 items-center justify-center">
                                    <i className="fa-solid fa-masks-theater"></i>
                                </div>
                                <p className="font-notoSans">{genre}</p>
                            </div>
                        )}
                        {fsk && (
                            <div className="flex break-inside-avoid items-center gap-2 landscape:mb-2">
                                <div className="flex w-4 items-center justify-center">
                                    <i className="fa-solid fa-shield-halved"></i>
                                </div>
                                <p className="font-notoSans">FSK: {fsk}</p>
                            </div>
                        )}
                        {releaseDate && (
                            <div className="flex break-inside-avoid items-center gap-2 landscape:mb-2">
                                <div className="flex w-4 items-center justify-center">
                                    <i className="fa-solid fa-calendar-day"></i>
                                </div>
                                <p className="font-notoSans">
                                    Erschienen: {releaseDate}
                                </p>
                            </div>
                        )}
                        {originalTitle && (
                            <div className="flex break-inside-avoid items-center gap-2 landscape:mb-2">
                                <div className="flex w-4 items-center justify-center">
                                    <i className="fa-solid fa-book"></i>
                                </div>
                                <p className="font-notoSans">
                                    Original Titel: "{originalTitle}"
                                </p>
                            </div>
                        )}
                        {production && (
                            <div className="flex break-inside-avoid items-center gap-2 landscape:mb-2">
                                <div className="flex w-4 items-center justify-center">
                                    <i className="fa-solid fa-film"></i>
                                </div>
                                <p className="font-notoSans">
                                    Produktion: {production}
                                </p>
                            </div>
                        )}
                    </div>
                    {/* Button container for external links */}
                    <div className="flex h-fit w-full">
                        <div className="flex gap-2 overflow-y-scroll">
                            {/* IMDB button */}
                            {imdbUrl && (
                                <a
                                    href={imdbUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={classNameExternalButton}
                                    title="IMDb"
                                >
                                    <img
                                        src="/IMDB_Logo_2016.svg"
                                        alt="IMDb"
                                        className="w-5 lg:w-5 2xl:w-6"
                                    />
                                    <p className="pl-0">IMDb</p>
                                </a>
                            )}
                            {/* Letterboxd button */}
                            {letterboxdUrl && (
                                <a
                                    href={letterboxdUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={classNameExternalButton}
                                    title="Letterboxd"
                                >
                                    <img
                                        src="/letterboxd-decal-dots-pos-rgb copy.svg"
                                        alt="Letterboxd"
                                        className="w-5 lg:w-5 2xl:w-6"
                                    />
                                    <p className="pl-0">Letterboxd</p>
                                </a>
                            )}
                            {/* Trailer button */}
                            {trailerId && (
                                <button
                                    onClick={() => openYouTube(trailerId)}
                                    className={classNameExternalButton}
                                >
                                    <img
                                        src="/YouTube_Logo_2017.svg"
                                        alt="YouTube"
                                        className="w-4 lg:w-5 2xl:w-6"
                                    />
                                    <p className="pl-0">YouTube</p>
                                </button>
                            )}
                        </div>
                    </div>

                    {isCard && cinemaIcon && (
                        <div
                            className="flex w-fit break-inside-avoid items-center gap-2 rounded-full px-2 py-1"
                            style={{ backgroundColor: cinemaIcon.color }}
                        >
                            <div
                                className={
                                    "flex h-5 items-center justify-center " +
                                    cinemaIcon.extraStyles
                                }
                            >
                                <img
                                    src={cinemaIcon.path}
                                    alt={cinema}
                                    className={
                                        " " +
                                        (cinemaIcon.color === "#1611FF"
                                            ? " size-7"
                                            : " size-5")
                                    }
                                />
                            </div>
                            <p className="font-semibold">{cinema}</p>
                        </div>
                    )}

                    {/* tags: language, series, technique */}
                    {(languageVariants.length > 0 ||
                        otherAttribute ||
                        shownTechnique.length > 0) && (
                        <div className="flex flex-col gap-2">
                            {/* language tags */}
                            {languageVariants.map((variant) => (
                                <button
                                    key={variant.id}
                                    onClick={(e) => (
                                        e.preventDefault(),
                                        handleEventClick(getSlug(variant.label))
                                    )}
                                    className="flex w-fit items-center gap-1 rounded-full bg-rose-700 px-2 py-1 text-xs font-medium text-rose-200 hover:bg-rose-600 2xl:gap-2 2xl:px-3 2xl:text-base"
                                >
                                    <div className="flex w-4 items-center justify-center">
                                        <i className="fa-solid fa-language"></i>
                                    </div>
                                    <p>
                                        {variant.explain}
                                        <span className="text-xs text-rose-300 2xl:text-base">
                                            {" "}
                                            - {variant.label}
                                        </span>
                                    </p>
                                </button>
                            ))}
                            {/* series and technique tags share one wrapping row */}
                            {(otherAttribute || shownTechnique.length > 0) && (
                                <div className="flex flex-wrap gap-2">
                                    {/* other attribute */}
                                    {otherAttribute && (
                                        <button
                                            onClick={(e) => (
                                                e.preventDefault(),
                                                handleEventClick(
                                                    getSlug(otherAttribute),
                                                )
                                            )}
                                            className={
                                                "flex w-fit items-center gap-1 rounded-full px-2 py-1 text-xs font-medium transition-all duration-200 2xl:gap-2 2xl:px-3 2xl:text-base " +
                                                (otherAttribute === "Apéro Film"
                                                    ? " bg-[#fe5e08] text-[#fef2e6] hover:bg-[#e54f07]"
                                                    : " bg-pink-700 text-pink-200 hover:bg-pink-600")
                                            }
                                        >
                                            <div className="flex w-4 items-center justify-center">
                                                <i
                                                    className={
                                                        "fa-solid " +
                                                        (otherAttribute ===
                                                        "Apéro Film"
                                                            ? " fa-wine-glass"
                                                            : otherAttribute
                                                                    .toLowerCase()
                                                                    .includes(
                                                                        "film",
                                                                    )
                                                              ? "fa-film"
                                                              : otherAttribute
                                                                      .toLowerCase()
                                                                      .includes(
                                                                          "sneak",
                                                                      )
                                                                ? "fa-film"
                                                                : otherAttribute
                                                                        .toLowerCase()
                                                                        .includes(
                                                                            "3d",
                                                                        )
                                                                  ? "fa-eye"
                                                                  : "fa-tag")
                                                    }
                                                ></i>
                                            </div>
                                            <p className="truncate">
                                                {otherAttribute}
                                            </p>
                                        </button>
                                    )}
                                    {/* technique tags */}
                                    {shownTechnique.map((name) => (
                                        <button
                                            key={name}
                                            onClick={(e) => (
                                                e.preventDefault(),
                                                handleEventClick(getSlug(name))
                                            )}
                                            className="flex w-fit items-center gap-1 rounded-full bg-neutral-700 px-2 py-1 text-xs font-medium text-neutral-200 transition-all duration-200 hover:bg-neutral-600 2xl:gap-2 2xl:px-3 2xl:text-base"
                                        >
                                            <div className="flex w-4 items-center justify-center">
                                                <i
                                                    className={
                                                        "fa-solid " +
                                                        (name === "3D"
                                                            ? "fa-eye"
                                                            : "fa-tag")
                                                    }
                                                ></i>
                                            </div>
                                            <p className="truncate">{name}</p>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* description */}
                    {description && (
                        <p className="text-left font-notoSans text-sm lg:text-base 2xl:text-base">
                            {description.split("\n").map((line, index) => (
                                <React.Fragment key={index}>
                                    {line}
                                    <br />
                                </React.Fragment>
                            ))}
                        </p>
                    )}
                </div>
            </div>
        </>
    );
};

export default MovieAttributes;
