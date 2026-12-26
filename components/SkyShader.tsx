"use client";

import { useEffect, useMemo, useRef, type CSSProperties, type RefObject } from "react";
import { easeView, fallbackMoon, type ViewOffset } from "@/lib/sky-depth";
import { advanceNight } from "@/lib/sky-meteor";
import { skyRenderer, type SkyFrame } from "@/lib/sky-renderer";

type Driver = ReturnType<typeof skyRenderer>;
type MoonMaps = [HTMLImageElement, HTMLImageElement];

async function decodeMoonMap(file: string) {
  const image = new Image();
  image.src = "/moon/" + file;
  await image.decode();
  return image;
}

export default function SkyShader({ frame, viewpoint }: {
  frame: SkyFrame;
  viewpoint: RefObject<ViewOffset>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(frame);
  const refresh = useRef<(() => void) | null>(null);
  useEffect(() => {
    latest.current = frame;
    refresh.current?.();
  }, [frame]);

  useEffect(() => {
    const view = canvas.current;
    if (!view) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let driver: Driver | undefined;
    let maps: MoonMaps | undefined, loadingMaps = false, closed = false;
    let raf = 0, previous = 0, elapsed = 0, nightSeconds = 0;
    let dirty = true, arc = 1;
    const minStep = 1000 / 20;
    const eye: ViewOffset = [0, 0];

    function fallback() {
      pause();
      driver?.dispose();
      driver = undefined;
      view!.dataset.ready = "false";
    }

    function draw(now: number) {
      raf = 0;
      if (!driver || document.hidden) return;
      // A preference change can reach this frame before the change event.
      // Draw one still sky even if the frame limiter would skip it.
      const reduced = motion.matches;
      if (dirty || reduced || now - previous >= minStep - 1) {
        const dt = previous ? Math.min(now - previous, 250) : 0;
        if (!reduced) elapsed += dt / 1000;
        nightSeconds = advanceNight(nightSeconds, dt / 1000, latest.current, reduced);
        previous = now;
        eye[0] = easeView(eye[0], viewpoint.current[0], dt, reduced);
        eye[1] = easeView(eye[1], viewpoint.current[1], dt, reduced);
        try {
          driver.draw(latest.current, elapsed, arc, eye, nightSeconds);
        } catch {
          fallback();
          return;
        }
        if (view!.dataset.ready !== "true") view!.dataset.ready = "true";
        dirty = false;
      }
      if (!reduced) raf = requestAnimationFrame(draw);
    }

    function repaint() {
      dirty = true;
      if (driver && !document.hidden && !raf) raf = requestAnimationFrame(draw);
    }

    function measure() {
      if (!view) return;
      const { clientWidth: w, clientHeight: h } = view;
      if (!w || !h) return;
      arc = Number.parseFloat(getComputedStyle(view).getPropertyValue("--arc")) || 1;
      // Limit fragment work on high-density screens, including desktop Retina displays.
      const factor = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(980000 / (w * h)));
      const width = Math.max(1, Math.round(w * factor)), height = Math.max(1, Math.round(h * factor));
      if (view.width !== width) view.width = width;
      if (view.height !== height) view.height = height;
      repaint();
    }

    function pause() {
      cancelAnimationFrame(raf);
      raf = 0;
      previous = 0;
    }
    function visibility() {
      if (document.hidden) pause();
      else measure();
    }
    function lost(event: Event) {
      event.preventDefault();
      pause();
      driver = undefined;
      view!.dataset.ready = "false";
    }
    function restoreMoon() {
      if (maps) {
        driver?.setMoon(...maps);
        return;
      }
      if (loadingMaps) return;
      loadingMaps = true;
      Promise.all([decodeMoonMap("lroc_color_poles_1k.jpg"), decodeMoonMap("ldem_3_8bit.jpg")])
        .then(images => {
          if (closed) return;
          maps = images;
          driver?.setMoon(...images);
          repaint();
        })
        .catch(() => { /* The procedural sphere still follows the lunar phase. */ })
        .finally(() => { loadingMaps = false; });
    }
    function start() {
      try {
        const gl = view!.getContext("webgl", {
          alpha: false, depth: false, stencil: false, antialias: false,
          powerPreference: "low-power",
        });
        if (!gl) return;
        driver = skyRenderer(gl);
        restoreMoon();
        measure();
      } catch {
        // The CSS sky is always mounted, including on devices without WebGL.
        fallback();
      }
    }

    refresh.current = repaint;
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    view.addEventListener("webglcontextlost", lost);
    view.addEventListener("webglcontextrestored", start);
    document.addEventListener("visibilitychange", visibility);
    motion.addEventListener("change", repaint);
    start();

    return () => {
      closed = true;
      refresh.current = null;
      pause();
      observer.disconnect();
      driver?.dispose();
      view.removeEventListener("webglcontextlost", lost);
      view.removeEventListener("webglcontextrestored", start);
      document.removeEventListener("visibilitychange", visibility);
      motion.removeEventListener("change", repaint);
    };
  }, [viewpoint]);

  const position = (x: number, y: number, opacity: number): CSSProperties => ({
    left: x * 100 + "%", opacity, ["--altitude" as string]: (y - .252) * 100 + "%",
  });
  const moon = useMemo(() => {
    const { outline, visibility } = fallbackMoon(frame.phase);
    const points = outline.map(([x, y]) => x.toFixed(2) + "% " + y.toFixed(2) + "%");
    return { clipPath: "polygon(" + points.join(", ") + ")", visibility };
  }, [frame.phase]);
  const glow = Math.max(0, 1 - Math.abs(frame.sunY - .252) * 9) * Math.min(1, 4 * frame.day);
  return (
    <div className="horizon" aria-hidden="true">
      <div className="light-sky" style={{ opacity: frame.day }} />
      <div className="dusk" style={{ opacity: glow }} />
      <div className="orb solar" style={position(frame.sunX, frame.sunY, Math.min(1, 2 * frame.day))} />
      <div className="orb lunar" style={{
        ...position(frame.moonX, frame.moonY, (1 - frame.day) * moon.visibility),
        clipPath: moon.clipPath,
      }} />
      <div className="hills" />
      <canvas ref={canvas} />
    </div>
  );
}
