# World VFR tours

At least one VFR tour for every country (Russia and Belarus excepted),
shipped with the app and added to the library on first start
(`packages/api/src/built-in-world-tours.ts`). The format follows a typical
IVAO division VFR tour — about 10–16 legs of 30–130 NM between small
airfields, a briefing for every leg — but every route and text is our own:
no IVAO routes, texts or branding.

One file per tour, `<id>.json`, id `world-vfr-<iso code in lower case>` or,
for a tour of several small countries, `world-vfr-<region-name>`.

## Format

```jsonc
{
  "id": "world-vfr-ua",
  "countries": ["UA"], // every country the tour stops in (ISO 3166-1 alpha-2)
  "coversWithoutStop": [], // countries only overflown/visited by a sight (no airport there)
  "aircraftClass": "light-piston", // or "stol"; "turboprop" only with "oceanic": true
  "oceanic": false, // island hops with legs over open sea longer than 130 NM
  "title": { "en": "…", "uk": "…" }, // at most 100 characters
  "summary": { "en": "…", "uk": "…" }, // 2–4 sentences: the hook of the story
  "story": { "en": "…", "uk": "…" }, // Markdown, 200–350 words: the whole tour's story
  "legs": [
    {
      "from": "UKKJ",
      "to": "UKKV", // idents exactly as X-Plane 12's apt.dat has them
      "via": [
        // 1–3 points on the way, in the order flown
        {
          "name": { "en": "Kyiv Pechersk Lavra", "uk": "Києво-Печерська лавра" },
          "lat": 50.4344,
          "lon": 30.5572,
          "q": "Q188870",
        }, // q: Wikidata id when it is a shipped sight
        { "airport": "UKKT", "action": "low-pass", "lat": 50.3539, "lon": 30.4628 },
      ],
      "briefing": { "en": "…", "uk": "…" }, // Markdown, 100–200 words
    },
  ],
  "sources": ["https://…"], // where historical facts were checked (optional)
}
```

## Rules

- Airports: open, on land, longest runway at least 500 m, present in X-Plane
  12's global `apt.dat`. No heliports; a seaplane base only where nothing
  else works. Legs join up: each starts where the one before ended.
- Legs: 5–20 (aim for 10–16); 30–130 NM each, measured along the points on
  the way; the detour through them at most 1.4 × the direct line.
  `"oceanic": true` allows longer sea legs for island countries.
- Stay in the country; use neighbours only where the country has too few
  airports. A tour of micro-states lists every country it stops in.
- Points on the way: real sights and landmarks seen from the air, with
  correct coordinates (prefer the shipped Wikidata sights and their Q-id).
  Mountains and volcanoes are passed beside, not over.
- Texts in English and Ukrainian. One story runs through the tour, each leg
  a chapter of it, with a fictional pilot or crew; real historical events,
  flights and people of the past are welcome when the facts are right —
  leave out anything uncertain. No living private people, no politics.
- Each leg briefing: the chapter of the story, then a short _Navigation_
  part — what to follow (coast, river, valley, road), the points on the way,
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
