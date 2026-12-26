import type { Box, StarPoint } from "./sky-stars";

// Paint once per selected minute or layout change. All coordinates here
// are CSS pixels, even when the texture is downsampled on a Retina screen.
export function paintStars(
  atlas: HTMLCanvasElement, points: (StarPoint | null)[],
  { width, height }: { width: number; height: number }, dim: Box[],
) {
  const ctx = atlas.getContext("2d");
  if (!ctx) return false;
  ctx.setTransform(atlas.width / width, 0, 0, atlas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  for (const point of points) {
    if (!point) continue;
    const { x, y, mag, bv, up } = point;
    const power = Math.max(.01, (6.4 - mag) / 6.8);
    const radius = .46 + 1.5 * power * power;
    const behindText = dim.some(b => x > b.x - 4 && x < b.x + b.width + 4 && y > b.y - 4 && y < b.y + b.height + 4);
    const alpha = Math.min(1, .22 + .86 * power) * Math.min(1, up * 5) * (behindText ? .36 : 1);
    const color = bv > 1.2 ? "#ffdaaf" : bv > .6 ? "#fff5e0" : bv < .06 ? "#bddaff" : "#e6f1ff";
    if (power > .26) {
      const r = radius * 6.3;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, color);
      glow.addColorStop(.21, color + "68");
      glow.addColorStop(.55, color + "22");
      glow.addColorStop(1, color + "00");
      ctx.globalAlpha = alpha * Math.min(.75, power * .77);
      ctx.fillStyle = glow;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return true;
}
