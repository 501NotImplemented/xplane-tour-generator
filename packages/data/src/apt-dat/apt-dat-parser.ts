/**
 * A streaming reader of `apt.dat`.
 *
 * The global file of X-Plane 12 is about 380 MB, so it is never held in
 * memory: the caller pushes lines one at a time, and the parser hands back
 * each airport when the next airport header (or the end of the file)
 * closes it. It is synchronous and does no I/O, which keeps it fast and
 * easy to test with a few lines of text.
 *
 *     const parser = new AptDatParser();
 *     for (const line of lines) {
 *       const airport = parser.push(line);
 *       if (airport) store(airport);
 *     }
 *     const last = parser.finish();
 *
 * Rows the application does not use (taxiways, signs, ...) are
 * skipped by their code without being split.
 */
import { centroid, greatCircleDistanceMeters, type GeoPoint } from '@xtour/core';
import {
  AirportHeaderField,
  AptDatFrequencyRow,
  AptDatMetadataKey,
  AptDatRowCode,
  AptDatUnassignedValues,
  CountryWithCodePattern,
  EndsPerRunway,
  FrequencyField,
  HelipadField,
  KilohertzPerMegahertz,
  LandRunwayEndField,
  LandRunwayField,
  NamePrefix,
  StartLocationField,
  StartLocationType,
  WaterRunwayEndField,
  WaterRunwayField,
  surfaceCategory,
} from './apt-dat.constants';
import {
  AirportKind,
  RunwayKind,
  type AptAirport,
  type AptDatParseIssues,
  type Frequency,
  type Runway,
  type RunwayEnd,
  type StartLocation,
} from './apt-dat-types';

const HeaderKinds: Readonly<Record<string, AirportKind>> = {
  [AptDatRowCode.landAirport]: AirportKind.land,
  [AptDatRowCode.seaplaneBase]: AirportKind.seaplaneBase,
  [AptDatRowCode.heliport]: AirportKind.heliport,
};

/** Water runways have no surface code in the file; this is the water code. */
const WaterSurfaceCode = 13;

interface AirportDraft {
  ident: string;
  kind: AirportKind;
  name: string;
  closed: boolean;
  elevationFeet: number;
  metadata: Map<string, string>;
  runways: Runway[];
  startLocations: StartLocation[];
  frequencies: Frequency[];
}

export class AptDatParser {
  private draft: AirportDraft | undefined;
  private finished = false;
  private readonly found = { withoutPosition: [] as string[], malformedRows: 0 };

  get issues(): AptDatParseIssues {
    return this.found;
  }

  /** Reads one line; returns the previous airport when this line starts a new one. */
  push(line: string): AptAirport | undefined {
    if (this.finished) return undefined;
    const code = rowCode(line);
    if (code === AptDatRowCode.endOfFile) return this.finish();

    const kind = HeaderKinds[code];
    if (kind !== undefined) {
      const completed = this.complete();
      this.draft = this.startAirport(kind, line);
      return completed;
    }
    if (this.draft === undefined) return undefined;

    switch (code) {
      case AptDatRowCode.metadata:
        this.readMetadata(line);
        break;
      case AptDatRowCode.landRunway:
        this.keep(readLandRunway(fields(line)));
        break;
      case AptDatRowCode.waterRunway:
        this.keep(readWaterRunway(fields(line)));
        break;
      case AptDatRowCode.helipad:
        this.keep(readHelipad(fields(line)));
        break;
      case AptDatRowCode.startLocation: {
        const start = readStartLocation(fields(line));
        if (start === undefined) this.countMalformed();
        else this.draft.startLocations.push(start);
        break;
      }
      default:
        if (code in AptDatFrequencyRow) this.keepFrequency(readFrequency(code, fields(line)));
    }
    return undefined;
  }

  /** Ends the input (row 99 or the end of the file); returns the last airport. */
  finish(): AptAirport | undefined {
    if (this.finished) return undefined;
    this.finished = true;
    return this.complete();
  }

  private startAirport(kind: AirportKind, line: string): AirportDraft | undefined {
    const parts = fields(line);
    const ident = parts[AirportHeaderField.ident];
    const elevationFeet = Number(parts[AirportHeaderField.elevationFeet]);
    if (ident === undefined || !Number.isFinite(elevationFeet)) {
      this.countMalformed();
      return undefined;
    }
    const { name, closed } = splitNamePrefixes(parts.slice(AirportHeaderField.nameStart).join(' '));
    return {
      ident,
      kind,
      name,
      closed,
      elevationFeet,
      metadata: new Map(),
      runways: [],
      startLocations: [],
      frequencies: [],
    };
  }

