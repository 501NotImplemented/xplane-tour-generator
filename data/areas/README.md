# Area outlines: Natural Earth

Outlines of countries and regions the map draws for an area limit (the
generator's countries, a grand tour's country or region). The server sends
one outline at a time (`GET /api/areas/:code`).

| File                | Source (public domain)                          | Areas |
| ------------------- | ----------------------------------------------- | ----- |
| `countries.json.gz` | `ne_50m_admin_0_countries`, by `ISO_A2_EH`      | 236   |
| `regions.json.gz`   | `ne_10m_admin_1_states_provinces`, `iso_3166_2` | 4408  |

Each file maps an ISO code (`FR`, `UA-46`) to `{ name, polygons }`, the
coordinates of a GeoJSON MultiPolygon, simplified to about 1 km and rounded
to 0.01°.

OurAirports gives some airports a larger region than Natural Earth's admin-1
level. Those regions are made from their provinces as well: France's, Italy's,
Spain's and the Philippines' regions (`region_cod`), and England, Scotland,
Wales and Northern Ireland. About 5 % of OurAirports' airports are in a
region with no outline, mostly unassigned codes (`NL-XX`, `PR-U-A`) and
China's numbered regions.

## Updating

1. Download both files from
   <https://github.com/nvkelso/natural-earth-vector/tree/master/geojson>.
2. Run `node scripts/build-areas.mjs <admin_0_countries.geojson> <admin_1_states_provinces.geojson>`.

Downloaded on 2026-12-06. Made with Natural Earth.
