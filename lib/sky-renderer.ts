import { domeRotation, lunarLight, moonRadius } from "./sky-depth";
import { vertex, fragment } from "./sky-shader";

export interface SkyFrame {
  sunX: number;
  sunY: number;
  moonX: number;
  moonY: number;
  day: number;
  cover: number;
  phase: number;
  drift: number;
  mist: number;
}

// Match the shader's (37, 17) slice offset. With repeat filtering, the
// green channel interpolates the next slice at the same local coordinate.
function makeNoise() {
  const bytes = new Uint8Array(256 * 256 * 4);
  let seed = 2132031;
  for (let i = 0; i < bytes.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
    bytes[i + 3] = 255;
  }
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      bytes[4 * (y * 256 + x) + 1] = bytes[4 * (((y + 17) & 255) * 256 + ((x + 37) & 255))];
    }
  }
  return bytes;
}

export function skyRenderer(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  if (!program) throw new Error("WebGL program unavailable");
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  const albedo = gl.createTexture(), elevation = gl.createTexture();

  function dispose() {
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteTexture(albedo);
    gl.deleteTexture(elevation);
    gl.useProgram(null);
    gl.deleteProgram(program);
  }

  function attach(kind: number, source: string) {
    const shader = gl.createShader(kind);
    if (!shader) throw new Error("WebGL shader unavailable");
    try {
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "Sky shader failed");
      }
      gl.attachShader(program, shader);
    } finally {
      gl.deleteShader(shader);
    }
  }

  try {
    if (!buffer || !texture || !albedo || !elevation) throw new Error("WebGL allocation failed");
    attach(gl.VERTEX_SHADER, vertex);
    attach(gl.FRAGMENT_SHADER, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "WebGL link failed");
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, makeNoise());
    gl.uniform1i(gl.getUniformLocation(program, "noiseMap"), 0);
    const loc = (name: string) => gl.getUniformLocation(program, name);
    const res = loc("res"), time = loc("time"), sun = loc("sun"), moon = loc("moon");
    const day = loc("day"), clouds = loc("clouds"), mist = loc("mist");
    const light = loc("lunarLight"), spin = loc("spin"), radius = loc("lunarRadius");

    function moonTexture(slot: number, texture: WebGLTexture, name: string) {
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.uniform1i(loc(name), slot);
    }
    moonTexture(1, albedo, "albedoMap");
    moonTexture(2, elevation, "elevationMap");

    function setMoon(color: HTMLImageElement, relief: HTMLImageElement) {
      for (const [slot, source] of [color, relief].entries()) {
        gl.activeTexture(gl.TEXTURE1 + slot);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        // Both maps are 1024 x 512. Mip levels keep the limb smooth on small screens.
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
      gl.uniform1f(loc("mapsReady"), 1);
    }

    function draw(frame: SkyFrame, elapsed: number, arc = 1) {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(res, w, h);
      gl.uniform2f(sun, frame.sunX, .252 + arc * (frame.sunY - .252));
      gl.uniform2f(moon, frame.moonX, .252 + arc * (frame.moonY - .252));
      gl.uniform1f(time, elapsed);
      gl.uniform1f(day, frame.day);
      gl.uniform1f(clouds, frame.cover);
      gl.uniform3fv(light, lunarLight(frame.phase));
      gl.uniform2fv(spin, domeRotation(frame.drift));
      gl.uniform1f(radius, moonRadius(w, h));
      gl.uniform1f(mist, frame.mist);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return { draw, dispose, setMoon };
  } catch (error) {
    dispose();
    throw error;
  }
}
