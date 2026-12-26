import type { EarthFrame } from "./earth-renderer";

// Small software projection for browsers without WebGL. Keep picking,
// daylight and rotation working even when the full map cannot be drawn.
export function earthFallback(canvas: HTMLCanvasElement, surface?: HTMLImageElement) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  let map: Uint8ClampedArray | undefined;
  if (surface) {
    const source = document.createElement("canvas");
    source.width = 1024;
    source.height = 512;
    const image = source.getContext("2d");
    if (image) {
      image.drawImage(surface, 0, 0, 1024, 512);
      map = image.getImageData(0, 0, 1024, 512).data;
    }
  }

  function draw({ width, height, axes: { east, north, front }, radius, sun }: EarthFrame) {
    if (!context) return;
    const scale = Math.min(1, 416 / Math.max(width, height));
    const w = Math.round(width * scale), h = Math.round(height * scale), r = radius * scale;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const pixels = context.createImageData(w, h);
    const out = pixels.data;
    for (let j = 0; j < h; j++) {
      const y = (h/2 - j - .5) / r;
      if (Math.abs(y) > 1) continue;
      for (let i = 0; i < w; i++) {
        const x = (i + .5 - w/2) / r;
        const d = 1 - x*x - y*y;
        if (d < 0) continue;
        const z = Math.sqrt(d);
        const a = x*east[0] + y*north[0] + z*front[0];
        const b = y*north[1] + z*front[1];
        const c = x*east[2] + y*north[2] + z*front[2];
        const u = Math.atan2(a, c) / Math.PI * 512 + 512;
        const v = Math.acos(Math.min(1, Math.max(-1, b))) / Math.PI * 512;
        const index = (Math.min(511, Math.floor(v))*1024 + (Math.floor(u) % 1024))*4;
        const light = Math.max(0, a*sun[0] + b*sun[1] + c*sun[2]);
        const k = .47 + Math.sqrt(light);
        const grid = !map && (u*12 % 512 < 11 || v*12 % 512 < 11) ? 38 : 0;
        const air = grid + 132*(1-z)*(1-z);
        const offset = (j*w + i)*4;
        out[offset] = 6 + air*.45 + (map?.[index] ?? 14)*k;
        out[offset+1] = 28 + air*.73 + (map?.[index+1] ?? 32)*k;
        out[offset+2] = 64 + air + (map?.[index+2] ?? 64)*k;
        out[offset+3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
  }
  return { draw, dispose() { map = undefined; } };
}
