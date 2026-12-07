import { CINEMA_IDS } from "./cinemaLayout.js";

const API_URL = "https://next-live.kinoheld.de/graphql";
const PAGE_SIZE = 100;
const MAX_PAGES = 20; // safety net against a server that never says "no more pages"

// Only the fields we use. $names are variables, sent separately below.
const QUERY = `
query Program($cinemaIds: [ID!], $first: Int, $page: Int) {
  programByMovie(cinemaIds: $cinemaIds, first: $first, page: $page) {
    data {
      urlSlug
      movie {
        id
        title
        titleOriginal
        duration
        released
        distributor
        description
        productionCountries { name }
        genres { name }
        contentRating { name }
        actors { name }
        directors { name }
        thumbnailImage { url }
        trailers { remoteVideoId format }
      }
      showGroups {
        shows {
          data {
            urlSlug
            beginning
            deeplink
            flags { code name }
            auditorium { id }
            cinema { id }
          }
        }
      }
    }
    paginatorInfo { hasMorePages }
  }
}`;

async function fetchPage(cinemaIds, page, signal) {
    const response = await fetch(API_URL, {
        signal,
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Accept-Language": "de", // otherwise country names come back in English
        },
        body: JSON.stringify({
            query: QUERY,
            variables: { cinemaIds, first: PAGE_SIZE, page },
            operationName: "Program",
        }),
    });
    if (!response.ok) {
        throw new Error(`Kinoheld API answered HTTP ${response.status}`);
    }
    const body = await response.json();
    // GraphQL reports errors inside the body, often with HTTP 200
    if (body.errors) {
        throw new Error(`Kinoheld API error: ${JSON.stringify(body.errors)}`);
    }
    return body.data.programByMovie;
}

/** Returns the raw movie groups of all pages. */
export async function fetchProgram(cinemaIds = CINEMA_IDS, signal) {
    const groups = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
        const result = await fetchPage(cinemaIds, page, signal);
        groups.push(...result.data);
        if (!result.paginatorInfo.hasMorePages) return groups;
    }
    throw new Error(`More than ${MAX_PAGES} pages from the API, giving up`);
}
