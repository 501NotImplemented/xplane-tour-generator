# World VFR tours

At least one VFR tour for every country (Russia and Belarus excepted),
shipped with the app and added to the library on first start
(`packages/api/src/built-in-world-tours.ts`). The format follows a typical
IVAO division VFR tour — about 10–16 legs of 30–130 NM between small
airfields, a briefing for every leg — but every route and text is our own:
no IVAO routes, texts or branding.

One file per tour, `<id>.json`, id `world-vfr-<iso code in lower case>` or,
for a tour of several small countries, `world-vfr-<region-name>`. Themed
tours of a route or a subject (Route 66, the castles of the Loire, the
Aéropostale line) are `world-vfr-<cc>-<theme>` or `world-vfr-<theme>`, and
may be as long as the route needs.

`previous/` keeps the titles and summaries of earlier versions, so the app
can tell a tour the pilot has not edited and give it the new texts.

## Format

```jsonc
{
  "id": "world-vfr-ua",
  "countries": ["UA"], // every country the tour stops in (ISO 3166-1 alpha-2)
  "coversWithoutStop": [], // countries only overflown/visited by a sight (no airport there)
  "aircraftClass": "light-piston", // or "stol", "helicopter", "turboprop" (see Legs below)
  "oceanic": false, // island hops with legs over open sea longer than 130 NM
  "title": { "en": "…", "uk": "…" }, // at most 100 characters
  "summary": { "en": "…", "uk": "…" }, // 1–2 sentences: legs, from where to where, main sights
  "story": { "en": "…", "uk": "…" }, // Markdown, 220–350 words: the route, its sights, real aviation history
  "legs": [
    {
      "from": "UKKJ",
      "to": "UKKV", // idents exactly as X-Plane 12's apt.dat has them
      "via": [
        // at least one point on the way, in the order flown: as many sights as the leg passes (the app allows up to 60)
        {
          "name": { "en": "Kyiv Pechersk Lavra", "uk": "Києво-Печерська лавра" },
          "lat": 50.4344,
          "lon": 30.5572,
          "q": "Q188870",
        }, // q: Wikidata id when it is a shipped sight
        { "airport": "UKKT", "action": "low-pass", "lat": 50.3539, "lon": 30.4628 },
      ],
      "briefing": { "en": "…", "uk": "…" }, // Markdown: "**Leg N — places.**" text, then "*Navigation:*"
    },
  ],
  "sources": ["https://…"], // where historical facts were checked (optional)
}
```

## Rules

- Airports: open, on land, longest runway at least 500 m, present in X-Plane
  12's global `apt.dat`. A STOL tour may use strips from 150 m. No
  heliports, except in a helicopter tour, which may use pads and fields of
  any runway length; a seaplane base only where nothing else works. Legs
  join up: each starts where the one before ended.
- Legs: 5–60 (aim for 10–16; a themed route as many as it needs), measured
  along the points on the way; the detour through them at most 1.4 × the
  direct line. The length suits the aircraft class:

  | `aircraftClass` | Legs, NM | Use it for                                         |
  | --------------- | -------- | -------------------------------------------------- |
  | `helicopter`    | 5–80     | short hops between pads, a city, a coast, a valley |
  | `stol`          | 15–130   | bush strips, short and unpaved fields (from 150 m) |
  | `light-piston`  | 30–130   | the usual tour (aim for most tours)                |
  | `turboprop`     | 30–200   | long distances, sparse fields, high terrain        |

  `validate.mjs` warns outside these and fails a leg far outside them.
  `"oceanic": true` allows sea legs up to 250 NM for island countries.

- Stay in the country; use neighbours only where the country has too few
  airports. A tour of micro-states lists every country it stops in.
- Points on the way: real sights and landmarks seen from the air, with
  correct coordinates (prefer the shipped Wikidata sights and their Q-id).
  Put every sight the leg passes and the briefing names into `via`, in the
  order flown, however many there are; leave a sight to the text only when
  it lies off the line (the detour rule still holds).
  Mountains and volcanoes are passed beside, not over.
- Texts in English and Ukrainian, factual, as a tour briefing: no invented
  pilot, crew, plot, letters or quotes (the pilot found such stories
  unrealistic). The story describes the route seen from the air, its sights
  and the real aviation history of the places on or near it; facts only
  where they are certain — leave out anything uncertain, soften disputed
  superlatives. No living private people, no politics.
- Each leg briefing: "**Leg N — places.**" (uk "**Етап N — …**") and what
  is below — the points on the way and the land between — then a short
  _Navigation_ part — what to follow (coast, river, valley, road), the points on the way,
  a suggested altitude (at least 1500 ft AGL over towns), and what to watch
  for at the destination (terrain, short or unpaved runway, high elevation).

## Checking

```
node scripts/world-tours/build-index.mjs "<X-Plane 12>/Global Scenery/Global Airports/Earth nav data/apt.dat" <work>
node scripts/world-tours/candidates.mjs <work> UA            # airports and sights to build from
node scripts/world-tours/validate.mjs <work> data/world-tours/world-vfr-ua.json
```

`plan.json` beside the scripts lists every tour and the countries it covers;
`coverage.mjs` reports the countries no tour covers yet.
