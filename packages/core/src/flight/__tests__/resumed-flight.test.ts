import { describe, expect, it } from 'vitest';
import type { XPlaneAircraft } from '../../api.constants';
import { FlightEndReason, FlightEventKind } from '../flight.constants';
import { FlightRecorder } from '../flight-recorder';
import type { FlightRecord } from '../flight-types';
import { joinResumedFlight } from '../resumed-flight';
import { fly, parked, stream, taxi, type Phase, type TimedSample } from './flight-stream';

const Cessna: XPlaneAircraft = {
  icao: 'C172',
  tailNumber: 'D-EABC',
  relativePath: 'Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf',
  maxWeightKg: 1157,
};
const DayMs = 86_400_000;

function record(samples: readonly TimedSample[], aircraft: XPlaneAircraft | null = Cessna) {
  const recorder = new FlightRecorder({ newId: () => 'id', application: 'test' });
  recorder.setAircraft(aircraft);
  let finished: FlightRecord | undefined;
  for (const { sample, atMs } of samples) finished ??= recorder.feed(sample, atMs);
  const last = samples.at(-1)?.atMs ?? 0;
  return (finished ?? recorder.end(FlightEndReason.disconnected, last)) as FlightRecord;
}

const takeOff: Phase[] = [parked(5), taxi(60), taxi(20, 60)];
const land: Phase[] = [taxi(20, 40), parked(10)];
const first = stream([...takeOff, fly(300)]);
const earlier = record(first.samples);
/** The situation as it was `seconds` into the flight, loaded a day later. */
const resume = (seconds: number, phases: Phase[] = [fly(200), ...land]) => {
  const saved = stream([...takeOff, fly(seconds)]);
  return stream(phases, saved.end, first.endMs + DayMs).samples;
};

describe('a flight continued from a saved situation', () => {
  it('joins the interrupted flight and the rest of it into one', () => {
    const joined = joinResumedFlight(earlier, record(resume(300)));
    expect(joined).toMatchObject({
      id: earlier.id,
      startedAt: earlier.startedAt,
      startedAirborne: false,
      departure: earlier.departure,
      endReason: FlightEndReason.fullStop,
      takeoffs: 1,
      touchdowns: 1,
    });
    expect(joined?.arrival).not.toBeNull();
    expect(joined?.airborneSeconds).toBeGreaterThan(490);
    expect(joined?.airborneSeconds).toBeLessThan(510);
    const seconds = joined?.track.map((point) => point[0]) ?? [];
    expect(seconds).toEqual([...seconds].sort((a, b) => a - b));
    // The day between the two parts is not flight time.
    expect(seconds.at(-1)).toBeLessThan(700);
    expect(joined?.events.filter((event) => event.kind === FlightEventKind.resumed)).toHaveLength(
      1,
    );
  });

  it('drops what was flown after the situation was saved', () => {
    const joined = joinResumedFlight(earlier, record(resume(100)));
    expect(joined?.airborneSeconds).toBeGreaterThan(290);
    expect(joined?.airborneSeconds).toBeLessThan(310);
    const whole = record(stream([...takeOff, fly(300), ...land]).samples);
    expect(Math.abs((joined?.distanceNm ?? 0) - whole.distanceNm)).toBeLessThan(0.3);
  });

  it('joins a flight interrupted and continued more than once', () => {
    const once = joinResumedFlight(earlier, record(resume(300, [fly(100)]))) as FlightRecord;
    expect(once.endReason).toBe(FlightEndReason.disconnected);
    const later = resume(400).map(({ sample, atMs }) => ({ sample, atMs: atMs + DayMs }));
    expect(joinResumedFlight(once, record(later))).toMatchObject({
      endReason: FlightEndReason.fullStop,
      startedAirborne: false,
    });
  });

  it('joins when the situation was saved before a landing cut short', () => {
    const rolling = record(stream([...takeOff, fly(300), taxi(5, 40)]).samples);
    expect(rolling.touchdowns).toBe(1);
    expect(joinResumedFlight(rolling, record(resume(200)))?.touchdowns).toBe(1);
  });

  it('keeps flights apart that do not continue each other', () => {
    const rest = resume(300);
    const changed = (change: Partial<TimedSample['sample']>) =>
      record(rest.map((timed) => ({ ...timed, sample: { ...timed.sample, ...change } })));
    expect(joinResumedFlight(earlier, changed({ longitude: 9 }))).toBeUndefined();
    expect(joinResumedFlight(earlier, changed({ elevationMeters: 3000 }))).toBeUndefined();
    expect(joinResumedFlight(earlier, changed({ trueHeadingDegrees: 180 }))).toBeUndefined();
    const other = { ...Cessna, icao: 'B738', relativePath: 'Aircraft/b738.acf' };
    expect(joinResumedFlight(earlier, record(rest, other))).toBeUndefined();
    // From the ground, after a crash, after a full stop, or before the first.
    const later = record(rest);
    expect(joinResumedFlight(earlier, { ...later, startedAirborne: false })).toBeUndefined();
    for (const endReason of [FlightEndReason.crashed, FlightEndReason.fullStop])
      expect(joinResumedFlight({ ...earlier, endReason }, later)).toBeUndefined();
    expect(joinResumedFlight(earlier, { ...later, startedAt: earlier.startedAt })).toBeUndefined();
  });
});
