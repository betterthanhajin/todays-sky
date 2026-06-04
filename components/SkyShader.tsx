"use client";

import { useEffect, useRef } from "react";

type SkyShaderProps = {
  /** 0 = 깊은 밤, ~0.3 = 노을, 1 = 낮 */
  day?: number;
  /** 오로라 세기 0~1 */
  aurora?: number;
  /** 흐림(구름양) 0~1 — 날씨 cloud_cover/100 */
  cloud?: number;
  className?: string;
};

const VERT = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2  u_res;
uniform float u_time;
uniform float u_day;
uniform float u_aurora;
uniform float u_cloud;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  float a = hash(i),                  b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
  return v;
}

void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / u_res.y;
  float day = u_day;

  // 1) 노을 그라데이션
  vec3 topNight = vec3(0.02, 0.03, 0.10);
  vec3 topDay   = vec3(0.20, 0.45, 0.78);
  vec3 botNight = vec3(0.10, 0.05, 0.16);
  vec3 botDusk  = vec3(0.95, 0.45, 0.22);
  vec3 top = mix(topNight, topDay, smoothstep(0.35, 1.0, day));
  vec3 bot = mix(botNight, botDusk,
    smoothstep(0.0, 0.55, day) * smoothstep(1.0, 0.55, day) * 2.0 + smoothstep(0.55, 1.0, day));
  vec3 col = mix(bot, top, smoothstep(0.0, 0.85, uv.y));

  // 2) fbm 오로라 (흐릴수록 약해짐)
  vec2 au = vec2(uv.x * aspect * 2.0, uv.y * 2.5);
  float warp = fbm(au + vec2(u_time * 0.06, u_time * 0.03));
  float curtain = fbm(vec2(uv.x * aspect * 3.0 + warp * 1.6, uv.y * 4.5 - u_time * 0.12));
  float band = smoothstep(0.32, 0.62, uv.y) * smoothstep(0.95, 0.62, uv.y);
  float a = pow(curtain, 2.0) * band * u_aurora * (1.0 - smoothstep(0.55, 1.0, day)) * (1.0 - u_cloud * 0.8);
  vec3 auroraCol = mix(vec3(0.10, 0.95, 0.55), vec3(0.55, 0.30, 1.0), curtain);
  col += auroraCol * a * 1.3;

  // 3) 별빛 (흐릴수록 가려짐)
  vec2 g = uv * vec2(aspect, 1.0) * 130.0;
  float s = hash(floor(g));
  float isStar = step(0.982, s);
  vec2 cp = fract(g) - 0.5;
  float pt = 1.0 - smoothstep(0.0, 0.14, length(cp));
  float tw = 0.5 + 0.5 * sin(u_time * 3.0 + s * 40.0);
  float star = isStar * pt * tw * smoothstep(0.25, 0.85, uv.y) * (1.0 - smoothstep(0.3, 0.75, day)) * (1.0 - u_cloud * 0.9);
  col += vec3(0.85, 0.92, 1.0) * star;

  // 4) 구름 / 흐림 — 별·오로라 위에 덮는다
  float cl = fbm(vec2(uv.x * aspect * 2.2 + u_time * 0.025, uv.y * 1.8 + u_time * 0.012));
  float clMask = smoothstep(0.45, 0.8, cl) * u_cloud;
  vec3 cloudCol = mix(vec3(0.42, 0.43, 0.50), vec3(0.82, 0.80, 0.78), smoothstep(0.0, 0.7, day));
  col = mix(col, cloudCol, clMask * 0.9);

  // 흐린 날엔 전체 채도를 살짝 죽인다
  float gray = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(gray), u_cloud * 0.35);

  gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export default function SkyShader({ day = 0.25, aurora = 0.7, cloud = 0, className }: SkyShaderProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // 매 프레임 최신 props를 읽기 위한 ref (effect 재실행 없이 값만 갱신)
  const propsRef = useRef({ day, aurora, cloud });
  propsRef.current = { day, aurora, cloud };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = (canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) {
      console.warn("WebGL을 사용할 수 없는 환경입니다.");
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;

    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const pLoc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(pLoc);
    gl.vertexAttribPointer(pLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uDay = gl.getUniformLocation(prog, "u_day");
    const uAur = gl.getUniformLocation(prog, "u_aurora");
    const uCloud = gl.getUniformLocation(prog, "u_cloud");

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    const start = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform1f(uDay, propsRef.current.day);
      gl.uniform1f(uAur, propsRef.current.aurora);
      gl.uniform1f(uCloud, propsRef.current.cloud);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // cleanup — HMR/언마운트 시 루프 중첩과 메모리 누수 방지
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, []); // 셋업은 한 번만. day/aurora/cloud 는 propsRef 로 매 프레임 반영

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ display: "block", width: "100%", height: "100%" }}
    />
  );
}