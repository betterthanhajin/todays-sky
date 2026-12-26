"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import catalogue from "@/lib/sky-catalogue.json";
import { moonRadius, skyDimensions } from "@/lib/sky-depth";
import { guideLayout, projectStars, starVisibility, type Box, type Observer } from "@/lib/sky-stars";
import { paintStars } from "@/lib/sky-starlight";
import type { SkyFrame } from "@/lib/sky-renderer";

type Layout = { width: number; height: number; arc: number; density: number; avoid: Box[] };

function Guides({ layout, frame, stars }: {
  layout: Layout; frame: SkyFrame; stars: ReturnType<typeof projectStars>;
}) {
  const { width, height, arc } = layout;
  const radius = moonRadius(width, height) * height;
  const moon = {
    x: width * frame.moonX - radius,
    y: height * (.748 - arc * (frame.moonY - .252)) - radius,
    width: radius * 2, height: radius * 2,
  };
  const figures = guideLayout(catalogue.figures, stars, { width, height, avoid: [...layout.avoid, moon] });
  if (!figures.length) return null;
  return (
    <svg className="sky-guide" viewBox={`0 0 ${width} ${height}`}
      role="img" aria-label={figures.map(g => g.name).join(", ")}
      style={{ opacity: starVisibility(frame.day) }}>
      {figures.map(({ id, edges, name, label, fontSize }) => {
        const lines = edges.map(([a,b]) => {
          const dx = b.x - a.x, dy = b.y - a.y;
          const trim = Math.min(.28, 3 / Math.hypot(dx, dy));
          return `M${a.x + dx * trim} ${a.y + dy * trim}L${b.x - dx * trim} ${b.y - dy * trim}`;
        });
        return <g key={id}>
          <path d={lines.join("")} />
          {[...new Set(edges.flat())].map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="1.3" />)}
          <text x={label.x + label.width / 2} y={label.y + label.height / 2}
            fontSize={fontSize} textAnchor="middle" dominantBaseline="central">{name}</text>
        </g>;
      })}
    </svg>
  );
}

export default function StarChart({ observer, frame, enabled, onMap }: {
  observer: Observer | null; frame: SkyFrame; enabled: boolean;
  onMap: (canvas: HTMLCanvasElement | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  useEffect(() => {
    const view = canvas.current!;
    const sky = view.closest("main")!;
    const elements = ["header", ".reading", ".controls"].map(s => sky.querySelector(s)!);
    function measure() {
      const { left, top, width, height } = view.getBoundingClientRect();
      if (!width || !height) return;
      const avoid = elements.map(element => {
        const r = element.getBoundingClientRect();
        return { x: r.left - left, y: r.top - top, width: r.width, height: r.height };
      });
      const arc = Number.parseFloat(getComputedStyle(view).getPropertyValue("--arc")) || 1;
      setLayout({ width, height, arc, density: window.devicePixelRatio, avoid });
    }
    const resize = new ResizeObserver(measure);
    [view, ...elements].forEach(element => resize.observe(element));
    window.addEventListener("resize", measure);
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const opacity = starVisibility(frame.day);
  const night = opacity > 0;
  const stars = useMemo(() => layout && observer && night
    ? projectStars(catalogue.stars, observer, layout) : null, [layout, observer, night]);
  useLayoutEffect(() => {
    const atlas = canvas.current!;
    if (!layout || !stars) {
      onMap(null);
      return;
    }
    const { width, height } = skyDimensions(layout.width, layout.height, layout.density);
    if (atlas.width !== width) atlas.width = width;
    if (atlas.height !== height) atlas.height = height;
    const painted = paintStars(atlas, stars, layout, layout.avoid);
    onMap(painted ? atlas : null);
  }, [stars, layout, onMap]);

  // This same texture stays behind the opaque WebGL canvas. If graphics
  // are unavailable or the context is lost, the CSS sky keeps its stars.
  return <>
    <canvas ref={canvas} className="star-field" aria-hidden="true" style={{ opacity: stars ? opacity : 0 }} />
    {enabled && stars && layout && <Guides layout={layout} frame={frame} stars={stars} />}
  </>;
}
