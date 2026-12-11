/**
 * The booklet's route map as SVG paths: the tour's area of the Natural
 * Earth layers the application ships (M2), in a simple projection that
 * keeps shapes right at the tour's latitude (longitude scaled by the
 * cosine of the middle latitude). A tour is a few hundred miles at most,
 * so nothing fancier is needed, and a printed SVG stays sharp.
 */

export interface MapPoint {
  readonly latitude: number;
  readonly longitude: number;
}

export interface MapView {
  readonly west: number;
  readonly north: number;
  /** Pixels per degree of latitude. */
  readonly scale: number;
  /** Longitude degrees are shorter by this factor. */
  readonly squeeze: number;
  readonly width: number;
  readonly height: number;
}

const Padding = 0.18;
const MinSpanDegrees = 0.4;
const HalfTurn = 180;
const Half = 2;
const Decimals = 1;

/** The view that holds every point with a margin, filling width × height. */
export function viewAround(points: readonly MapPoint[], width: number, height: number): MapView {
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const middle = (south + north) / Half;
  const squeeze = Math.cos((middle * Math.PI) / HalfTurn);
  const east = Math.max(...longitudes);
  const westmost = Math.min(...longitudes);
  const centerLongitude = (westmost + east) / Half;
  const spanLatitude = Math.max(north - south, MinSpanDegrees) * (1 + Padding * Half);
  const spanLongitude = Math.max(east - westmost, MinSpanDegrees) * (1 + Padding * Half);
  // Degrees of latitude the view must show, so that both spans fit.
  const shownLatitude = Math.max(spanLatitude, (spanLongitude * squeeze * height) / width);
  const scale = height / shownLatitude;
  return {
    west: centerLongitude - width / Half / (scale * squeeze),
    north: middle + shownLatitude / Half,
    scale,
    squeeze,
    width,
    height,
  };
}

export function project(view: MapView, longitude: number, latitude: number): [number, number] {
  return [
    (longitude - view.west) * view.squeeze * view.scale,
    (view.north - latitude) * view.scale,
  ];
}

type Position = readonly number[];

function inView(view: MapView, line: readonly Position[]): boolean {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const [longitude = 0, latitude = 0] of line) {
    const [x, y] = project(view, longitude, latitude);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return right >= 0 && left <= view.width && bottom >= 0 && top <= view.height;
}

function lineData(view: MapView, line: readonly Position[], closed: boolean): string {
  const points = line.map(([longitude = 0, latitude = 0]) =>
    project(view, longitude, latitude)
      .map((value) => value.toFixed(Decimals))
      .join(' '),
  );
  return `M${points.join('L')}${closed ? 'Z' : ''}`;
}

export interface MapGeometry {
  readonly type: string;
  readonly coordinates: unknown;
}

/** Path data of the features in view; polygons closed, lines open. */
export function pathData(view: MapView, geometries: readonly MapGeometry[]): string {
  const parts: string[] = [];
  const add = (lines: readonly (readonly Position[])[], closed: boolean) => {
    for (const line of lines)
      if (line.length > 1 && inView(view, line)) parts.push(lineData(view, line, closed));
  };
  for (const geometry of geometries) {
    const coordinates = geometry.coordinates;
    switch (geometry.type) {
      case 'Polygon':
        add(coordinates as Position[][], true);
        break;
      case 'MultiPolygon':
        for (const polygon of coordinates as Position[][][]) add(polygon, true);
        break;
      case 'LineString':
        add([coordinates as Position[]], false);
        break;
      case 'MultiLineString':
        add(coordinates as Position[][], false);
        break;
    }
  }
  return parts.join('');
}

/** A sight or a VFR reporting point on the printed map. */
export interface MapMark extends MapPoint {
  readonly kind: 'sight' | 'point';
  readonly name: string;
  /** A reporting point pilots must report at. */
  readonly compulsory?: boolean;
}

/** Above this many sights the map names none: the labels would cover each other. */
export const MaxNamedSights = 24;
/** About 100 m: the same mark from two legs' lookups. */
const SameMarkDecimals = 3;

/**
 * The marks of every leg, each once (a point near an airport comes with
 * both of its legs), only those inside the view: a reporting point 15 NM
 * from an airport may lie beyond the map's edge.
 */
export function mapMarks(
  view: MapView,
  sights: readonly (readonly MapMark[] | null | undefined)[],
  points: readonly (readonly MapMark[] | null | undefined)[],
): MapMark[] {
  const seen = new Set<string>();
  const marks: MapMark[] = [];
  for (const mark of [...sights, ...points].flatMap((leg) => leg ?? [])) {
    const key = `${mark.kind}:${mark.name}:${mark.latitude.toFixed(SameMarkDecimals)}:${mark.longitude.toFixed(SameMarkDecimals)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const [x, y] = project(view, mark.longitude, mark.latitude);
    if (x < 0 || y < 0 || x > view.width || y > view.height) continue;
    marks.push(mark);
  }
  return marks;
}
