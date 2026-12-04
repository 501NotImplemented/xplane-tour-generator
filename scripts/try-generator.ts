// Runs the route generator against the application's real airport database,
// for checking candidates by eye during development:
//
//   npx tsx scripts/try-generator.ts <database file> [<preset>]
//
// Presets mirror the plan's test tours (section 4). Nothing is written.
import {
  AircraftClassId,
  RouteTopology,
  generateRoutes,
  seedFromText,
  type GeneratorRequest,
} from '@xtour/core';
import { AirportDatabase } from '@xtour/data';

const Presets: Record<string, GeneratorRequest> = {
  germany: {
    topology: RouteTopology.radialLoop,
    departure: 'EDFE',
    stops: 4,
    aircraftClass: AircraftClassId.lightPiston,
    seed: seedFromText('germany'),
  },
  ukraine: {
    topology: RouteTopology.radialLoop,
    departure: 'UKKK',
    stops: 5,
    aircraftClass: AircraftClassId.stol,
    countries: ['UA'],
    allowClosed: true,
    seed: seedFromText('ukraine'),
  },
  alaska: {
    topology: RouteTopology.radialLoop,
    departure: 'PAMR',
    stops: 5,
    aircraftClass: AircraftClassId.lightPiston,
    countries: ['US'],
    seed: seedFromText('alaska'),
  },
  ferry: {
    topology: RouteTopology.pointToPoint,
    departure: 'UKLL',
    destination: 'EDFE',
    stops: 4,
    aircraftClass: AircraftClassId.turboprop,
    seed: seedFromText('ferry'),
  },
};

/** node and the script come before the arguments. */
const FirstArgument = 2;

const [file, only] = process.argv.slice(FirstArgument);
if (file === undefined) throw new Error('usage: try-generator.ts <database file> [preset]');
const database = AirportDatabase.open(file);
let started = performance.now();
const pool = database.generatorPool();
console.log(`pool: ${pool.length} land airports in ${Math.round(performance.now() - started)} ms`);
for (const [name, request] of Object.entries(Presets)) {
  if (only !== undefined && only !== name) continue;
  started = performance.now();
  const result = generateRoutes(request, pool);
  console.log(`\n${name}: ${Math.round(performance.now() - started)} ms`, result.problem ?? '');
  for (const candidate of result.candidates) {
    console.log(
      `  ${candidate.score.total.toFixed(1)}  ${candidate.airports.map((a) => a.ident).join(' → ')}` +
        `  ${Math.round(candidate.totalNm)} NM`,
    );
    console.log(
      `        legs ${candidate.legs.map((leg) => Math.round(leg.distanceNm)).join('/')} NM;` +
        ` alt ${candidate.legs.map((leg) => leg.alternates.map((a) => a.ident).join(',') || '—').join(' | ')}`,
    );
    const warnings = candidate.warnings.map((w) => `${w.code}${w.ident ? ` ${w.ident}` : ''}`);
    if (warnings.length > 0) console.log(`        warnings: ${warnings.join('; ')}`);
  }
}
database.close();
