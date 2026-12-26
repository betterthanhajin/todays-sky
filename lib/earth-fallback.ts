import type { EarthFrame } from "./earth-renderer";

function pixelsOf(image?: HTMLImageElement) {
  if (!image?.naturalWidth) return;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.drawImage(image, 0, 0, 1024, 512);
  return context.getImageData(0, 0, 1024, 512).data;
}

// Small software projection for browsers without WebGL. Keep picking,
// daylight and rotation working even when the full map cannot be drawn.
export function earthFallback(canvas: HTMLCanvasElement, surface?: HTMLImageElement, lights?: HTMLImageElement) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  let map = pixelsOf(surface);
  let night: Uint8ClampedArray | undefined;

  function draw({ width, height, axes: { east, north, front }, radius, sun, nightMap }: EarthFrame) {
    if (!context) return;
    if (nightMap && !night) night = pixelsOf(lights);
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
        const grid = (!map || nightMap) && (u*12 % 512 < 11 || v*12 % 512 < 11);
        const air = (grid ? (nightMap ? 20 : 38) : 0) + 132*(1-z)*(1-z);
        const offset = (j*w + i)*4;
        if (nightMap) {
          // Preserve coast and city contrast if the GPU is unavailable.
          const land = map && map[index+2] <= map[index+1]+7 ? 1 : 0;
          const lamps = night ? Math.max(0, night[index] - .62*night[index+2]) : 0;
          out[offset] = 4 + 18*land + air*.38 + lamps*2.8;
          out[offset+1] = 13 + 28*land + air*.62 + lamps*1.9;
          out[offset+2] = 35 + 29*land + air + lamps*.86;
        } else {
          out[offset] = 6 + air*.45 + (map?.[index] ?? 14)*k;
          out[offset+1] = 28 + air*.73 + (map?.[index+1] ?? 32)*k;
          out[offset+2] = 64 + air + (map?.[index+2] ?? 64)*k;
        }
        out[offset+3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
  }
  return { draw, dispose() { map = night = undefined; } };
}
