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

type Size = { width: number; height: number };
export type Box = Size & { x: number; y: number };
export type StarPoint = { x: number; y: number; up: number; mag: number; bv: number };
type Edge = [StarPoint, StarPoint];
type Guide = { id: string; name: string; edges: Edge[]; label: Box; fontSize: number };
type Field = (StarPoint | null)[];

// Stereographic projection. Keep the 122° southeast window fixed as the
// sky rotates, and align its central horizon with the renderer's ridge.
export function projectStars(stars: Catalogue["stars"], observer: Observer, { width, height }: Size): Field {
  const position = horizonAt(observer);
  const ca = cos(122 * rad), sa = sin(122 * rad);
  const ce = cos(32 * rad), se = sin(32 * rad);
  const scale = Math.min(.401 * height, .98 * width);
  const center = .748 * height - 2 * scale * Math.tan(16 * rad);
  return stars.map(([ra, dec, mag, bv]) => {
    const { east, north, up } = position(ra, dec);
    if (up <= 0) return null;
    const forward = sa * east + ca * north;
    const depth = ce * forward + se * up;
    if (depth <= 0) return null;
    const k = 2 * scale / (1 + depth);
    const x = width / 2 + k * (ca * east - sa * north);
    const y = center - k * (ce * up - se * forward);
    if (x < 0 || x > width || y < 0 || y > .742 * height) return null;
    return { x, y, up, mag, bv };
  });
}

// Separating axes for a segment and an axis-aligned box, including when
// the segment crosses a small obstacle without either endpoint inside.
function crosses([a, b]: Edge, rect: Box, pad: number) {
  const rx = rect.width / 2 + pad, ry = rect.height / 2 + pad;
  const x = (a.x + b.x - rect.width) / 2 - rect.x;
  const y = (a.y + b.y - rect.height) / 2 - rect.y;
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs(x) <= rx + Math.abs(dx) / 2 && Math.abs(y) <= ry + Math.abs(dy) / 2
    && Math.abs(x * dy - y * dx) <= rx * Math.abs(dy) + ry * Math.abs(dx);
}

function touches(a: Box, b: Box) {
  return a.x < b.x + b.width + 7 && b.x < a.x + a.width + 7
    && a.y < b.y + b.height + 7 && b.y < a.y + a.height + 7;
}

function labelFor(name: string, size: number, edges: Edge[], bounds: Size, blocked: Box[], lines: Edge[], bright: StarPoint[]) {
  const points = edges.flat();
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys);
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  const width = name.length * size + 6, height = size + 5;
  const left = x1 - width / 2 - 10, right = x2 + width / 2 + 10;
  const above = y1 - height / 2 - 10, below = y2 + height / 2 + 10;
  for (const [mid, baseline] of [[cx,below], [cx,above], [right,cy], [left,cy],
    [x2,below], [x1,above], [x1,below], [x2,above], [right,y1], [left,y2], [right,y2], [left,y1], [cx,cy]]) {
    const x = Math.max(9, Math.min(bounds.width - width - 9, mid - width / 2));
    const y = baseline - height / 2;
    if (y < 6 || y + height > bounds.height * .733 || x + width > bounds.width - 8) continue;
    const box = { x, y, width, height };
    if (blocked.some(r => touches(r, box)) || lines.some(e => crosses(e, box, 3))) continue;
    if (bright.some(p => p.x > x - 3 && p.x < x + width + 3 && p.y > y - 3 && p.y < y + height + 3)) continue;
    return box;
  }
}

export function guideLayout(figures: Catalogue["figures"], field: Field, bounds: Size & { avoid: Box[] }) {
  const { width, height, avoid } = bounds;
  const clear = (p: StarPoint | null) => p && p.up > .07 && p.x > 8 && p.x < width - 8
    && p.y > 6 && p.y < height * .699;
  const choices = [];
  for (const { id, name, rank, paths } of figures) {
    const edges: Edge[] = [];
    let count = 0;
    for (const path of paths) {
      for (let i = 1; i < path.length; i++) {
        count++;
        const a = field[path[i-1]], b = field[path[i]];
        if (!a || !b || a === b || !clear(a) || !clear(b)) continue;
        const edge: Edge = [a, b];
        if (!avoid.some(r => crosses(edge, r, 6))) edges.push(edge);
      }
    }
    if (!edges.length || edges.length < .35 * count) continue;
    const magnitude = Math.min(...edges.flat().map(p => p.mag));
    const score = 17 * edges.length / count + Math.min(9, edges.length) * 2 - 5 * rank - 4 * magnitude;
    choices.push({ id, name, edges, score });
  }

  choices.sort((a, b) => b.score - a.score);
  const limit = height < 390 ? 2 : width >= 800 && height >= 540 ? 5 : 3;
  const fontSize = Math.max(11.5, Math.min(width * .033, height * .036, 15));
  const bright = field.filter((p): p is StarPoint => !!p && p.mag < 3.6);
  const guides: Guide[] = [];
  const lines: Edge[] = [];
  for (const { id, name, edges } of choices) {
    // A lower-ranked figure must not draw through an existing label.
    const labels = guides.map(g => g.label);
    if (edges.some(e => labels.some(r => crosses(e, r, 4)))) continue;
    const label = labelFor(name, fontSize, edges, bounds, [...avoid, ...labels], [...lines, ...edges], bright);
    if (!label) continue;
    guides.push({ id, name, edges, label, fontSize });
    lines.push(...edges);
    if (guides.length === limit) break;
  }
  return guides;
}

// Match the twilight fade of the star texture in sky-celestial.ts.
export function starVisibility(day: number) {
  const t = Math.max(0, Math.min(1, (day - .008) / .26));
  return 1 - t * t * (3 - 2 * t);
}
