/**
 * A flight to share as a picture (plan, section 22, ideas from AiROGUIDE,
 * item 10): what the card says and the track's colours. Logic only;
 * FlightCardImage draws it.
 */
import { AltitudeRamp } from '../map/map.constants';

const HexDigits = 16;
const ColorWidth = 2;
/** "#rrggbb": red, green and blue after the #. */
const ChannelCount = 3;

const channels = (hex: string): number[] =>
  Array.from({ length: ChannelCount }, (_, index) =>
    parseInt(hex.slice(1 + index * ColorWidth, 1 + (index + 1) * ColorWidth), HexDigits),
  );

/** The track's colour for a height in the flight, 0 the lowest, 1 the highest. */
export function rampColor(level: number): string {
  const clamped = Math.min(1, Math.max(0, level));
  const upper = AltitudeRamp.findIndex((stop) => stop.level >= clamped);
  const high = AltitudeRamp[Math.max(0, upper)] ?? AltitudeRamp[0];
  const low = AltitudeRamp[Math.max(0, upper - 1)] ?? high;
  const span = high.level - low.level;
  const fraction = span > 0 ? (clamped - low.level) / span : 0;
  const [a, b] = [channels(low.color), channels(high.color)];
  return `#${a
    .map((value, index) =>
      Math.round(value + ((b[index] ?? value) - value) * fraction)
        .toString(HexDigits)
        .padStart(ColorWidth, '0'),
    )
    .join('')}`;
}

/** "1:25" from seconds of air time. */
export function airTime(seconds: number): string {
  const SecondsPerMinute = 60;
  const MinutesPerHour = 60;
  const minutes = Math.round(seconds / SecondsPerMinute);
  return `${Math.floor(minutes / MinutesPerHour)}:${String(minutes % MinutesPerHour).padStart(ColorWidth, '0')}`;
}

/** The image's file name: "flight-UKKK-UKLL-2026-12-11.png". */
export function flightImageName(from: string | null, to: string | null, startedAt: string): string {
  const DateLength = 10;
  const part = (ident: string | null) => (ident ?? '').replace(/[^A-Za-z0-9-]/g, '');
  return ['flight', part(from), part(to), startedAt.slice(0, DateLength)]
    .filter((piece) => piece !== '')
    .join('-');
}

/** The passport stamps the pilot card has room for, and how many are left over. */
export function cardStamps<T>(stamps: readonly T[], room: number): { shown: T[]; more: number } {
  if (stamps.length <= room) return { shown: [...stamps], more: 0 };
  // The last place tells how many more there are.
  return { shown: stamps.slice(0, room - 1), more: stamps.length - (room - 1) };
}
