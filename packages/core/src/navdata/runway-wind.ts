/**
 * Runways by the wind of a METAR (plan, section 22, "runways picked by the
 * wind of the METAR when there is one"): the wind group of the report
 * ("29008KT", "VRB03KT", "27015G25KT", "09005MPS"), and the runways it
 * blows down, the strongest headwind first. A calm or variable wind
 * prefers nothing: any runway will do.
 */
import { initialCourseTrue } from '../geo/great-circle';
import type { ProcedureRunway } from './navdata-types';

export interface MetarWind {
  /** True direction the wind blows from, degrees; null: variable. */
  readonly fromDegrees: number | null;
  readonly speedKts: number;
  readonly gustKts: number | null;
  /** The group as written: "29008KT". */
  readonly text: string;
}

const KnotsPer = { KT: 1, MPS: 1.943_844, KMH: 0.539_957 } as const;
const WindGroup = /\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KMH)\b/;
/** Below this the wind picks no runway. */
const CalmKts = 3;
const FullCircle = 360;
const HalfCircle = 180;
const QuarterCircle = 90;
/** A runway's number is its heading in tens of degrees. */
const DegreesPerNumber = 10;
const RunwayNumber = /^RW(\d{2})([LRC]?)$/;
const ReciprocalNumbers = 18;
const RunwayNumbers = 36;
const NumberDigits = 2;
const DegreesToRadians = Math.PI / HalfCircle;
/** Runways with at least this share of the best headwind count as into the wind (parallels, near headings). */
const StrongestShare = 0.85;

/** The wind of a METAR; undefined when it has no wind group. */
export function metarWind(raw: string): MetarWind | undefined {
  const match = WindGroup.exec(raw);
  if (match === null) return undefined;
  const [text, direction, speed, gust, unit] = match;
  const knots = KnotsPer[unit as keyof typeof KnotsPer];
  return {
    fromDegrees: direction === 'VRB' ? null : Number(direction) % FullCircle,
    speedKts: Math.round(Number(speed) * knots),
    gustKts: gust === undefined ? null : Math.round(Number(gust) * knots),
    text: text ?? '',
  };
}

/** The true heading of a runway: towards its other end when CIFP has it, else by its number. */
export function runwayHeading(
  runway: ProcedureRunway,
  runways: readonly ProcedureRunway[],
): number | undefined {
  const match = RunwayNumber.exec(runway.id);
  if (match === null) return undefined;
  const number = Number(match[1]);
  const side = match[2] ?? '';
  const opposite = ((number + ReciprocalNumbers - 1) % RunwayNumbers) + 1;
  const otherSide = side === 'L' ? 'R' : side === 'R' ? 'L' : side;
  const other = runways.find(
    (entry) => entry.id === `RW${String(opposite).padStart(NumberDigits, '0')}${otherSide}`,
  );
  return other === undefined ? number * DegreesPerNumber : initialCourseTrue(runway, other);
}

/** The headwind on a runway, knots; negative: a tailwind. */
export function headwindKts(headingDegrees: number, wind: MetarWind): number {
  if (wind.fromDegrees === null) return 0;
  return wind.speedKts * Math.cos((wind.fromDegrees - headingDegrees) * DegreesToRadians);
}

/**
 * The runways the wind blows down most nearly (a parallel or a near
 * heading too), the strongest headwind first; none for a calm or variable
 * wind.
 */
export function runwaysIntoWind(runways: readonly ProcedureRunway[], wind: MetarWind): string[] {
  if (wind.fromDegrees === null || wind.speedKts < CalmKts) return [];
  return runways
    .flatMap((runway) => {
      const heading = runwayHeading(runway, runways);
      if (heading === undefined) return [];
      const off = Math.abs(
        (((wind.fromDegrees as number) - heading + FullCircle + HalfCircle) % FullCircle) -
          HalfCircle,
      );
      return off < QuarterCircle ? [{ id: runway.id, headwind: headwindKts(heading, wind) }] : [];
    })
    .sort((a, b) => b.headwind - a.headwind)
    .filter((entry, _index, all) => entry.headwind >= (all[0]?.headwind ?? 0) * StrongestShare)
    .map((entry) => entry.id);
}
