import { useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { isoDay, maxYear, minYear, monthDays, moveMonth } from "@/lib/sky-calendar";
import { timeLabel } from "@/lib/sky-time";
import Icon from "./SkyIcon";
import SeasonShortcuts from "./SeasonShortcuts";

const dates = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "UTC", year: "numeric", month: "long", day: "numeric", weekday: "long",
});
const label = (day: string) => dates.format(new Date(day + "T12:00:00Z"));
const years = Array.from({ length: maxYear - minYear + 1 }, (_, i) => minYear + i);
const months = Array.from({ length: 12 }, (_, i) => i + 1);

type Props = {
  date: string;
  today: string;
  place: string;
  minute: number;
  south: boolean;
  onPick: (day: string) => boolean;
  onNow: () => void;
};

export default function SkyCalendar({ date, today, place, minute, south, onPick, onNow }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const focus = cursor ?? date;
  const [year, month] = focus.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();

  function open() {
    flushSync(() => { setCursor(date); setError(""); });
    sheet.current?.showModal();
    focusGrid();
  }

  function choose(day: string) {
    if (onPick(day)) sheet.current?.close();
    else setError("이 지역에는 없는 날짜예요. 다른 날을 골라 주세요.");
  }

  function focusGrid() {
    sheet.current?.querySelector<HTMLButtonElement>(".dates [tabindex='0']")?.focus({ preventScroll: true });
  }

  function navigate(event: KeyboardEvent) {
    const weekday = new Date(focus).getUTCDay();
    const step: Record<string, number> = {
      ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7, Home: -weekday, End: 6 - weekday,
    };
    let next: string;
    if (event.key === "PageDown" || event.key === "PageUp") {
      next = moveMonth(focus, (event.key === "PageDown" ? 1 : -1) * (event.shiftKey ? 12 : 1));
    } else if (Object.hasOwn(step, event.key)) {
      next = new Date(Date.parse(focus) + 86400000 * step[event.key]).toISOString().slice(0, 10);
    } else return;
    event.preventDefault();
    if (next < minYear + "-01-01" || next > maxYear + "-12-31") return;
    // Commit the new month before moving focus, even if Enter follows immediately.
    flushSync(() => { setCursor(next); setError(""); });
    focusGrid();
  }

  function move(delta: number) {
    setCursor(moveMonth(focus, delta));
    setError("");
  }

  return <>
    <button type="button" className="date calendar-open" ref={trigger} aria-haspopup="dialog"
      aria-label={"날짜 선택 · " + label(date)} onClick={open}>
      <Icon name="calendar" /><span>{label(date)}</span><Icon name="down" />
    </button>
    {cursor && <dialog className="calendar" ref={sheet} aria-labelledby="date-title"
      onClose={() => { setCursor(null); trigger.current?.focus({ preventScroll: true }); }}
      onClick={event => { if (event.target === event.currentTarget) sheet.current?.close(); }}>
      <div className="calendar-inside">
        <div className="date-head">
          <h2 id="date-title">날짜 선택</h2>
          <span><b>{place}</b> · {timeLabel(minute)}</span>
          <button type="button" className="close" aria-label="달력 닫기" onClick={() => sheet.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <SeasonShortcuts date={date} south={south} year={year} onPick={choose} />
        <div className="month-row">
          <button type="button" aria-label="이전 달" disabled={year === minYear && month === 1}
            onClick={() => move(-1)}><Icon name="left" /></button>
          <div>
            <label><span>{year}년</span><Icon name="down" />
              <select aria-label="연도" value={year} onChange={e => move((Number(e.target.value) - year) * 12)}>
                {years.map(y => <option value={y} key={y}>{y}년</option>)}
              </select>
            </label>
            <label><span>{month}월</span><Icon name="down" />
              <select aria-label="월" value={month} onChange={e => move(Number(e.target.value) - month)}>
                {months.map(m => <option value={m} key={m}>{m}월</option>)}
              </select>
            </label>
          </div>
          <button type="button" aria-label="다음 달" disabled={year === maxYear && month === 12}
            onClick={() => move(1)}><Icon name="right" /></button>
        </div>
        <div className="week" aria-hidden="true">{Array.from("일월화수목금토", s => <span key={s}>{s}</span>)}</div>
        <div className="dates" role="group" aria-label={year + "년 " + month + "월"} onKeyDown={navigate}>
          {Array.from({ length: first }, (_, i) => <i key={i} />)}
          {Array.from({ length: monthDays(year, month) }, (_, i) => {
            const day = isoDay(year, month, i + 1);
            return <button type="button" key={day} data-date={day} aria-label={label(day)}
              tabIndex={focus === day ? 0 : -1} onFocus={() => setCursor(day)}
              aria-current={day === today ? "date" : undefined} aria-pressed={date === day}
              onClick={() => choose(day)}><span>{i + 1}</span></button>;
          })}
        </div>
        {error && <p role="alert" className="date-warning">{error}</p>}
        <div className="date-footer">
          <button type="button" onClick={() => { onNow(); sheet.current?.close(); }}>지금으로</button>
          <span>다른 날은 맑은 하늘로 보여 드려요</span>
        </div>
      </div>
    </dialog>}
  </>;
}
