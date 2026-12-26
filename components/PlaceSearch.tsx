"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SkyPlace } from "@/lib/sky-places";

type Result = { query: string; places: SkyPlace[] | null };

export default function PlaceSearch({ selected, onPick, children }: {
  selected?: number; onPick: (place: SkyPlace) => void; children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [composing, setComposing] = useState(false);
  const [answer, setAnswer] = useState<Result | null>(null);
  const [retry, setRetry] = useState(0);
  const query = value.trim().normalize("NFC").replace(/\s+/g, " ");
  const ready = !composing && /[\p{L}\p{N}]/u.test(query) && !/[ㄱ-ㅎㅏ-ㅣ]/.test(query);
  const result = answer?.query === query && ready ? answer : null;

  useEffect(() => {
    if (!ready) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      const timeout = setTimeout(() => request.abort(), 8000);
      try {
        const params = new URLSearchParams({ q: query });
        const response = await fetch("/api/places?" + params, {
          signal: request.signal, cache: "no-store",
        });
        if (!response.ok) throw new Error("Search unavailable");
        const { results } = await response.json();
        if (!Array.isArray(results)) throw new Error("Invalid results");
        if (!request.signal.aborted) setAnswer({ query, places: results });
      } catch {
        if (active) setAnswer({ query, places: null });
      } finally {
        clearTimeout(timeout);
      }
    }, 240);
    let active = true;
    return () => {
      active = false;
      clearTimeout(timer);
      request.abort();
    };
  }, [query, ready, retry]);

  function again() {
    setAnswer(null);
    setRetry(n => n + 1);
  }

  const message = !query || composing ? ""
    : !ready ? "지명을 더 입력해 주세요."
    : !result ? "지역을 찾고 있어요."
    : !result.places ? "검색하지 못했어요."
    : result.places.length ? "" : "검색 결과가 없어요. 다른 지명이나 영문으로 검색해 보세요.";

  return <>
    <form role="search" className="place-search" onSubmit={event => {
      event.preventDefault();
      if (composing || !ready) return;
      input.current?.blur();
      if (result?.places === null) again();
    }}>
      <input ref={input} type="search" inputMode="search" maxLength={80} value={value}
        autoComplete="off" spellCheck={false} autoCapitalize="none"
        aria-label="도시, 지역, 국가 검색" placeholder="도시, 지역, 국가 검색"
        onChange={event => setValue(event.currentTarget.value)}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={event => {
          setValue(event.currentTarget.value);
          setComposing(false);
        }} />
      {value && <button type="button" aria-label="검색어 지우기" onClick={() => {
        setValue("");
        setComposing(false);
        input.current?.focus();
      }}>지우기</button>}
    </form>

    {!query ? children : <>
      <div role="status" className="search-status">
        {message}
        {result?.places === null && <button type="button" onClick={again}>다시 시도</button>}
        {result?.places?.length ? <span className="sr-only">검색 결과 {result.places.length}개</span> : null}
      </div>
      {result?.places?.map(place =>
        <button key={place.id} type="button" className="place-result" aria-pressed={place.id === selected}
          onClick={() => onPick(place)}>
          <span>{place.name}</span><small>{place.area}</small>
        </button>
      )}
    </>}
  </>;
}
