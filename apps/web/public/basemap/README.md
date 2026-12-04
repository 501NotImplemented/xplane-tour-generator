# Base map: Natural Earth

Offline base layers for the map (plan, section 2): no tile server is used.

| File              | Source (1:50m, public domain)                  |
| ----------------- | ---------------------------------------------- |
| `land.geojson`    | `ne_50m_land`                                  |
| `lakes.geojson`   | `ne_50m_lakes`                                 |
| `borders.geojson` | `ne_50m_admin_0_boundary_lines_land`           |

Downloaded on 2026-12-04 from
<https://github.com/nvkelso/natural-earth-vector/tree/master/geojson>.
Attributes were removed and coordinates rounded to 0.001° (about 100 m),
which keeps the three files under 2 MB. Made with Natural Earth.