  private readMetadata(line: string): void {
    // "1302 <key> <value with spaces>"
    const rest = line.slice(AptDatRowCode.metadata.length).trim();
    const space = rest.indexOf(' ');
    const key = space < 0 ? rest : rest.slice(0, space);
    const value = space < 0 ? '' : rest.slice(space + 1).trim();
    this.draft?.metadata.set(key, value);
  }

  private keep(runway: Runway | undefined): void {
    if (runway === undefined) this.countMalformed();
    else this.draft?.runways.push(runway);
  }

  private keepFrequency(frequency: Frequency | undefined): void {
    if (frequency === undefined) this.countMalformed();
    else this.draft?.frequencies.push(frequency);
  }

  private countMalformed(): void {
    this.found.malformedRows += 1;
  }

  private complete(): AptAirport | undefined {
    const draft = this.draft;
    this.draft = undefined;
    if (draft === undefined) return undefined;

    const meta = (key: string): string | null => {
      const value = draft.metadata.get(key);
      return value === undefined || AptDatUnassignedValues.has(value) ? null : value;
    };
    const position = datum(meta) ?? centroid(draft.runways.flatMap((runway) => runway.ends));
    if (position === undefined) {
      this.found.withoutPosition.push(draft.ident);
      return undefined;
    }
    const country = splitCountry(meta(AptDatMetadataKey.country));
    return {
      ident: draft.ident,
      kind: draft.kind,
      name: draft.name,
      elevationFeet: draft.elevationFeet,
      position,
      icaoCode: meta(AptDatMetadataKey.icaoCode),
      iataCode: meta(AptDatMetadataKey.iataCode),
      faaCode: meta(AptDatMetadataKey.faaCode),
      localCode: meta(AptDatMetadataKey.localCode),
      countryCode: country.code,
      countryName: country.name,
      regionCode: meta(AptDatMetadataKey.regionCode),
      state: meta(AptDatMetadataKey.state),
      city: meta(AptDatMetadataKey.city),
      closed: draft.closed || meta(AptDatMetadataKey.closed) === '1',
      guiLabel: meta(AptDatMetadataKey.guiLabel),
      runways: draft.runways,
      startLocations: draft.startLocations,
      frequencies: draft.frequencies,
    };
  }
}

function rowCode(line: string): string {
  const start = line.search(/\S/);
  if (start < 0) return '';
  const end = line.indexOf(' ', start);
  return end < 0 ? line.slice(start).trim() : line.slice(start, end);
}

function fields(line: string): string[] {
  return line.trim().split(/\s+/);
}

