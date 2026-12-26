"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { earthRenderer, type EarthFrame } from "@/lib/earth-renderer";
import { earthFallback } from "@/lib/earth-fallback";

type Painter = ReturnType<typeof earthRenderer>;

export default function EarthSurface({ frame }: { frame: EarthFrame }) {
  const host = useRef<HTMLDivElement>(null);
  const painter = useRef<Painter | null>(null);
  const current = useRef(frame);

  useLayoutEffect(() => {
    current.current = frame;
    if (frame.radius > 0) painter.current?.draw(frame);
  }, [frame]);

  useEffect(() => {
    const layer = host.current;
    if (!layer) return;
    let closed = false;
    let gl: WebGLRenderingContext | null = null;
    const canvas = document.createElement("canvas");
    const maps = ["surface", "lights", "clouds"].map(name => {
      const image = new Image();
      image.src = "/earth/" + name + ".webp";
      return image;
    });

    function show(element: HTMLCanvasElement, driver: Painter | null, mode: string) {
      if (!layer || closed || !driver) return;
      painter.current = driver;
      if (current.current.radius > 0) driver.draw(current.current);
      element.dataset.mode = mode;
      layer.replaceChildren(element);
    }

    function fallback() {
      if (closed) return;
      canvas.removeEventListener("webglcontextlost", fallback);
      painter.current?.dispose();
      painter.current = null;
      const cpu = document.createElement("canvas");
      const surface = maps[0].naturalWidth ? maps[0] : undefined;
      show(cpu, earthFallback(cpu, surface), surface ? "map" : "grid");
    }

    Promise.allSettled(maps.map(map => map.decode())).then(results => {
      if (closed) return;
      if (results.some(result => result.status === "rejected")) return fallback();
      try {
        gl = canvas.getContext("webgl", {
          alpha: true, antialias: false, depth: false, stencil: false,
          premultipliedAlpha: false, powerPreference: "low-power",
        });
        if (!gl) return fallback();
        canvas.addEventListener("webglcontextlost", fallback);
        show(canvas, earthRenderer(gl, maps), "globe");
      } catch {
        fallback();
      }
    });

    return () => {
      closed = true;
      canvas.removeEventListener("webglcontextlost", fallback);
      painter.current?.dispose();
      painter.current = null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      maps.forEach(image => image.removeAttribute("src"));
      layer.replaceChildren();
    };
  }, []);

  return <div ref={host} className="earth-surface" aria-hidden="true" />;
}
