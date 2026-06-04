"use client";

import { useEffect, useState } from "react";
import SkyShader from "@/components/SkyShader";
import { computeDay, dayLabel } from "@/lib/sky-time";

// 위치 권한을 거부했을 때 쓸 기본 좌표 (안산)
const FALLBACK = { lat: 37.32, lng: 126.83 };

// WMO weather code → 짧은 한글 (라벨용)
function weatherText(code: number): string {
  if (code === 0) return "맑음";
  if (code <= 3) return "구름";
  if (code <= 48) return "안개";
  if (code <= 67) return "비";
  if (code <= 77) return "눈";
  if (code <= 82) return "소나기";
  if (code <= 86) return "진눈깨비";
  return "뇌우";
}

export default function Home() {
  const [day, setDay] = useState(0.25);
  const [cloud, setCloud] = useState(0);
  const [label, setLabel] = useState("하늘 읽는 중…");

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let sun: { sunrise: Date; sunset: Date } | null = null;
    let wx = "";

    // "지금 몇 시냐" 기준으로 day 재계산 — 1분마다 불러 시간 흐름 반영
    function tick() {
      if (!sun) return;
      const d = computeDay(new Date(), sun.sunrise, sun.sunset);
      setDay(d);
      setLabel(`${dayLabel(d)}${wx ? ` · ${wx}` : ""}`);
    }

    async function loadSky(lat: number, lng: number) {
      try {
        const res = await fetch(`/api/sky?lat=${lat}&lng=${lng}`);
        const data = await res.json();
        if (!data.sunrise) throw new Error(data.error ?? "no data");
        sun = { sunrise: new Date(data.sunrise), sunset: new Date(data.sunset) };
        setCloud((data.cloud ?? 0) / 100); // 0~100 → 0~1
        wx = weatherText(data.weatherCode ?? 0);
        tick();
        timer = setInterval(tick, 60_000);
      } catch {
        setLabel("기본 하늘");
      }
    }

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => loadSky(pos.coords.latitude, pos.coords.longitude),
        () => loadSky(FALLBACK.lat, FALLBACK.lng), // 거부/실패 시 fallback
        { timeout: 8000 }
      );
    } else {
      loadSky(FALLBACK.lat, FALLBACK.lng);
    }

    return () => clearInterval(timer);
  }, []);

  return (
    <main style={{ position: "relative", width: "100vw", height: "100dvh", overflow: "hidden" }}>
      <SkyShader day={day} aurora={0.7} cloud={cloud} />
      <span
        style={{
          position: "absolute",
          left: 20,
          bottom: 20,
          color: "rgba(255,255,255,0.65)",
          fontSize: 14,
          letterSpacing: "0.02em",
        }}
      >
        {label}
      </span>
    </main>
  );
}