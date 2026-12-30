/**
 * Airports as the application hands them out: to the UI, later the CLI and
 * the MCP server. The database (`@xtour/data`) fills them; nothing here
 * depends on where they came from.
 */

export interface AirportSummary {
  /** The apt.dat code: ICAO, or a local/FAA code, or an X-Plane id. */
  readonly ident: string;
  /** land | seaplane-base | heliport */
  readonly kind: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly icaoCode: string | null;
  readonly iataCode: string | null;
  /** From apt.dat: usually ISO 3166-1 alpha-3, as the file has it. */
  readonly countryCode: string | null;
  /** From apt.dat, or else the English name of `isoCountry`. */
  readonly countryName: string | null;
  /** ISO 3166-1 alpha-2, from OurAirports (the matched entry, or the nearest one). */
  readonly isoCountry: string | null;
  /** OurAirports' type: large_airport, medium_airport, small_airport, heliport, ...; null when unmatched. */
  readonly airportType: string | null;
  /** OurAirports says it has scheduled airline service. */
  readonly scheduledService: boolean;
  readonly city: string | null;
  readonly closed: boolean;
  /** Longest land or water runway; null when the airport has only helipads. */
  readonly longestRunwayMeters: number | null;
  /** A custom scenery pack (Custom Scenery folder) has it. */
  readonly installedScenery: boolean;
  /** X-Plane ships it with 3D scenery from the Scenery Gateway (apt.dat `gui_label 3D`). */
  readonly gateway3d: boolean;
  /** A pack in one of the pilot's scenery folders has it (it may be installed as well). */
  readonly sceneryFolder?: true;
  /** Only a scenery folder has it: X-Plane does not, until the pack is installed. */
  readonly notInXPlane?: true;
}

export interface RunwayDetail {
  /** land | water | helipad */
  readonly kind: string;
  readonly name: string;
  readonly lengthMeters: number;
  readonly widthMeters: number;
  /** asphalt, concrete, grass, dirt, gravel, lakebed, water, snow, transparent, unknown */
  readonly surface: string;
}

export interface FrequencyDetail {
  /** recorded, unicom, delivery, ground, tower, approach, departure */
  readonly kind: string;
  readonly megahertz: number;
  readonly name: string;
}

export interface AirportDetail extends AirportSummary {
  readonly elevationFeet: number;
  readonly faaCode: string | null;
  readonly localCode: string | null;
  readonly regionCode: string | null;
  readonly state: string | null;
  readonly runways: readonly RunwayDetail[];
  readonly frequencies: readonly FrequencyDetail[];
  /** ISO 3166-2 region, e.g. UA-30, from OurAirports. */
  readonly isoRegion: string | null;
  readonly wikipediaLink: string | null;
  /**
   * Every source that has this airport, the one X-Plane uses first: kind
   * global, custom (installed), or available (in a scenery folder, not
   * installed; `file` is the archive or folder it is in).
   */
  readonly sceneryPacks: readonly {
    readonly packName: string;
    readonly kind: string;
    readonly file?: string;
  }[];
}

/** A few sentences about an airport or the place it serves, from Wikipedia. */
export interface WikipediaExtract {
  readonly title: string;
  /** The article's opening sentences, plain text. */
  readonly text: string;
  readonly url: string;
  /** The Wikipedia language the text is in: the UI language, else English. */
  readonly language: string;
}

/** What Wikipedia says about an airport and the place it serves (Wikidata P931). */
export interface AirportAbout {
  readonly airport: WikipediaExtract | null;
  readonly place: WikipediaExtract | null;
}

/** A country that has airports in the database, for the country filter. */
export interface CountrySummary {
  /** ISO 3166-1 alpha-2 */
  readonly code: string;
  /** English name from OurAirports; the UI shows its own language's name. */
  readonly name: string;
  readonly airportCount: number;
}

export const AirportDatabaseState = {
  /** No X-Plane folder known: nothing to import from. */
  unavailable: 'unavailable',
  importing: 'importing',
  ready: 'ready',
  failed: 'failed',
} as const;
export type AirportDatabaseState = (typeof AirportDatabaseState)[keyof typeof AirportDatabaseState];

export interface AirportDatabaseStatus {
  readonly state: AirportDatabaseState;
  readonly airportCount: number;
  /** While importing: sources checked so far, of all sources. */
  readonly progress: { readonly done: number; readonly total: number } | null;
  /** The last refresh that finished. */
  readonly lastRefresh: {
    readonly finishedAt: string;
    readonly milliseconds: number;
    /** apt.dat files found: the global one and every scenery pack that has one. */
    readonly sources: number;
    /** Sources read again because they changed; the others were unchanged. */
    readonly importedSources: number;
    /** Packs that were removed or disabled since the refresh before. */
    readonly removedSources: number;
    /** Packs whose apt.dat could not be read (see the log). */
    readonly failedSources: readonly string[];
  } | null;
  readonly error: string | null;
  /** Date (YYYY-MM-DD) of the OurAirports snapshot in use; null before the first import. */
  readonly ourAirportsSnapshot: string | null;
  /** A new OurAirports snapshot is being downloaded. */
  readonly ourAirportsDownloading: boolean;
  /** Why the last download failed; null after a good one. */
  readonly ourAirportsError: string | null;
}
