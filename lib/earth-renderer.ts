import { screenProgram, screenTriangle } from "./screen-pass";
import type { Axes, Vector } from "./sky-globe";

export type EarthFrame = {
  nightMap: boolean; axes: Axes; sun: Vector; width: number; height: number; radius: number;
};

const fragment = `
precision highp float;
uniform vec2 size;
uniform float radius, nightMode;
uniform vec3 east, north, front, sunlight;
uniform sampler2D surface, lights, clouds;

const float pi = 3.14159265;

// Sample the repeat-wrapped map in two longitude domains. A 1-to-0
// discontinuity inside a 2x2 GPU quad otherwise selects a very blurry
// mip at the date line, showing up as a dashed seam on the Pacific.
vec3 sampleMap(sampler2D image, vec2 uv) {
  vec2 across = vec2(fract(uv.x + .5) + .5, uv.y);
  vec3 a = texture2D(image, uv).rgb;
  vec3 b = texture2D(image, across).rgb;
  return abs(uv.x - .5) > .42 ? b : a;
}

// Both maps use the same projection to keep the pins fixed during a switch.
float ocean(vec3 ground) {
  return smoothstep(.004, .058, ground.b - ground.g + .018 * (ground.b - ground.r));
}
vec3 nightChart(vec2 uv, vec3 ground, vec3 night, float z, float sun) {
  vec2 delta = vec2(.16 / radius, .31 / radius);
  float ocean0 = ocean(ground);
  float l = ocean(sampleMap(surface, uv - vec2(delta.x, 0.)));
  float r = ocean(sampleMap(surface, uv + vec2(delta.x, 0.)));
  float u = ocean(sampleMap(surface, uv + vec2(0., delta.y)));
  float d = ocean(sampleMap(surface, uv - vec2(0., delta.y)));
  float coast = clamp(max(abs(l-r),abs(u-d)), .0, 1.);
  float glow = pow(max(0., night.r - .62 * night.b), .62);
  vec3 land = vec3(.088,.183,.285) + ground.g * vec3(.05,.10,.12);
  vec3 seas = vec3(.011,.04,.112) + ground.b * vec3(.008,.045,.105);
  vec3 atlas = mix(land, seas, ocean0);
  vec2 grid = abs(fract(uv*vec2(24.,12.) + .5)-.5);
  float graticule = 1. - smoothstep(.001, .011, min(grid.x, grid.y));
  atlas *= .79 + .21 * max(.0,sun);
  atlas += vec3(.055,.11,.17) * graticule * z;
  atlas += vec3(.14,.32,.38) * coast;
  atlas += vec3(1.,.695,.314) * glow * 2.09;
  float edge = pow(1.-z,2.4);
  atlas = mix(atlas, vec3(.23,.51,.86), edge * .82);
  return atlas + pow(edge, 4.) * vec3(.4,.48,.55);
}

void main() {
  vec2 p = (gl_FragCoord.xy - size * .5) / radius;
  float r = length(p);
  if (r > 1.19) { gl_FragColor = vec4(0.); return; }
  float z = sqrt(max(0., 1. - r*r));
  vec3 n = normalize(p.x * east + p.y * north + z * front);
  float sun = dot(n, sunlight);
  float day = smoothstep(-.14, .12, sun);
  float edge = 1. - z;
  float haze = exp(-max(0., r - 1.) * 25.);
  vec3 air = mix(vec3(.19,.48,1.), vec3(.42,.79,1.), day);
  vec4 halo = vec4(air, (.32 + .33 * day) * haze * (1. - smoothstep(1.08, 1.19, r)));
  if (r > 1. + 1. / radius) { gl_FragColor = halo; return; }

  // The top row of the equirectangular source is the North Pole.
  vec2 uv = vec2(.5 + atan(n.x, n.z) / (2. * pi), acos(clamp(n.y, -1., 1.)) / pi);
  vec3 ground = sampleMap(surface, uv);
  vec3 night = sampleMap(lights, uv);
  float cover = sampleMap(clouds, uv).r;
  float water = smoothstep(.0, .065, ground.b - ground.g);
  float lit = sqrt(max(0., sun));
  vec3 land = pow(ground, vec3(.82)) * vec3(1.06, 1.14, 1.19);
  vec3 sea = ground * vec3(.7, 1.08, 1.18) + vec3(.012,.134,.28);
  vec3 noon = mix(land, sea, water);
  float shine = pow(max(0., dot(reflect(-sunlight, n), front)), 32.);
  noon += vec3(1.,.88,.65) * shine * water * .47;
  noon = mix(noon, vec3(.99,.99,1.), smoothstep(.045,.96,cover) * .89);
  noon *= mix(vec3(.46,.44,.52), vec3(1.07), lit);

  float lamps = pow(max(0., night.r - .72 * night.b), .71);
  vec3 dark = vec3(.009,.039,.10) + ground * vec3(.17,.27,.40) + night.b * vec3(.085,.134,.29);
  dark += vec3(.085,.14,.23) * cover;
  dark += vec3(1.,.71,.36) * lamps * 1.93;
  vec3 color = mix(dark, noon, day);
  float dawn = 1. - smoothstep(.0,.22,abs(sun));
  color += vec3(.19,.068,.017) * dawn * (.38 + .62 * cover);
  color = mix(color, air, edge*edge * (.38 + .29 * day));
  color += vec3(.32,.48,.54) * pow(edge, 8.) * (.6 + .4 * day);
  if (nightMode > .5) {
    color = nightChart(uv, ground, night, z, sun);
    halo = vec4(.13,.38,.86,halo.a * .77);
  }
  float transition = smoothstep(-.78,.78,(r - 1.) * radius);
  gl_FragColor = mix(vec4(color, 1.), halo, transition);
}
`;

