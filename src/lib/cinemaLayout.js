export const CINEMA_LAYOUT = {
    "Kino Blaue Brücke": {
        name: "Kino Blaue Brücke",
        slug: "kino-blaue-bruecke-tuebingen",
        cinemaId: "3623",
        rooms: ["Saal Tarantino", "Saal Spielberg", "Saal Kubrick"],
    },
    "Kino Museum": {
        name: "Kino Museum",
        slug: "kino-museum-tuebingen",
        cinemaId: "3625",
        rooms: ["Saal Almodóvar", "Saal Coppola", "Saal Arsenal"],
    },
    "Kino Atelier": {
        name: "Kino Atelier",
        slug: "kino-atelier-tuebingen",
        cinemaId: "3627",
        rooms: ["Atelier"],
    },
};

// Kinoheld's auditorium id -> room name used in the app.
// Keep in sync with `rooms` above.
export const ROOM_BY_AUDITORIUM_ID = {
    11115: "Saal Tarantino",
    11117: "Saal Spielberg",
    11119: "Saal Kubrick",
    11121: "Saal Almodóvar",
    11123: "Saal Coppola",
    11125: "Saal Arsenal",
    11127: "Atelier",
};

export const CINEMA_IDS = Object.values(CINEMA_LAYOUT).map((c) => c.cinemaId);

export const CINEMA_BY_ID = Object.fromEntries(
    Object.values(CINEMA_LAYOUT).map((c) => [c.cinemaId, c]),
);
