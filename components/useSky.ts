"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SkyPlace } from "@/lib/sky-places";
import { clockAt, type SkyData } from "@/lib/sky-time";

export type Place = Pick<SkyPlace, "lat" | "lng" | "name"> & Partial<Pick<SkyPlace, "id" | "zone" | "area">>;
type Reading = { place: Place; data: SkyData | null; stale: boolean };

const ansan: Place = { id: 8393792, lat: 37.32, lng: 126.83, name: "안산" };
const tenMinutes = 600_000;
const fallbackZone = "Asia/Seoul";

export function useSky(initial?: SkyPlace) {
  const [place, setPlace] = useState<Place>(initial && initial.id !== ansan.id ? initial : ansan);
  const [reading, setReading] = useState<Reading | null>(null);
  // Keep only the last successful custom zone in memory for offline retries.
  const [lastZone, setLastZone] = useState<{ place: Place; zone: string } | null>(null);
  const [clock, setClock] = useState<Date | null>(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  const locationRequest = useRef({ id: 0 });

  const samePlace = reading?.place === place;
  const data = samePlace ? reading?.data ?? null : null;
  const cached = lastZone?.place.lat === place.lat && lastZone.place.lng === place.lng ? lastZone.zone : null;
  const knownZone = place.zone ?? data?.zone ?? (place === ansan ? fallbackZone : cached);
  const zone = knownZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const local = useMemo(() => {
    if (!clock) return { date: "", minute: 720 };
    return clockAt(clock, zone);
  }, [clock, zone]);

  useEffect(() => {
    const requests = locationRequest.current;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      clearTimeout(timer);
      if (document.hidden) return;
      const next = new Date();
      setClock(next);
      timer = setTimeout(tick, 60_050 - next.getTime() % 60_000);
    }
    timer = setTimeout(tick, 0);
    document.addEventListener("visibilitychange", tick);
    return () => {
      document.removeEventListener("visibilitychange", tick);
      clearTimeout(timer);
      requests.id++;
    };
  }, []);

  const calendarDay = local.date;
  useEffect(() => {
    if (!calendarDay) return;
    let pending: AbortController | undefined;
    let lastStart = 0;
    let call: ReturnType<typeof setTimeout> | undefined;
    let active = true;

    async function refresh() {
      if (pending || document.hidden || !active) return;
      lastStart = Date.now();
      const controller = new AbortController();
      pending = controller;
      const timeout = setTimeout(() => controller.abort(), 9_000);
      try {
        const params = new URLSearchParams({ lat: String(place.lat), lng: String(place.lng) });
        const response = await fetch("/api/sky?" + params, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Weather unavailable");
        const value: SkyData = await response.json();
        const polar = value.polar === "day" || value.polar === "night";
        const pair = value.sunrise && value.sunset && Number.isFinite(Date.parse(value.sunrise))
          && Number.isFinite(Date.parse(value.sunset));
        if (!value.zone || !value.date || (!polar && !pair) || !Array.isArray(value.hours)) {
          throw new Error("Incomplete sky report");
        }
        const today = clockAt(new Date(), value.zone).date;
        if (!active) return;
        if (place !== ansan && !place.id) setLastZone({ place, zone: value.zone });
        setReading({ place, data: value, stale: today !== value.date });
      } catch {
        if (active) {
          setReading(previous => ({
            place, data: previous?.place === place ? previous.data : null, stale: true,
          }));
        }
      } finally {
        clearTimeout(timeout);
        pending = undefined;
        if (active) call = setTimeout(refresh, tenMinutes);
      }
    }

    function visibility() {
      if (document.hidden || pending) return;
      clearTimeout(call);
      if (Date.now() - lastStart >= tenMinutes) void refresh();
      else call = setTimeout(refresh, Math.max(1, tenMinutes - Date.now() + lastStart));
    }
    document.addEventListener("visibilitychange", visibility);
    void refresh();
    return () => {
      active = false;
      clearTimeout(call);
      pending?.abort();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [place, version, calendarDay]);

  function locate(onSuccess: () => void) {
    if (!navigator.geolocation) {
      setNotice("이 브라우저에서는 현재 위치를 확인할 수 없어요.");
      return;
    }
    const id = ++locationRequest.current.id;
    setLocating(true);
    setNotice("");
    navigator.geolocation.getCurrentPosition(position => {
      if (id !== locationRequest.current.id) return;
      onSuccess();
      setPlace({
        lat: +position.coords.latitude.toFixed(2),
        lng: +position.coords.longitude.toFixed(2),
        name: "현재 위치",
      });
      setNotice("현재 위치로 바꿨어요.");
      setLocating(false);
    }, () => {
      if (id !== locationRequest.current.id) return;
      setNotice("위치를 확인할 수 없어 기존 하늘을 유지했어요.");
      setLocating(false);
    }, { timeout: 8000, maximumAge: tenMinutes, enableHighAccuracy: false });
  }

  // A late GPS callback must never replace a subsequent city selection.
  function cancelLocate() {
    locationRequest.current.id++;
    setLocating(false);
  }

  function selectPlace(next?: SkyPlace) {
    cancelLocate();
    setNotice("");
    if (!next || next.id === ansan.id) {
      setPlace(ansan);
      return;
    }
    try {
      // Older browsers can be missing newly created IANA zones.
      clockAt(new Date(), next.zone);
      setPlace(next);
    } catch {
      setPlace({ ...next, zone: undefined });
    }
  }

  const times = useMemo(() => {
    const minute = (value?: string | null) => value && data
      ? clockAt(new Date(value), zone).minute : null;
    return {
      sunrise: minute(data?.sunrise) ?? 360, sunset: minute(data?.sunset) ?? 1080,
      moonrise: minute(data?.moonrise), moonset: minute(data?.moonset),
    };
  }, [data, zone]);

  return {
    name: place.name, place, clock, zone, deviceZone: !knownZone, data, times, local, locating, notice, locate,
    selectPlace, cancelLocate, isDefault: place === ansan, isDevice: place !== ansan && !place.id,
    retry: () => setVersion(value => value + 1),
    state: !samePlace ? "pending" : !data ? "example" :
      reading?.stale || data.date !== calendarDay ? "stale" : "ready",
  };
}
