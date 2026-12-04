// Runs the route generator against the application's real airport database,
// for checking candidates by eye during development:
//
//   npx tsx scripts/try-generator.ts <database file> [<preset>]
//
// The presets are the plan's test tours (section 4, TestPresets) and a
// ferry flight. Nothing is written.
import {
  AircraftClassId,
  RouteTopology,
  TestPresets,
  generateRoutes,
  seedFromText,
  type GeneratorRequest,
  type GeneratorRequestInput,
} from '@xtour/core';
import { AirportDatabase } from '@xtour/data';

const Inputs: Record<string, GeneratorRequestInput> = {
  ...Object.fromEntries(TestPresets.map((preset) => [preset.id, preset.request])),
  ferry: {
    topology: RouteTopology.pointToPoint,
    departure: 'UKLL',
    destination: 'EDFE',
    stops: 4,
    aircraftClass: AircraftClassId.turboprop,
    seed: 'ferry',
    plannedAt: '2027-06-15T05:00:00.000Z',
  },
};

const asRequest = ({ seed, plannedAt, ...rest }: GeneratorRequestInput): GeneratorRequest => ({
  ...rest,
  seed: typeof seed === 'number' ? seed : seedFromText(seed ?? 'try'),
  plannedAt: plannedAt ?? new Date().toISOString(),
});

/** node and the script come before the arguments. */
const FirstArgument = 2;
/** "2027-01-15T18:30" */
const MinutePrecision = 16;

const [file, only] = process.argv.slice(FirstArgument);
if (file === undefined) throw new Error('usage: try-generator.ts <database file> [preset]');
const database = AirportDatabase.open(file);
let started = performance.now();
const pool = database.generatorPool();
console.log(
  `pool: ${pool.length} land airports (${pool.filter((a) => a.military).length} military)` +
    ` in ${Math.round(performance.now() - started)} ms`,
);
for (const [name, input] of Object.entries(Inputs)) {
  if (only !== undefined && only !== name) continue;
  started = performance.now();
  const result = generateRoutes(asRequest(input), pool);
  console.log(`\n${name}: ${Math.round(performance.now() - started)} ms`, result.problem ?? '');
  for (const candidate of result.candidates) {
    console.log(
      `  ${candidate.score.total.toFixed(1)}  ${candidate.airports.map((a) => a.ident).join(' → ')}` +
        `  ${Math.round(candidate.totalNm)} NM, ${candidate.flightMinutes} min, ${candidate.days} day(s),` +
        ` daylight ${candidate.score.daylight}`,
    );
    for (const leg of candidate.legs) {
      console.log(
        `        ${leg.departAt.slice(0, MinutePrecision)} ${leg.from}→${leg.to}` +
          ` ${Math.round(leg.distanceNm)} NM ${Math.round(leg.courseMagnetic)}°M` +
          ` (var ${leg.variation.toFixed(1)}) ${leg.minutes} min;` +
          ` alt ${leg.alternates.map((a) => a.ident).join(',') || '—'}`,
      );
    }
    const warnings = candidate.warnings.map(
      (w) =>
        `${w.code}${w.ident ? ` ${w.ident}` : ''}${w.leg === undefined ? '' : ` leg ${w.leg + 1}`}`,
    );
    if (warnings.length > 0) console.log(`        warnings: ${warnings.join('; ')}`);
  }
}
database.close();