function finite(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

function point(parts: readonly string[], latIndex: number, lonIndex: number): GeoPoint | undefined {
  const latitude = finite(parts[latIndex]);
  const longitude = finite(parts[lonIndex]);
  return latitude === undefined || longitude === undefined ? undefined : { latitude, longitude };
}

function readLandRunway(parts: readonly string[]): Runway | undefined {
  const ends: RunwayEnd[] = [];
  for (let end = 0; end < EndsPerRunway; end += 1) {
    const base = LandRunwayField.firstEnd + end * LandRunwayField.endLength;
    const position = point(
      parts,
      base + LandRunwayEndField.latitude,
      base + LandRunwayEndField.longitude,
    );
    const number = parts[base + LandRunwayEndField.number];
    if (position === undefined || number === undefined) return undefined;
    ends.push({
      number,
      ...position,
      displacedThresholdMeters:
        finite(parts[base + LandRunwayEndField.displacedThresholdMeters]) ?? 0,
    });
  }
  const surfaceCode = finite(parts[LandRunwayField.surface]) ?? 0;
  return runwayBetween(
    RunwayKind.land,
    ends,
    finite(parts[LandRunwayField.widthMeters]),
    surfaceCode,
  );
}

function readWaterRunway(parts: readonly string[]): Runway | undefined {
  const ends: RunwayEnd[] = [];
  for (let end = 0; end < EndsPerRunway; end += 1) {
    const base = WaterRunwayField.firstEnd + end * WaterRunwayField.endLength;
    const position = point(
      parts,
      base + WaterRunwayEndField.latitude,
      base + WaterRunwayEndField.longitude,
    );
    const number = parts[base + WaterRunwayEndField.number];
    if (position === undefined || number === undefined) return undefined;
    ends.push({ number, ...position, displacedThresholdMeters: 0 });
  }
  return runwayBetween(
    RunwayKind.water,
    ends,
    finite(parts[WaterRunwayField.widthMeters]),
    WaterSurfaceCode,
  );
}

function runwayBetween(
  kind: RunwayKind,
  ends: readonly RunwayEnd[],
  widthMeters: number | undefined,
  surfaceCode: number,
): Runway | undefined {
  const [first, second] = ends;
  if (first === undefined || second === undefined || widthMeters === undefined) return undefined;
  return {
    kind,
    name: `${first.number}/${second.number}`,
    lengthMeters: greatCircleDistanceMeters(first, second),
    widthMeters,
    surface: surfaceCategory(surfaceCode),
    surfaceCode,
    ends,
  };
}

function readHelipad(parts: readonly string[]): Runway | undefined {
  const name = parts[HelipadField.designator];
  const position = point(parts, HelipadField.latitude, HelipadField.longitude);
  const lengthMeters = finite(parts[HelipadField.lengthMeters]);
  const widthMeters = finite(parts[HelipadField.widthMeters]);
  const surfaceCode = finite(parts[HelipadField.surface]) ?? 0;
  if (!name || !position || lengthMeters === undefined || widthMeters === undefined) {
    return undefined;
  }
  return {
    kind: RunwayKind.helipad,
    name,
    lengthMeters,
    widthMeters,
    surface: surfaceCategory(surfaceCode),
    surfaceCode,
    ends: [{ number: name, ...position, displacedThresholdMeters: 0 }],
  };
}

const StartLocationTypes: ReadonlySet<string> = new Set(Object.values(StartLocationType));

function readStartLocation(parts: readonly string[]): StartLocation | undefined {
  const position = point(parts, StartLocationField.latitude, StartLocationField.longitude);
  const headingDegrees = finite(parts[StartLocationField.headingDegrees]);
  const type = parts[StartLocationField.type] ?? '';
  const name = parts.slice(StartLocationField.nameStart).join(' ');
  if (position === undefined || headingDegrees === undefined || name === '') return undefined;
  return {
    ...position,
    name,
    headingDegrees,
    type: StartLocationTypes.has(type) ? (type as StartLocationType) : StartLocationType.misc,
    aircraftTypes: parts[StartLocationField.aircraftTypes] ?? 'all',
  };
}

function readFrequency(code: string, parts: readonly string[]): Frequency | undefined {
  const kind = AptDatFrequencyRow[code as keyof typeof AptDatFrequencyRow];
  const kilohertz = finite(parts[FrequencyField.kilohertz]);
  if (kilohertz === undefined) return undefined;
  return {
    kind,
    megahertz: kilohertz / KilohertzPerMegahertz,
    name: parts.slice(FrequencyField.nameStart).join(' '),
  };
}

function datum(meta: (key: string) => string | null): GeoPoint | undefined {
  const latitude = finite(meta(AptDatMetadataKey.datumLatitude) ?? undefined);
  const longitude = finite(meta(AptDatMetadataKey.datumLongitude) ?? undefined);
  return latitude === undefined || longitude === undefined ? undefined : { latitude, longitude };
}

/** "[X] [H] Old Pad" → name "Old Pad", closed. The kind already says heliport. */
function splitNamePrefixes(raw: string): { name: string; closed: boolean } {
  let name = raw.trim();
  let closed = false;
  for (;;) {
    if (name.startsWith(NamePrefix.closed)) {
      closed = true;
      name = name.slice(NamePrefix.closed.length).trimStart();
    } else if (name.startsWith(NamePrefix.heliport)) {
      name = name.slice(NamePrefix.heliport.length).trimStart();
    } else if (name.startsWith(NamePrefix.seaplane)) {
      name = name.slice(NamePrefix.seaplane.length).trimStart();
    } else {
      return { name, closed };
    }
  }
}

function splitCountry(value: string | null): { code: string | null; name: string | null } {
  if (value === null) return { code: null, name: null };
  const match = CountryWithCodePattern.exec(value);
  if (match === null) return { code: null, name: value };
  return { code: match[1] ?? null, name: match[2] ?? null };
}
