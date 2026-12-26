"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import EarthSurface from "./EarthSurface";
import { useGlobeView } from "./useGlobeView";
import type { Place } from "./useSky";
import { cameraAxes, pinLayout, sunlight, type Coordinates } from "@/lib/sky-globe";
import type { SkyPlace } from "@/lib/sky-places";
import { clockAt, timeLabel } from "@/lib/sky-time";

type Match = { place: SkyPlace; km?: number };
type Lookup = "waiting" | "empty" | "error" | null;

function localTime(clock: Date | null, zone: string) {
  if (!clock || !zone) return null;
  try {
    const { date, minute } = clockAt(clock, zone);
    const [, month, day] = date.split("-");
    return { date, short: Number(month) + "월 " + Number(day) + "일", time: timeLabel(minute) };
  } catch {
    return null;
  }
}

function Destination({ city, clock, distance, waiting, visit }: {
  city: SkyPlace; clock: Date | null; distance?: number; waiting: boolean; visit: () => void;
}) {
  const local = useMemo(() => localTime(clock, city.zone), [clock, city.zone]);
  return <div className="destination">
    <div className="destination-info" aria-live="polite" aria-atomic="true">
      <div>
        <strong className={city.name.length > 15 ? "long-name" : undefined}>{city.name}</strong>
        <span>{city.area}{distance !== undefined && distance > 0 && " · 약 " + distance + "km"}</span>
      </div>
      {local ? <time dateTime={local.date + "T" + local.time}>
        {local.time}<span>{local.short} 현지 시각</span>
      </time> : <span>현지 시각 확인 중</span>}
    </div>
    <button type="button" tabIndex={0} className="visit" disabled={waiting} onClick={visit}>
      하늘 보기
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round"
        strokeLinejoin="round" strokeWidth="1.7"><path d="M4 12h16m-6-6 6 6-6 6" /></svg>
    </button>
  </div>;
}

export default function Globe({ current, clock, zone, onPick, nightMap }: {
  nightMap: boolean;
  current: Place; clock: Date | null; zone?: string; onPick: (city?: SkyPlace) => void;
}) {
  const scene = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [cities, setCities] = useState<SkyPlace[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [candidate, setCandidate] = useState<Match | null>(null);
  const [lookup, setLookup] = useState<Lookup>(null);
  const [surface, setSurface] = useState<"loading" | "map" | "pins">("loading");
  const origin: SkyPlace = { ...current, id: current.id ?? 0, zone: zone ?? "",
    area: current.area ?? (current.name === "안산" ? "대한민국" : "") };
  const selected = candidate?.place ?? origin;
  const { width, height } = size;
  const base = Math.min(width * .446, height * .44, 350);
  const { view, center, zoomBy, handlers } = useGlobeView(current, base, interrupt, pick);
  const radius = base * view.zoom;
  const frame = useMemo(() => ({
    nightMap, axes: cameraAxes(view), sun: sunlight(clock?.getTime() ?? 0), radius, width, height,
  }), [nightMap, view, clock, radius, width, height]);
  const pins = radius ? pinLayout(cities ?? [], selected, view, width, height, radius) : [];

  useEffect(() => {
    const panel = scene.current;
    if (!panel) return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      setSize({ width: contentRect.width, height: contentRect.height });
    });
    observer.observe(panel);
    return () => {
      observer.disconnect();
      request.current?.abort();
      request.current = null;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    fetch("/api/globe", { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Cities unavailable");
        const data = await response.json();
        if (!Array.isArray(data.cities)) throw new Error("Missing cities");
        if (active) setCities(data.cities);
      })
      .catch(() => { if (active) setCities([]); })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [retry]);

  function interrupt() {
    request.current?.abort();
    request.current = null;
    setLookup(null);
  }

  function choose(place: SkyPlace, km?: number) {
    interrupt();
    setCandidate(place.id === origin.id ? null : { place, km });
    center(place);
  }

  async function pick(point: Coordinates | null, pin?: string) {
    if (pin) {
      const label = pins.find(({ city }) => String(city.id) === pin);
      if (label) choose(label.city);
      return;
    }
    if (!point || surface !== "map") return;
    interrupt();
    setLookup("waiting");
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const query = new URLSearchParams({ lat: point.lat.toFixed(2), lng: point.lng.toFixed(2) });
      const response = await fetch("/api/globe?" + query, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error("Lookup unavailable");
      const { match } = await response.json();
      if (request.current !== controller) return;
      if (match) choose(match.place, match.km);
      else setLookup("empty");
    } catch {
      if (request.current === controller) setLookup("error");
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }

  const hint = lookup === "empty" ? "주변 220km 안에 등록된 도시가 없어요."
    : lookup === "waiting" ? "가까운 도시를 찾고 있어요."
    : lookup === "error" ? "다른 곳을 누르거나 검색을 이용해 주세요."
    : !cities ? "도시를 불러오고 있어요."
    : !cities.length ? <>도시를 불러오지 못했어요. <button onClick={() => {
        setCities(null);
        setRetry(n => n + 1);
      }}>다시 시도</button></>
    : surface === "loading" ? "지도를 불러오는 동안 도시 이름을 눌러 보세요."
    : surface === "pins" ? "지도가 보이지 않으면 도시 이름을 눌러 보세요."
    : "지구본을 돌려 도시나 원하는 곳을 눌러 보세요.";

  return <>
    {/* Explicit tab stops keep buttons reachable with Tab on mobile WebKit. */}
    <div ref={scene} className="earth-scene" role="group" aria-label="지구본 돌리기"
      tabIndex={0} aria-describedby="globe-keys" {...handlers}
      onWheel={event => {
        if (!event.ctrlKey && !event.metaKey && event.deltaY) zoomBy(Math.exp(-Math.sign(event.deltaY) * .09));
      }}>
      <span className="sr-only" id="globe-keys">방향키로 돌리고 더하기와 빼기 키로 확대하거나 축소하세요. 탭 키로 도시를 선택할 수 있어요.</span>
      <EarthSurface frame={frame} onSurface={setSurface} />
      {pins.map(({ city, x, y, pointX, pointY, width: w }) =>
        <button type="button" tabIndex={0} key={city.id} className="city-pin" data-id={city.id}
          style={{ left: x, top: y, width: w }} aria-pressed={city.id === selected.id}
          onClick={event => { if (event.detail === 0) choose(city); }}>
          <i style={{ left: pointX - x + w/2, top: pointY - y + 22 }} />
          <span style={{ top: y > pointY ? 17 : 3 }}>{city.name}</span>
        </button>)}
    </div>

    <div className="earth-controls">
      <div className="earth-zoom">
        <button type="button" tabIndex={0} aria-label="축소" disabled={view.zoom <= 1} onClick={() => zoomBy(1/1.5)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="1.7"><path d="M5 12h14"/></svg>
        </button>
        <button type="button" tabIndex={0} aria-label="선택한 도시로 돌아가기" onClick={() => {
          interrupt();
          center(selected, true);
        }}>
          <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="1.65">
            <circle cx="12" cy="12" r="7.2" /><circle cx="12" cy="12" r="2.3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
          </svg>
        </button>
        <button type="button" tabIndex={0} aria-label="확대" disabled={view.zoom >= 5} onClick={() => zoomBy(1.5)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="1.7"><path d="M5 12h14M12 5v14"/></svg>
        </button>
      </div>
      <div className="earth-hint" role="status">{hint}</div>
      <Destination city={selected} clock={clock} distance={candidate?.km} waiting={lookup === "waiting"}
        visit={() => onPick(candidate?.place)} />
    </div>
  </>;
}
