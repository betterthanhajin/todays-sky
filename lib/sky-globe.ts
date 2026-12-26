export type Coordinates = { lat: number; lng: number };
export type GlobeView = Coordinates & { zoom: number };
export type Vector = [number, number, number];
export type Axes = { east: Vector; north: Vector; front: Vector };

const radians = Math.PI / 180;
const { cos, sin, PI } = Math;
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const wrap = (x: number) => ((x + 180) % 360 + 360) % 360 - 180;
export const turnAngle = (start: number, end: number) => wrap(end - start);

function normal(lat: number, lng: number): Vector {
  return [cos(lat) * sin(lng), sin(lat), cos(lat) * cos(lng)];
}

// ECEF with north on Y and Greenwich at +Z. Screen Y increases downwards.
// These same three axes rotate the surface shader, labels and picked points.
export function cameraAxes(point: Coordinates): Axes {
  const a = point.lat * radians, b = point.lng * radians;
  return {
    east: [cos(b), 0, -sin(b)],
    north: [-sin(a) * sin(b), cos(a), -sin(a) * cos(b)],
    front: normal(a, b),
  };
}

const dot = (a: Vector, b: Vector) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

export function globeProject(axes: Axes, point: Coordinates) {
  const p = normal(point.lat * radians, point.lng * radians);
  return { x: dot(p, axes.east), y: -dot(p, axes.north), depth: dot(p, axes.front) };
}

export function globePoint(axes: Axes, x: number, y: number): Coordinates | null {
  const d = 1 - x*x - y*y;
  if (!(d >= 0)) return null;
  const z = Math.sqrt(d);
  const at = (i: number) => x * axes.east[i] - y * axes.north[i] + z * axes.front[i];
  return { lat: Math.asin(clamp(at(1), -1, 1)) / radians, lng: Math.atan2(at(0), at(2)) / radians };
}

export function panGlobe(view: GlobeView, dx: number, dy: number, radius: number): GlobeView {
  if (radius <= 0) return view;
  // Longitudes get closer near a pole. Limit compensation to avoid a spin.
  const parallel = Math.max(.55, cos(view.lat * radians));
  return {
    lat: clamp(view.lat + dy / (radius * radians), -89, 89),
    lng: wrap(view.lng - dx / (radius * radians * parallel)),
    zoom: view.zoom,
  };
}

export function scaleGlobe(view: GlobeView, zoom: number): GlobeView {
  return { ...view, zoom: clamp(zoom, 1, 5) };
}

// Approximate subsolar point from NOAA's fractional-year equations, in UTC.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
export function sunlight(instant: number): Vector {
  const year = new Date(instant).getUTCFullYear();
  const start = Date.UTC(year, 0);
  const phase = 2 * PI * (instant - start - 43_200_000) / (Date.UTC(year + 1, 0) - start);
  const minutes = (instant % 86_400_000) / 60_000;
  const shift = 229.18 * (.000075 + .001868*cos(phase) - .032077*sin(phase)
    - .014615*cos(2*phase) - .040849*sin(2*phase));
  const declination = .006918 - .399912*cos(phase) + .070257*sin(phase)
    - .006758*cos(2*phase) + .000907*sin(2*phase) - .002697*cos(3*phase) + .00148*sin(3*phase);
  return normal(declination, (180 - (minutes + shift) / 4) * radians);
}

type Landmark = Coordinates & { name: string; id?: number };
type Pin<T> = { city: T; x: number; y: number; width: number; pointX: number; pointY: number };

export function pinLayout<T extends Landmark>(
  cities: T[], selected: T, view: GlobeView, width: number, height: number, radius: number,
) {
  const axes = cameraAxes(view);
  const pins: Pin<T>[] = [];
  for (const city of [selected, ...cities]) {
    if (pins.length >= 9) break;
    const p = globeProject(axes, city);
    if (p.depth < .24) continue;
    const pointX = width/2 + p.x*radius, pointY = height/2 + p.y*radius;
    if (pointX < 9 || pointX > width-9 || pointY < 9 || pointY > height-9) continue;
    if (pins.some(pin => Math.hypot(pin.pointX-pointX, pin.pointY-pointY) < 25)) continue;
    const w = Math.max(44, Math.min(112, [...city.name].length * 13 + 14));
    // Alternate labels above and below their geographic anchors. The entire
    // 44px hit rectangle has to fit and may never cover a different pin.
    for (const offset of [13, -13]) {
      const x = clamp(pointX, w/2 + 5, width - w/2 - 5);
      const y = pointY + offset;
      if (y < 25 || y > height - 25 || Math.abs(x - pointX) > w/2 - 4) continue;
      if (pins.some(pin => Math.abs(pin.x-x) < (w+pin.width)/2 + 4 && Math.abs(pin.y-y) < 45)) continue;
      pins.push({ city, x, y, width: w, pointX, pointY });
      break;
    }
  }
  return pins;
}
