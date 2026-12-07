export const PLACEHOLDER_POSTER = "/placeholder-poster.png";

// Widths (in pixels) to request per use. Roughly 2x the displayed size, for sharp images on retina screens.
export const POSTER_WIDTH = { thumb: 120, block: 200, card: 900 };

/**
 * Kinoheld's image server resizes on request ("<url>?w=200&fm=webp&q=85").
 * The originals are large (about 540 KB on average, up to 5 MB), small posters need a few KB.
 * Returns null for a missing url, so callers can write `sizedPoster(url, width) || PLACEHOLDER_POSTER`.
 */
export const sizedPoster = (url, width) => {
    if (!url) return null;
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}w=${width}&fm=webp&q=85`;
};

/**
 * onError for a poster <img>: sized link failed -> original link -> placeholder.
 * It compares with the src attribute (the exact string we set) and stops at the placeholder.
 */
export const posterOnError = (originalUrl) => (event) => {
    const img = event.currentTarget;
    const current = img.getAttribute("src");
    if (current === PLACEHOLDER_POSTER) return;
    if (originalUrl && current !== originalUrl) {
        img.src = originalUrl;
        return;
    }
    img.src = PLACEHOLDER_POSTER;
};
