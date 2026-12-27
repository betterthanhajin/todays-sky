import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { skyInCity, skyLinkURL } from "@/lib/sky-link";
import type { SkyPlace } from "@/lib/sky-places";
import { timeLabel } from "@/lib/sky-time";
import Icon from "./SkyIcon";
import PlaceSearch from "./PlaceSearch";

type Moment = { date: string; minute: number; guides: boolean };
type Props = Moment & { cityId?: number; name: string; instant: number };
type Target = { name: string; url: string };
type Snapshot = Moment & { target: Target | null };

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
});

function shareTarget(id: number, name: string, instant: number, guides: boolean) {
  const url = skyLinkURL(window.location.origin, { id, instant, guides });
  return url ? { name, url } : null;
}

function ShareActions({ target, stamp }: { target: Target; stamp: string }) {
  const [note, setNote] = useState("");
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const { name, url } = target;
  const payload = { title: "Today’s Sky", text: name + "의 하늘 · " + stamp, url };
  const native = typeof navigator.share === "function" &&
    (!navigator.canShare || navigator.canShare(payload));

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setManual(false);
      setNote("하늘 링크를 복사했어요.");
    } catch {
      flushSync(() => {
        setManual(true);
        setNote("주소를 선택해서 복사해 주세요.");
      });
      field.current?.select();
    }
  }

  async function share() {
    setBusy(true);
    setNote("");
    try {
      await navigator.share(payload);
    } catch (error) {
      // A cancelled share must leave the user's clipboard untouched.
      if (!(error instanceof Error && error.name === "AbortError")) {
        setNote("공유창을 열지 못했어요. 링크를 복사해 주세요.");
      }
    } finally {
      setBusy(false);
    }
  }

  return <>
    <a className="view-friend" href={url} target="_blank" rel="noopener noreferrer"
      aria-label="친구 화면 보기 (새 탭)"><Icon name="eye" />친구 화면 보기</a>
    <div className="send-actions">
      <button type="button" className="copy-sky" onClick={copy}><Icon name="link" />링크 복사</button>
      {native && <button type="button" className="native-sky" onClick={share} disabled={busy}>
        <Icon name="share" />공유하기
      </button>}
    </div>
    {manual && <input className="manual-url" ref={field} readOnly value={url}
      aria-label="하늘 링크" onFocus={event => event.currentTarget.select()} />}
    <p className="send-note" role="status">{note || "링크가 있는 사람은 누구나 이 하늘을 볼 수 있어요."}</p>
  </>;
}

export default function ShareSky({ cityId, name, date, minute, instant, guides }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");

  function open() {
    // Freeze this click, even if the minute ticks or a forecast arrives while
    // the dialog is open. A device location has no public city identifier.
    const target = cityId ? shareTarget(cityId, name, instant, guides) : null;
    flushSync(() => {
      setSnapshot({ target, date, minute, guides });
      setError("");
    });
    dialog.current?.showModal();
  }

  function substitute(place: SkyPlace) {
    if (!snapshot) return;
    const sky = skyInCity(place, snapshot.date, snapshot.minute, snapshot.guides);
    if (!sky) {
      setError("이 도시에서 선택할 수 없는 시각이에요. 다른 도시나 시간을 골라 주세요.");
      return;
    }
    setError("");
    setSnapshot({ ...snapshot, target: shareTarget(place.id, place.name, sky.instant, sky.guides) });
  }

  const stamp = snapshot && dateFormat.format(new Date(snapshot.date + "T12:00Z")) + " " + timeLabel(snapshot.minute);
  return <>
    <button className="share-action" ref={button} aria-label="이 하늘 공유" title="이 하늘 공유"
      type="button" aria-haspopup="dialog" onClick={open}><Icon name="share" /></button>
    {snapshot && stamp && <dialog ref={dialog} className="send-card" aria-labelledby="share-title"
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      onClose={() => { setSnapshot(null); button.current?.focus({ preventScroll: true }); }}>
      <div className="send-content">
        <div className="send-title">
          <h2 id="share-title">{snapshot.target ? "이 하늘 공유" : "공유할 도시 선택"}</h2>
          <button type="button" aria-label="공유 닫기" className="close" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        {snapshot.target ? <>
          <div className="send-info">
            <div className="send-moon">
              <Icon name={snapshot.minute >= 1110 || snapshot.minute < 355 ? "crescent" : "sky"} />
            </div>
            <div><strong>{snapshot.target.name}</strong><p>{stamp} · 현지 시각</p></div>
          </div>
          <p className="send-detail">
            {snapshot.guides ? "별자리 선과 이름을 켠 채로 열려요." : "별자리 표시를 끈 채로 열려요."} 날씨는 저장하지 않아요.
          </p>
          <ShareActions target={snapshot.target} stamp={stamp} />
        </> : <>
          <p className="send-detail">현재 위치는 링크에 넣지 않아요. 친구에게 보여 줄 도시를 골라 주세요.</p>
          <PlaceSearch onPick={substitute}>
            <p className="send-note">{stamp} · 선택한 도시의 현지 시각</p>
          </PlaceSearch>
          {error && <p className="date-warning" role="alert">{error}</p>}
        </>}
      </div>
    </dialog>}
  </>;
}
