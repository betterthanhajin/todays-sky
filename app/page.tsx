"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import "./globe.css";
import "./calendar.css";
import "./share.css";
import Icon from "@/components/SkyIcon";
import SkyEntrance, { clearSkyLink } from "@/components/SkyEntrance";
import ShareSky from "@/components/ShareSky";
import type { SharedSky } from "@/lib/sky-link";
import SkyCalendar from "@/components/SkyCalendar";
import SeasonShortcuts from "@/components/SeasonShortcuts";
import SkyShader from "@/components/SkyShader";
import PlaceSearch from "@/components/PlaceSearch";
import type { SkyPlace } from "@/lib/sky-places";
import { cameraTarget, type ViewOffset } from "@/lib/sky-depth";
import { useSky } from "@/components/useSky";
import { starVisibility } from "@/lib/sky-stars";
import { clearDay, clearMoment, dayTimeline, firstNight } from "@/lib/sky-calendar";
import { DAY, dragTime, skyMoment, timeLabel, timelineForDate, type SkyData } from "@/lib/sky-time";

const marks = Array.from({ length: 97 }, (_, i) => i);
type Selection = number | "sunrise" | "sunset" | null;
type Gesture = { id: number; x: number; start: number; width: number; moved: boolean };

function Timeline({ minute, rise, set, change, label, polar }: {
  polar?: SkyData["polar"];
  minute: number; rise: number | null; set: number | null; change: (value: number) => void; label: string;
}) {
  const pct = (n: number) => (100 * n / (DAY - 1)) + "%";
  const band = polar === "night" ? ["#667fa8", "#9997bd", "#667fa8"]
    : polar === "day" ? ["#ffdf9e", "#fff1c0", "#ffdf9e"]
    : rise === null ? (set === null ? ["#7287b6", "#667fa8"] : ["#fff1c0", "#fe9574 " + pct(set), "#667fa8"])
    : set === null ? ["#7287b6", "#ffa483 " + pct(rise), "#fff1c0"]
    : set < rise ? ["#fe9574", "#fe9574 " + pct(set), "#9589b0 " + pct((set + rise) / 2),
      "#ffa483 " + pct(rise), "#fff1c0", "#ffdf9e"]
    : ["#7287b6", "#9997bd " + pct(Math.max(0, rise - 75)), "#ffa483 " + pct(rise),
    "#ffdf9e " + pct(rise + (set - rise) * .19), "#fff1c0 " + pct(rise + (set - rise) * .72),
    "#fe9574 " + pct(set), "#9589b0 " + pct(Math.min(set + 95, DAY - 1)), "#667fa8"];
  return (
    <div className="timeline">
      <div className="ruler" aria-hidden="true">
        <div className="spectrum" style={{ background: "linear-gradient(to right, " + band.join(",") + ")" }} />
        <div className="ticks">{marks.map(i => <i key={i} />)}</div>
        <div className="indicator" style={{ left: pct(minute) }} />
        <div className="hours">{["00", "06", "12", "18", "24"].map(h => <span key={h}>{h}</span>)}</div>
      </div>
      <input type="range" min="0" max={DAY - 1} step="1" value={minute}
        aria-label="하루 중 시간" aria-valuetext={timeLabel(minute) + " " + label}
        onChange={event => change(event.currentTarget.valueAsNumber)} />
    </div>
  );
}

export default function Home() {
  return <SkyEntrance>{(sky, hash) => <SkyView key={hash} initial={sky} />}</SkyEntrance>;
}

