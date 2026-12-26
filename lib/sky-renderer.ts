import { cloudFragment } from "./sky-clouds";
import { cloudDimensions, domeRotation, lunarLight, moonRadius, type ViewOffset } from "./sky-depth";
import { meteorAt } from "./sky-meteor";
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
  const buffer = gl.createBuffer();
  const framebuffer = gl.createFramebuffer();
  const textures: WebGLTexture[] = [];
  const programs: WebGLProgram[] = [];

  function dispose() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteBuffer(buffer);
    textures.forEach(t => gl.deleteTexture(t));
    gl.useProgram(null);
    programs.forEach(p => gl.deleteProgram(p));
  }

  function attach(program: WebGLProgram, kind: number, source: string) {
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

  function pass(source: string) {
    const program = gl.createProgram();
    if (!program) throw new Error("WebGL program unavailable");
    programs.push(program);
    attach(program, gl.VERTEX_SHADER, vertex);
    attach(program, gl.FRAGMENT_SHADER, source);
    gl.bindAttribLocation(program, 0, "position");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Sky shader link failed");
    }
    gl.useProgram(program);
    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.uniform1i(loc("noiseMap"), 0);
    return {
      program, loc,
      res: loc("res"), time: loc("time"), sun: loc("sun"), moon: loc("moon"),
      day: loc("day"), cover: loc("clouds"), light: loc("lunarLight"),
      spin: loc("spin"), eye: loc("eye"),
    };
  }

  function texture(slot: number, size = 1, bytes: Uint8Array | null = null) {
    const map = gl.createTexture();
    if (!map) throw new Error("Texture unavailable");
    textures.push(map);
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const mode = slot === 0 ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    return map;
  }

  try {
    if (!buffer || !framebuffer) throw new Error("WebGL allocation failed");
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const cloud = pass(cloudFragment);
    const sky = pass(fragment);
    const radius = sky.loc("lunarRadius"), mist = sky.loc("mist");
    const track = sky.loc("meteorTrack"), glow = sky.loc("meteorGlow");
    gl.uniform1i(sky.loc("albedoMap"), 1);
    gl.uniform1i(sky.loc("elevationMap"), 2);
    gl.uniform1i(sky.loc("cloudLayer"), 3);
    gl.uniform1i(sky.loc("stellarMap"), 4);
    const catalogueReady = sky.loc("catalogueReady");

    texture(0, 256, makeNoise());
    texture(1);
    texture(2);
    const vapor = texture(3);
    texture(4);
    let cw = 0, ch = 0;

    function setStars(map: HTMLCanvasElement | null) {
      gl.useProgram(sky.program);
      if (map) {
        gl.activeTexture(gl.TEXTURE4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map);
      }
      gl.uniform1f(catalogueReady, map ? 1 : 0);
    }

    function setMoon(color: HTMLImageElement, relief: HTMLImageElement) {
      gl.useProgram(sky.program);
      for (const [slot, source] of [color, relief].entries()) {
        gl.activeTexture(gl.TEXTURE1 + slot);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        // Both maps are 1024 x 512. Mip levels keep the limb smooth on small screens.
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
      gl.uniform1f(sky.loc("mapsReady"), 1);
    }

    function draw(frame: SkyFrame, elapsed: number, arc = 1, view: ViewOffset = [0,0], nightSeconds = 0) {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      if (!w || !h) return;
      const [width, height] = cloudDimensions(w, h);
      const light = lunarLight(frame.phase), rotation = domeRotation(frame.drift);
      const moonY = .252 + arc * (frame.moonY - .252);

      function prepare(layer: ReturnType<typeof pass>, x: number, y: number) {
        gl.useProgram(layer.program);
        gl.viewport(0, 0, x, y);
        gl.uniform2f(layer.res, x, y);
        gl.uniform2f(layer.sun, frame.sunX, .252 + arc * (frame.sunY - .252));
        gl.uniform2f(layer.moon, frame.moonX, moonY);
        gl.uniform1f(layer.time, elapsed);
        gl.uniform1f(layer.day, frame.day);
        gl.uniform1f(layer.cover, frame.cover);
        gl.uniform3fv(layer.light, light);
        gl.uniform2fv(layer.spin, rotation);
        gl.uniform2fv(layer.eye, view);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      if (width !== cw || height !== ch) {
        gl.activeTexture(gl.TEXTURE3);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, vapor, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error("Cloud framebuffer unavailable");
        }
        cw = width;
        ch = height;
      }
      prepare(cloud, cw, ch);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      prepare(sky, w, h);
      gl.uniform1f(radius, moonRadius(w, h));
      gl.uniform1f(mist, frame.mist);
      const streak = meteorAt(nightSeconds, w / h, frame.moonX, moonY);
      if (streak) gl.uniform4f(track, streak.x, streak.y, streak.tailX, streak.tailY);
      gl.uniform2f(glow, streak?.light ?? 0, streak?.head ?? 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    return { draw, dispose, setMoon, setStars };
  } catch (error) {
    dispose();
    throw error;
  }
}
