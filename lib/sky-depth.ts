export type ViewOffset = [number, number];

const tau = Math.PI * 2;
const clamp = (v: number) => Math.max(-1, Math.min(1, v));

// Moon coordinates point toward the observer along +Z. A 1/4 phase lights
// the right hemisphere. Gently incline the terminator in the local sky.
export function lunarLight(phase: number): [number, number, number] {
  const angle = phase * tau;
  const side = Math.sin(angle);
  return [side * Math.cos(.24), side * Math.sin(.24), -Math.cos(angle)];
}

export function domeRotation(dayFraction: number): ViewOffset {
  return [Math.cos(dayFraction * tau), Math.sin(dayFraction * tau)];
}

// Radius in units of screen height, with a width limit for tall phones.
export function moonRadius(width: number, height: number) {
  return Math.min(.043, .082 * width / height);
}

// Atmospheric scattering changes slowly across adjacent pixels. Preserve
// full display detail for stars, the Moon and mountains in the final pass.
export function cloudDimensions(width: number, height: number): ViewOffset {
  const factor = Math.min(1, Math.sqrt(240000 / (width * height)));
  return [Math.max(1, Math.floor(width * factor)), Math.max(1, Math.floor(height * factor))];
}

export function cameraTarget(x: number, y: number, width: number, height: number): ViewOffset {
  return [clamp(x * 2 / Math.max(1, width) - 1), clamp(y * 2 / Math.max(1, height) - 1)];
}

export function easeView(current: number, target: number, deltaMs: number, reduced: boolean) {
  if (reduced) return 0;
  const offset = target + (current - target) * Math.exp(-deltaMs / 175);
  return Math.abs(offset - target) < .0001 ? target : offset;
}
