import { useEffect, useState, type ReactNode } from "react";
import { readSkyLink, resolveSkyLink, type SharedSky } from "@/lib/sky-link";
import Icon from "./SkyIcon";

type Entry =
  | { kind: "initial" | "loading" | "invalid" | "offline" }
  | { kind: "ready"; sky: SharedSky | null; hash: string };

export function clearSkyLink() {
  if (location.hash.startsWith("#sky=")) history.replaceState(history.state, "", location.pathname);
}

export default function SkyEntrance({ children }: {
  children: (sky: SharedSky | null, hash: string) => ReactNode;
}) {
  const [entry, setEntry] = useState<Entry>({ kind: "initial" });
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const pageState = history.state;
    let current: AbortController | undefined;

    async function open() {
      current?.abort();
      current = undefined;
      const hash = window.location.hash;
      if (!hash.startsWith("#sky=")) {
        setEntry({ kind: "ready", sky: null, hash: "" });
        return;
      }
      // The browser may create a fragment entry without any route state.
      // Preserve the current route so clearing a link later cannot queue an
      // asynchronous navigation that overwrites the next link in WebKit.
      if (!history.state && pageState) history.replaceState(pageState, "", location.href);
      const link = readSkyLink(hash);
      if (!link) {
        setEntry({ kind: "invalid" });
        return;
      }

      // Only mount the weather and location hooks for the resolved place.
      // A newer link (including the back button) owns the next render.
      const request = new AbortController();
      current = request;
      const active = () => current === request && location.hash === hash;
      const timeout = setTimeout(() => request.abort(), 9000);
      setEntry({ kind: "loading" });
      try {
        const response = await fetch("/api/places?id=" + link.id, { signal: request.signal });
        if (!active()) return;
        if (response.status === 404 || response.status === 400) {
          setEntry({ kind: "invalid" });
          return;
        }
        if (!response.ok) throw new Error("Place unavailable");
        const { place } = await response.json();
        if (!active()) return;
        const sky = resolveSkyLink(link, place);
        setEntry(sky ? { kind: "ready", sky, hash } : { kind: "invalid" });
      } catch {
        if (active()) setEntry({ kind: "offline" });
      } finally {
        clearTimeout(timeout);
        if (current === request) current = undefined;
      }
    }

    const start = setTimeout(open, 0);
    window.addEventListener("hashchange", open);
    return () => {
      clearTimeout(start);
      window.removeEventListener("hashchange", open);
      current?.abort();
      current = undefined;
    };
  }, [attempt]);

  if (entry.kind === "ready") return children(entry.sky, entry.hash);
  const pending = entry.kind === "initial" || entry.kind === "loading";
  const message = entry.kind === "initial" ? "하늘을 준비하고 있어요."
    : entry.kind === "loading" ? "공유받은 하늘을 열고 있어요."
    : entry.kind === "offline" ? "도시 정보를 불러오지 못했어요."
    : "이 하늘 링크를 열 수 없어요. 주소를 확인해 주세요.";
  return <main className={"sky link-entry " + (pending ? "link-loading" : "link-error")}>
    <h1 lang="en"><Icon name="sky" />Today’s Sky</h1>
    <p role="status">{message}</p>
    {entry.kind === "offline" && <button type="button" onClick={() => retry(n => n + 1)}>다시 시도</button>}
    {entry.kind !== "initial" && <button type="button" className="link-home"
      onClick={() => {
        clearSkyLink();
        setEntry({ kind: "ready", sky: null, hash: "" });
      }}>오늘의 하늘 보기</button>}
  </main>;
}