function SkyView({ initial }: { initial: SharedSky | null }) {
  const { name, place, clock, zone, deviceZone, data, times, local, state,
    locating, notice, locate, cancelLocate, selectPlace, isDefault, isDevice, retry } = useSky(initial?.place);
  const [searchSession, setSearchSession] = useState(0);
  const [globeOpen, setGlobeOpen] = useState(false);
  const [nightMap, setNightMap] = useState(false);
  const globeTitle = useRef<HTMLHeadingElement>(null);
  const direct = useRef(false);
  const [Globe, setGlobe] = useState<typeof import("@/components/Globe").default | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const launch = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [guides, setGuides] = useState(initial?.guides ?? false);
  const [selection, select] = useState<Selection>(initial?.minute ?? null);
  const [pinned, setPinned] = useState<string | null>(initial?.date ?? null);
  const [received, setReceived] = useState(initial !== null);
  const [touched, setTouched] = useState(initial !== null);
  const gesture = useRef<Gesture | null>(null);
  const viewpoint = useRef<ViewOffset>([0, 0]);
  const dialog = useRef<HTMLDialogElement>(null);
  const day = useMemo(() => {
    if (pinned) {
      const resolve = dayTimeline(pinned, zone);
      if (resolve) return {
        date: pinned, resolve, sky: pinned === local.date ? null : clearDay(pinned, zone, place, resolve),
      };
    }
    return { date: local.date, resolve: local.date ? timelineForDate(local.date, zone) : null, sky: null };
  }, [local.date, pinned, place, zone]);
  const { date, resolve, sky } = day;
  const invalidDate = pinned !== null && pinned !== date;
  const polar = sky ? sky.polar : data?.polar;
  const sunrise = polar ? null : sky ? sky.sunrise : times.sunrise;
  const sunset = polar ? null : sky ? sky.sunset : times.sunset;
  const requested = invalidDate ? null : selection === "sunrise" ? sunrise
    : selection === "sunset" ? sunset : selection;
  const selected = requested !== null && resolve ? resolve(requested) : null;
  const preview = selected?.minute ?? requested;
  const minute = preview ?? local.minute;
  const live = preview === null;
  const instant = received && initial ? initial.instant
    : selected?.instant ?? (clock ? Math.floor(clock.getTime() / 60000) * 60000 : null);
  const observer = useMemo(() => instant === null ? null : {
    lat: place.lat, lng: place.lng, instant,
  }, [instant, place]);
  const moment = useMemo(() => sky && observer ? clearMoment(sky, observer, minute)
    : skyMoment(minute, preview, times.sunrise, times.sunset, data,
      times.moonrise, times.moonset, data?.phaseValue), [minute, preview, times, data, sky, observer]);
  const daylightHint = guides && starVisibility(moment.frame.day) < .16;
  const unconfirmedZone = pinned !== null && deviceZone;
  const loading = (!sky || unconfirmedZone) && state === "pending";
  const example = deviceZone ? "기기 시간 · 예시" : "예시 하늘";
  const status = unconfirmedZone ? (loading ? "시간대 확인 중 · 기기 시각" : "기기 시각 · 예시 하늘")
    : invalidDate ? "이 지역에 없는 날짜예요"
    : sky ? (received ? "공유받은 하늘 · 맑음 예시" : "맑은 하늘 미리보기")
    : loading ? "하늘을 불러오는 중" : state === "example" ? example
    : state === "stale" ? "이전 날씨" : received ? "공유받은 하늘" : !live ? "미리보기" : "";
  const weather = !live && !data?.hours.length ? "" : moment.weather;

  function leaveSharedSky() {
    if (!received) return;
    setReceived(false);
    clearSkyLink();
  }

  function pickDay(value: string) {
    if (!dayTimeline(value, zone)) return false;
    leaveSharedSky();
    setPinned(value);
    // Only the displayed minute skips a DST gap. Keep the requested wall
    // time so it returns on the next date where it exists.
    select(requested ?? firstNight);
    setTouched(true);
    return true;
  }

  function choose(value: Selection) {
    leaveSharedSky();
    setTouched(true);
    if (value === null || invalidDate) setPinned(null);
    // A dated sky keeps the chosen wall time when the user changes cities.
    if (pinned && typeof value === "string") {
      select(value === "sunrise" ? sunrise : sunset);
      return;
    }
    // Allow a single keyboard step back over a daylight-saving gap.
    if (typeof value === "number" && resolve) {
      const backwards = gesture.current ? value < gesture.current.start : value === minute - 1;
      select(resolve(value, backwards).minute);
    } else select(value);
  }

  useEffect(() => {
    // A normal visit still starts on the sky. Only explicit globe links
    // enter the location picker on first load.
    const mode = new URLSearchParams(window.location.search).get("globe");
    if (initial || (mode !== "1" && mode !== "2")) return;
    const start = requestAnimationFrame(() => {
      if (!dialog.current || dialog.current.open) return;
      direct.current = true;
      setNightMap(mode === "2");
      setGlobeOpen(true);
      dialog.current.showModal();
    });
    return () => cancelAnimationFrame(start);
  }, [initial]);

  useEffect(() => {
    if (globeOpen) {
      const control = direct.current ? globeTitle.current : back.current;
      direct.current = false;
      control?.focus({ preventScroll: true });
    } else if (dialog.current?.open) launch.current?.focus();
  }, [globeOpen]);

  useEffect(() => {
    if (!globeOpen || Globe || loadFailed) return;
    let active = true;
    import("@/components/Globe")
      .then(module => { if (active) setGlobe(() => module.default); })
      .catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [globeOpen, Globe, loadFailed]);

  function explore() {
    if (locating) cancelLocate();
    setLoadFailed(false);
    setGlobeOpen(true);
  }

  function visit(target?: SkyPlace) {
    leaveSharedSky();
    selectPlace(target);
    if (!pinned || invalidDate) choose(null);
    dialog.current?.close();
  }

  function lean(event: PointerEvent<HTMLDivElement>) {
    const area = event.currentTarget.getBoundingClientRect();
    viewpoint.current = cameraTarget(event.clientX - area.left, event.clientY - area.top, area.width, area.height);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    lean(event);
    gesture.current = { id: event.pointerId, x: event.clientX, width: event.currentTarget.clientWidth,
      start: minute, moved: false };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (event.isPrimary && (event.pointerType === "mouse" || g?.id === event.pointerId)) lean(event);
    if (!g || event.pointerId !== g.id) return;
    const delta = event.clientX - g.x;
    if (!g.moved && Math.abs(delta) < 4) return;
    g.moved = true;
    choose(dragTime(g.start, delta, g.width));
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id === event.pointerId) gesture.current = null;
    if (event.isPrimary) viewpoint.current = [0, 0];
  }

  return (
    <main className="sky" data-state={state} data-live={live}>
      <SkyShader paused={globeOpen} frame={moment.frame} viewpoint={viewpoint} observer={observer} guides={guides} />
      <div className="veil" aria-hidden="true" />
      <div className="swipe" aria-hidden="true" onPointerDown={start} onPointerMove={move}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onPointerLeave={end} />
      <header>
        <h1 lang="en"><Icon name="sky" />Today’s Sky</h1>
        <div className="actions">
          <button type="button" className="constellations" aria-pressed={guides}
            onClick={() => setGuides(on => !on)}><Icon name="constellation" />별자리</button>
          <button className="place" aria-haspopup="dialog" aria-label={name + " · 위치와 날씨 정보"}
            onClick={() => dialog.current?.showModal()}><Icon name="pin" /><span>{name}</span></button>
        </div>
      </header>

      <section className="reading" aria-label="선택한 시간의 하늘">
        {date && <div className="date-row">
          <SkyCalendar date={date} today={local.date} place={deviceZone ? "기기 시각" : name}
            minute={requested ?? firstNight}
            south={place.lat < 0} onPick={pickDay} onNow={() => choose(null)} />
          {!invalidDate && instant !== null && <ShareSky cityId={place.id} name={name}
            date={date} minute={minute} instant={instant} guides={guides} />}
        </div>}
        <time dateTime={date ? date + "T" + timeLabel(minute) : undefined}>
          {date || !live ? timeLabel(minute) : "--:--"}
        </time>
        <p className="conditions">
          {local.date && <span>{moment.label}{weather && " · " + weather}</span>}
          {status && <span className="status">{status}</span>}
        </p>
      </section>

      <section className="controls" aria-label="시간 바꾸기">
        {daylightHint ? <p className="hint star-hint" role="status">
            {polar === "day" ? "백야에는 하늘이 밝아 별자리가 보이지 않아요" : "시간을 밤으로 옮기면 별자리가 보여요"}
          </p>
          : !touched && <p className="hint"><Icon name="left" />하늘을 좌우로 밀어 보세요<Icon name="right" /></p>}
        {date && <SeasonShortcuts date={date} south={place.lat < 0} onPick={pickDay} />}
        <div className="shortcuts">
          <button className="event" disabled={unconfirmedZone || sunrise === null}
            aria-pressed={!unconfirmedZone && minute === sunrise && !live}
            onClick={() => choose("sunrise")}>
            <Icon name="sunrise" />일출 <b>{unconfirmedZone || loading ? "--:--" : sunrise === null ? "없음" : timeLabel(sunrise)}</b>
          </button>
          <button className="now" aria-pressed={live} aria-label="지금으로 돌아가기" onClick={() => choose(null)}>
            {live ? <i /> : <Icon name="clock" />}지금
          </button>
          <button className="event" disabled={unconfirmedZone || sunset === null}
            aria-pressed={!unconfirmedZone && minute === sunset && !live}
            onClick={() => choose("sunset")}>
            <Icon name="sunset" />일몰 <b>{unconfirmedZone || loading ? "--:--" : sunset === null ? "없음" : timeLabel(sunset)}</b>
          </button>
        </div>
        <Timeline polar={polar} minute={minute} rise={sunrise} set={sunset} change={choose} label={moment.label} />
      </section>

      <dialog ref={dialog} className={globeOpen ? "is-globe" : undefined}
        aria-labelledby={globeOpen ? "globe-title" : "place-title"} onClose={() => {
          // A dismissed picker must not let a delayed GPS result replace a newer sky.
          if (locating) cancelLocate();
          setGlobeOpen(false);
          setSearchSession(n => n + 1);
        }} onClick={event => {
          if (!globeOpen && event.target === event.currentTarget) dialog.current?.close();
        }}>
        {globeOpen && <div className="globe">
          <div className="globe-head">
            <button tabIndex={0} ref={back} aria-label="위치 검색으로 돌아가기" onClick={() => setGlobeOpen(false)}>
              <Icon name="left" />검색
            </button>
            <div className="globe-modes" role="group" aria-label="지도 보기 방식">
              <h2 id="globe-title" ref={globeTitle} className="sr-only" tabIndex={-1}>지구본</h2>
              <button type="button" tabIndex={0} aria-pressed={!nightMap} onClick={() => setNightMap(false)}>위성</button>
              <button type="button" tabIndex={0} aria-pressed={nightMap} onClick={() => setNightMap(true)}>야경</button>
            </div>
            <button tabIndex={0} className="close" aria-label="닫기" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
          </div>
          {Globe ? <Globe nightMap={nightMap} current={place} clock={clock} zone={deviceZone ? undefined : zone} onPick={city => {
            if (city) visit(city);
            else dialog.current?.close();
          }} /> : <div className="globe-loading" role="status">
            {loadFailed ? <>지구본을 열지 못했어요. <button onClick={explore}>다시 시도</button></> : "지구본을 준비하고 있어요."}
          </div>}
        </div>}
        <div className="sheet" hidden={globeOpen}>
          <div className="sheet-head">
            <h2 id="place-title">어디의 하늘을 볼까요?</h2>
            <button className="close" aria-label="닫기" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
          </div>
          <PlaceSearch key={searchSession} selected={place.id} onPick={visit}>
            {place.area && <p className="selected-place">{name} · {place.area}</p>}
            <button tabIndex={0} ref={launch} className="globe-launch" onClick={explore}>
              <Icon name="earth" />지구본으로 찾기<Icon name="right" />
            </button>
            <button className="choice" aria-pressed={isDefault} onClick={() => visit()}>
              <Icon name="pin" />안산 <small>기본 위치</small></button>
            <button className="choice" aria-pressed={isDevice} disabled={locating}
              onClick={() => locate(() => {
                if (!pinned || invalidDate) choose(null);
                else leaveSharedSky();
              })}>
              <Icon name="locate" />{locating ? "위치를 확인하고 있어요" : "현재 위치 사용"}
            </button>
            <p role="status" className="notice">{notice}</p>
            <p>현재 위치를 선택하면 위도와 경도를 소수 둘째 자리로 반올림해 날씨와 해 뜨는 시간을 조회해요.</p>
            <p>오늘은 시간대별 날씨를, 다른 날은 맑은 하늘을 보여 드려요. ‘지금’을 누르면 현지 시각과 날씨로 돌아가요.</p>
            <p>별자리는 선택한 장소와 시간에 남동쪽을 바라본 모습이에요. 달의 위치와 크기는 실제와 다를 수 있어요.</p>
            {state === "example" && deviceZone && <p>현지 시간대를 확인하지 못해 기기 시각으로 별자리를 표시해요.</p>}
            {(state === "example" || state === "stale") && <div className="retry">
              <span>{data ? "최근에 받은 날씨를 표시하고 있어요." : "날씨를 불러오지 못해 예시 하늘을 보여 드려요."}</span>
              <button onClick={retry}>다시 시도</button>
            </div>}
          </PlaceSearch>
          <footer>
            <a href="/suncalc.txt" target="_blank" rel="noopener noreferrer">SunCalc</a>
            <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>
            <a href="https://sunrisesunset.io/api/" target="_blank" rel="noopener noreferrer">SunriseSunset.io</a>
            <a href="/moon/credits.txt" target="_blank" rel="noopener noreferrer" aria-label="달 표면 자료 출처, NASA LRO">NASA LRO</a>
            <a href="/earth/credits.txt" target="_blank" rel="noopener noreferrer" aria-label="지구 표면과 구름, 도시 불빛 자료 출처, NASA">NASA Earth</a>
            <a href="/stars/credits.txt" target="_blank" rel="noopener noreferrer" aria-label="별과 별자리 자료 출처">별자리 자료</a>
            <a href="/places/credits.txt" target="_blank" rel="noopener noreferrer" aria-label="지명 자료 출처, GeoNames">GeoNames</a>
          </footer>
        </div>
      </dialog>
    </main>
  );
}
