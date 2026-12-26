"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cameraAxes, globePoint, panGlobe, scaleGlobe, turnAngle, type Coordinates, type GlobeView } from "@/lib/sky-globe";

type Contact = { x: number; y: number; pin?: string };
const distance = (a: Contact, b: Contact) => Math.hypot(a.x - b.x, a.y - b.y);

export function useGlobeView(start: Coordinates, baseRadius: number, interrupt: () => void,
  pick: (point: Coordinates | null, pin?: string) => void) {
  const [view, setView] = useState<GlobeView>(() => ({ lat: start.lat, lng: start.lng, zoom: 1 }));
  const camera = useRef(view);
  const frame = useRef(0);
  const contacts = useRef(new Map<number, Contact>());
  const dragged = useRef(false);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  }, []);
  useEffect(() => stop, [stop]);

  function update(next: GlobeView) {
    camera.current = next;
    setView(next);
  }

  function center(point: Coordinates, reset = false) {
    stop();
    const from = camera.current;
    const zoom = reset ? 1 : from.zoom;
    const goal = { lat: point.lat, lng: point.lng, zoom };
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return update(goal);
    const delta = turnAngle(from.lng, goal.lng);
    const started = performance.now();
    function tick(now: number) {
      const progress = Math.min(1, Math.max(0, now - started) / 450);
      if (progress === 1 || motion.matches) {
        update(goal);
        frame.current = 0;
        return;
      }
      const t = progress * progress * (3 - 2 * progress);
      update({
        lat: from.lat + (goal.lat - from.lat) * t,
        lng: from.lng + delta * t,
        zoom: from.zoom + (zoom - from.zoom) * t,
      });
      frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
  }

  function zoomBy(factor: number) {
    stop();
    interrupt();
    const current = camera.current;
    update(scaleGlobe(current, current.zoom * factor));
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    const fingers = contacts.current;
    if (event.button !== 0 || fingers.size >= 2 || !baseRadius) return;
    stop();
    interrupt();
    dragged.current = fingers.size > 0;
    const pin = (event.target as Element).closest<HTMLElement>(".city-pin")?.dataset.id;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, pin });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const fingers = contacts.current, previous = fingers.get(event.pointerId);
    if (!previous) return;
    const point = { x: event.clientX, y: event.clientY };
    if (!dragged.current && distance(previous, point) < 6) return;
    dragged.current = true;
    const other = [...fingers.values()].find(finger => finger !== previous);
    const current = camera.current;
    const dx = point.x - previous.x, dy = point.y - previous.y;
    const radius = baseRadius * current.zoom;
    let next = panGlobe(current, dx / fingers.size, dy / fingers.size, radius);
    if (other) {
      const ratio = Math.max(12, distance(point, other)) / Math.max(12, distance(previous, other));
      next = scaleGlobe(next, current.zoom * ratio);
    }
    fingers.set(event.pointerId, point);
    update(next);
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    const fingers = contacts.current, start = fingers.get(event.pointerId);
    if (!start) return;
    fingers.delete(event.pointerId);
    if (event.type !== "pointerup" || dragged.current || fingers.size) return;
    const { clientX: x, clientY: y } = event;
    if (distance(start, { x, y }) >= 6) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const current = camera.current, radius = baseRadius * current.zoom;
    const point = globePoint(cameraAxes(current),
      (x - rect.left - rect.width / 2) / radius,
      (y - rect.top - rect.height / 2) / radius);
    if (start.pin || point) pick(point, start.pin);
  }

  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = baseRadius * .29;
    const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    if (dx || dy) {
      stop();
      interrupt();
      const current = camera.current;
      update(panGlobe(current, dx, dy, baseRadius * current.zoom));
    } else if (event.key === "+" || event.key === "=") zoomBy(1.5);
    else if (event.key === "-") zoomBy(1 / 1.5);
    else return;
    // A focused pin can disappear as the far hemisphere rotates away.
    // Keep keyboard control on the stable scene instead.
    event.currentTarget.focus({ preventScroll: true });
    event.preventDefault();
  }

  return {
    view, center, zoomBy,
    handlers: { onPointerDown: down, onPointerMove: move, onPointerUp: end,
      onPointerCancel: end, onLostPointerCapture: end, onKeyDown: key },
  };
}
