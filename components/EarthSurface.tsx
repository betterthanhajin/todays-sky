"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { earthRenderer, type EarthFrame } from "@/lib/earth-renderer";
import { earthFallback } from "@/lib/earth-fallback";

type Painter = ReturnType<typeof earthRenderer>;

export default function EarthSurface({ frame, onSurface }: {
  frame: EarthFrame; onSurface: (state: "map" | "pins") => void;
}) {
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
    const images = ["surface", "lights", "clouds"].map(name => {
      const image = new Image();
      image.src = "/earth/" + name + ".webp";
      return image;
    });

    function show(element: HTMLCanvasElement, driver: Painter, mode: "map" | "grid" | "globe") {
      if (closed || !layer) return;
      painter.current?.dispose();
      painter.current = driver;
      if (current.current.radius > 0) driver.draw(current.current);
      element.dataset.mode = mode;
      layer.replaceChildren(element);
      onSurface(mode === "grid" ? "pins" : "map");
    }

    function fallback() {
      if (closed) return;
      canvas.removeEventListener("webglcontextlost", fallback);
      if (layer?.firstElementChild && layer.firstElementChild !== canvas) return;
      const cpu = document.createElement("canvas");
      const surface = images[0].naturalWidth ? images[0] : undefined;
      const driver = earthFallback(cpu, surface, images[1]);
      if (driver) show(cpu, driver, surface ? "map" : "grid");
      else onSurface("pins");
    }

    // Draw a lower-resolution globe if relief is ready but the optional
    // images are slow. Don't allow a point query on an empty placeholder.
    const maps = images.map(image => image.decode());
    let delay: ReturnType<typeof setTimeout>;
    maps[0].then(() => {
      if (!closed) delay = setTimeout(fallback, 180);
    }, fallback);
    Promise.allSettled(maps).then(results => {
      clearTimeout(delay);
      if (closed) return;
      if (results.some(result => result.status === "rejected")) return fallback();
      try {
        gl = canvas.getContext("webgl", {
          alpha: true, antialias: false, depth: false, stencil: false,
          premultipliedAlpha: false, powerPreference: "low-power",
        });
        if (!gl) return fallback();
        canvas.addEventListener("webglcontextlost", fallback);
        show(canvas, earthRenderer(gl, images), "globe");
      } catch {
        fallback();
      }
    });

    return () => {
      closed = true;
      clearTimeout(delay);
      canvas.removeEventListener("webglcontextlost", fallback);
      painter.current?.dispose();
      painter.current = null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      images.forEach(image => image.removeAttribute("src"));
      layer.replaceChildren();
    };
  }, [onSurface]);

  return <div ref={host} className="earth-surface" aria-hidden="true"
    style={{ "--earth-size": 2 * frame.radius + "px" } as CSSProperties} />;
}
