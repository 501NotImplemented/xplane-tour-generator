# OurAirports snapshot

The application ships a copy of [OurAirports](https://ourairports.com/data/) data
(public domain) as the secondary airport source (plan, section 5). X-Plane's
`apt.dat` stays primary; OurAirports adds what it lacks:

- the airport type (large, medium, small, heliport, seaplane base, closed) and
  whether it has scheduled service;
- alternative names and keywords, e.g. «Київ» for UKKK, so search finds them;
- the country of the many `apt.dat` airports that have none;
- the names of regions (ISO 3166-2, e.g. UA-46 «Lviv Oblast») a grand tour
  is split by.

| File               | What                                                  |
| ------------------ | ----------------------------------------------------- |
| `airports.csv.gz`  | `airports.csv`, gzip-compressed                       |
| `countries.csv.gz` | `countries.csv`, gzip-compressed                      |
| `regions.csv.gz`   | `regions.csv`, gzip-compressed (added 2026-12-07)     |
| `snapshot.json`    | the download date; a new date makes the app re-import |

## Updating

1. Download `airports.csv`, `countries.csv` and `regions.csv` from
   <https://davidmegginson.github.io/ourairports-data/>.
2. Compress each with gzip (`-9`) into this folder.
3. Set `date` in `snapshot.json` to the download date.

The next start of the application imports the new snapshot.
