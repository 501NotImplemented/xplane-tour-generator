# Area outlines: Natural Earth

Outlines of countries and regions the map draws for an area limit (the
generator's countries, a grand tour's country or region). The server sends
one outline at a time (`GET /api/areas/:code`).

| File                | Source (public domain)                          | Areas |
| ------------------- | ----------------------------------------------- | ----- |
| `countries.json.gz` | `ne_50m_admin_0_countries`, by `ISO_A2_EH`      | 236   |
| `regions.json.gz`   | `ne_10m_admin_1_states_provinces`, `iso_3166_2` | 4408  |
| `islands.json.gz`   | `ne_10m_land`, `ne_10m_minor_islands`           | 1202  |

Each file maps an ISO code (`FR`, `UA-46`) to `{ name, polygons }`, the
coordinates of a GeoJSON MultiPolygon, simplified to about 1 km and rounded
to 0.01°.

OurAirports gives some airports a larger region than Natural Earth's admin-1
level. Those regions are made from their provinces as well: France's, Italy's,
Spain's and the Philippines' regions (`region_cod`), and England, Scotland,
Wales and Northern Ireland. About 5 % of OurAirports' airports are in a
region with no outline, mostly unassigned codes (`NL-XX`, `PR-U-A`) and
China's numbered regions.

`islands.json.gz` is for the badges: every land polygon smaller than
25,000 km² with at least one OurAirports airport on it, as `{ areaKm2, bbox,
ring }` (the outer ring, simplified to about 100 m, rounded to 0.001°). An
airport within 1.5 km of an island's coast counts as on it (runways built out
into the sea, like Madeira's).

`sights.json.gz` is for the generator's "Past well-known sights": every
Wikidata item (CC0) of the classes in `SightClasses` with coordinates and
at least 10 Wikipedia articles, as `{ builtOn, minSitelinks, classes,
sights: [[id, longitude, latitude, sitelinks, class]] }`. Made by
`node scripts/build-sights.mjs`, which asks the Wikidata Query Service one
class at a time (about two minutes); built on 2026-12-11: 15,939 sights,
194 KB.

## Updating

1. Download both files from
   <https://github.com/nvkelso/natural-earth-vector/tree/master/geojson>.
2. Run `node scripts/build-areas.mjs <admin_0_countries.geojson> <admin_1_states_provinces.geojson>`.
3. For the islands, download `ne_10m_land` and `ne_10m_minor_islands` too and
   run `node scripts/build-islands.mjs <ne_10m_land.geojson> <ne_10m_minor_islands.geojson>`
   (downloaded on 2026-12-11).

Downloaded on 2026-12-06. Made with Natural Earth.