export function earthRenderer(gl: WebGLRenderingContext, images: HTMLImageElement[]) {
  const buffer = gl.createBuffer();
  const textures: WebGLTexture[] = [];
  let program: WebGLProgram | null = null;
  function dispose() {
    gl.deleteBuffer(buffer);
    textures.forEach(texture => gl.deleteTexture(texture));
    gl.useProgram(null);
    gl.deleteProgram(program);
  }

  try {
    if (!buffer || gl.getParameter(gl.MAX_TEXTURE_SIZE) < images[0].width) {
      throw new Error("Earth textures unsupported");
    }
    screenTriangle(gl, buffer);
    const pass = program = screenProgram(gl, fragment);
    gl.useProgram(pass);
    const loc = (name: string) => gl.getUniformLocation(pass, name);
    const east = loc("east"), north = loc("north"), front = loc("front");
    const mode = loc("nightMode");
    const light = loc("sunlight"), size = loc("size"), radius = loc("radius");

    ["surface", "lights", "clouds"].forEach((name, index) => {
      const texture = gl.createTexture();
      if (!texture) throw new Error("Earth texture unavailable");
      textures.push(texture);
      gl.activeTexture(gl.TEXTURE0 + index);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, images[index]);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1i(loc(name), index);
    });
    if (gl.getError() !== gl.NO_ERROR) throw new Error("Earth upload failed");

    function draw(frame: EarthFrame) {
      const { width, height, axes } = frame;
      const scale = Math.min(devicePixelRatio, 2, 1100 / Math.max(width, height));
      const w = Math.round(width * scale), h = Math.round(height * scale);
      if (gl.canvas.width !== w) gl.canvas.width = w;
      if (gl.canvas.height !== h) gl.canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(size, w, h);
      gl.uniform1f(mode, frame.nightMap ? 1 : 0);
      gl.uniform1f(radius, frame.radius * scale);
      gl.uniform3fv(east, axes.east);
      gl.uniform3fv(north, axes.north);
      gl.uniform3fv(front, axes.front);
      gl.uniform3fv(light, frame.sun);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return { draw, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
