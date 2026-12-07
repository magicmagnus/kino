import { promises as fs } from "fs";
import path from "path";
import { buildViews } from "../src/lib/buildViews.js";
import { todayLocal } from "../src/utils/utils.js";

const baseUrl = "https://kinoschurke.de"; // Replace with your actual website URL
const snapshotPath = path.join("src", "data", "snapshot.json");

async function generateSitemap() {
    const snapshot = JSON.parse(await fs.readFile(snapshotPath, "utf8"));
    const { dateView, roomView, eventView } = buildViews(
        snapshot,
        todayLocal(),
    );

    const moviePages = snapshot.movies.map((movie) => `/movies/${movie.slug}`);
    const eventPages = eventView
        .filter((event) => event.listed)
        .map((event) => `/events/${event.slug}`);
    const roomPages = roomView
        .flatMap((cinema) => cinema.rooms)
        .map((room) => `/rooms/${room.slug}`);
    const datePages = dateView.map((day) => `/dates/${day.date}`);

    const staticPages = ["/", "/dates", "/rooms", "/movies", "/events"];

    const dynamicPages = [
        ...moviePages,
        ...eventPages,
        ...roomPages,
        ...datePages,
    ];

    const staticUrls = staticPages
        .map(
            (page) => `
    <url>
        <loc>${baseUrl}${page}</loc>
        <changefreq>monthly</changefreq>
        <priority>1.0</priority>
    </url>`,
        )
        .join("");

    const dynamicUrls = dynamicPages
        .map(
            (page) => `
    <url>
      <loc>${baseUrl}${page}</loc>
      <changefreq>weekly</changefreq>
      <priority>0.8</priority>
    </url>
  `,
        )
        .join("");

    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
  <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    ${staticUrls}
    ${dynamicUrls}
  </urlset>`;

    const sitemapPath = path.join("public", "sitemap.xml");
    await fs.writeFile(sitemapPath, sitemap, "utf8");
    console.log(`Sitemap generated at ${sitemapPath}`);
}

generateSitemap().catch(console.error);
