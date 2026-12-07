// The one place that knows what the language, technique and series groups are.
// Everything else reads from here.

// Language = audio + subtitles. No variant (null) means: German audio, no tag.
// codes: stable API flag codes. names: lowercase display names, a fallback for
// flags that arrive with a code we don't know yet.
export const LANGUAGE_VARIANTS = [
    {
        id: "omdu",
        audio: "original",
        subtitles: "de",
        label: "OmdU",
        codes: ["omdu"],
        names: ["omdu"],
        explain: "Original mit deutschen Untertiteln",
        filterHint: "deutschen Untertiteln",
    },
    {
        id: "omeu",
        audio: "original",
        subtitles: "en",
        label: "OmeU",
        codes: [],
        names: ["omeu"],
        explain: "Original mit englischen Untertiteln",
        filterHint: "englischen Untertiteln",
    },
    {
        id: "omu",
        audio: "original",
        subtitles: "unspecified", // decide after checking the two OmU shows
        label: "OmU",
        codes: ["subtitled"],
        names: ["omu"],
        explain: "Original mit Untertiteln",
        filterHint: "Untertiteln",
    },
    {
        id: "ov",
        audio: "original",
        subtitles: null,
        label: "OV",
        codes: ["original"],
        names: ["ov"],
        explain: "Originalversion ohne Untertitel",
        filterHint: "keinen Untertiteln",
    },
];

export const TECHNIQUES = [
    "2D",
    "3D",
    "4K",
    "Dolby Atmos",
    "IMAX",
    "Infinity Vision",
];

// Lookups built once from the tables above.
const VARIANT_BY_ID = new Map(LANGUAGE_VARIANTS.map((v) => [v.id, v]));
const VARIANT_BY_CODE = new Map(
    LANGUAGE_VARIANTS.flatMap((v) => v.codes.map((code) => [code, v])),
);
const VARIANT_BY_NAME = new Map(
    LANGUAGE_VARIANTS.flatMap((v) => v.names.map((name) => [name, v])),
);
const TECHNIQUE_BY_NAME = new Map(TECHNIQUES.map((t) => [t.toLowerCase(), t]));

export const getLanguageVariant = (id) => VARIANT_BY_ID.get(id) ?? null;

/**
 * Decides which group an API flag belongs to.
 * Returns { kind: "language", id } | { kind: "technique", name } | { kind: "series", name },
 * or null for an empty flag.
 */
export function classifyFlag({ code, name }) {
    const label = name.trim();
    if (label === "") return null;
    const lower = label.toLowerCase();

    const variant = VARIANT_BY_CODE.get(code) ?? VARIANT_BY_NAME.get(lower);
    if (variant) return { kind: "language", id: variant.id };

    const technique = TECHNIQUE_BY_NAME.get(lower);
    if (technique) return { kind: "technique", name: technique };

    return { kind: "series", name: label }; // anything unknown is an event series
}
