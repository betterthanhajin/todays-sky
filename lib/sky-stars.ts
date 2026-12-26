export type Observer = { lat: number; lng: number; instant: number };
export type Catalogue = {
  stars: number[][];
  figures: { id: string; name: string; rank: number; paths: number[][] }[];
};

const rad = Math.PI / 180;
const { cos, sin } = Math;

// J2000 mean equatorial positions to a local east, north, up frame.
// Use mean sidereal time and precession to date. Atmospheric refraction,
// individual proper motions and short-period nutation are omitted.
export function horizonAt({ lat, lng, instant }: Observer) {
  const days = (instant - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const t = days / 36525;
  const sidereal = (280.46061837 + 360.98564736629 * days + .000387933 * t * t + lng) * rad;
  const arcsec = rad / 3600;
  const zeta = (2306.2181 + (.30188 + .017998 * t) * t) * t * arcsec;
  const z = (2306.2181 + (1.09468 + .018203 * t) * t) * t * arcsec;
  const theta = (2004.3109 - (.42665 + .041833 * t) * t) * t * arcsec;
  const ct = cos(theta), st = sin(theta);
  const ch = cos(sidereal - z), sh = sin(sidereal - z);
  const cp = cos(lat * rad), sp = sin(lat * rad);

  return (ra: number, dec: number) => {
    const a = ra * rad + zeta, d = dec * rad;
    const cd = cos(d), sd = sin(d);
    const x = cd * cos(a), y = cd * sin(a);
    const along = ct * x - st * sd;
    const pole = st * x + ct * sd;
    const meridian = along * ch + y * sh;
    return {
      east: y * ch - along * sh,
      north: pole * cp - meridian * sp,
      up: pole * sp + meridian * cp,
    };
  };
}
