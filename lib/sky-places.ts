import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

export type SkyPlace = {
  id: number; name: string; area: string; zone: string; lat: number; lng: number;
};

type Entry = { place: SkyPlace; names: string; region: string; country: string };
const unpack = promisify(gunzip);
const countryAliases: Record<string, string[]> = {
  KR: ["한국", "Korea"], US: ["미합중국", "US", "USA", "United States of America"],
  GB: ["UK", "Britain"], AU: ["호주"], TR: ["터키", "Turkey"],
  DE: ["Deutschland"], JP: ["日本"], CN: ["中国", "中國"], NL: ["Holland"],
  AE: ["UAE"], HK: ["홍콩", "Hong Kong"], TW: ["타이완"],
  ZA: ["남아공", "남아프리카 공화국"],
};

export function queryText(input: unknown) {
  if (typeof input !== "string" || input.length > 80) return null;
  const query = input.trim().normalize("NFC").replace(/\s+/g, " ");
  return /[\p{L}\p{N}]/u.test(query) && !/[ㄱ-ㅎㅏ-ㅣ]/.test(query) ? query : null;
}

function key(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC")
    .replace(/ø/g, "o").replace(/ł/g, "l").replace(/ß/g, "ss").replace(/[^\p{L}\p{N}]/gu, "");
}

function tags(values: string[]) {
  // Delimit aliases to distinguish whole names from prefixes without
  // matching a query across the boundary between two different names.
  return "|" + [...new Set(values.map(key).filter(Boolean))].join("|") + "|";
}

async function loadIndex() {
  const packed = await readFile(join(process.cwd(), "lib/sky-places.tsv.gz"));
  const rows = (await unpack(packed)).toString("utf8").split("\n");
  const korean = new Intl.DisplayNames("ko", { type: "region" });
  const english = new Intl.DisplayNames("en", { type: "region" });
  const countries = new Map<string, { label: string; terms: string }>();
  return rows.map(row => {
    const [id, name, code, area, lat, lng, zone, names, region] = row.split("\t");
    let country = countries.get(code);
    if (!country) {
      const label = korean.of(code) || code;
      country = { label, terms: tags([label, english.of(code) || "", ...(countryAliases[code] ?? [])]) };
      countries.set(code, country);
    }
    const detail = area && area !== name ? area + " · " + country.label : country.label;
    return {
      place: { id: Number(id), name, area: detail, lat: Number(lat), lng: Number(lng), zone },
      names, region, country: country.terms,
    };
  });
}

// A location can have up to three parts in any order. Try phrase boundaries
// instead of treating "New York, United States" as four independent names.
function qualifiers(query: string) {
  const words = query.split(/[\s,，]+/).map(key).filter(Boolean);
  const splits: string[][] = [];
  if (words.length === 1 && /^[가-힣]{3,16}$/.test(words[0])) {
    // Korean place names are often entered without a space (서울강남구).
    for (let i = 2; i < words[0].length; i++) {
      splits.push(["|" + words[0].slice(0, i) + "|", "|" + words[0].slice(i)]);
    }
  } else if (words.length <= 12) {
    const term = (start: number, end: number) => "|" + words.slice(start, end).join("");
    for (let i = 1; i < words.length; i++) {
      const first = term(0, i);
      splits.push([first, term(i, words.length)]);
      for (let j = i + 1; j < words.length; j++) {
        splits.push([first, term(i, j), term(j, words.length)]);
      }
    }
  }
  const prefix = splits.length ? splits[0][0].replace(/\|$/, "") : "";
  return (names: string, region: string, country: string) => {
    if (!prefix || (!names.includes(prefix) && !region.includes(prefix) && !country.includes(prefix))) return -1;
    let best = -1;
    for (const fields of splits) {
      if (!fields.every(s => names.includes(s) || region.includes(s) || country.includes(s))) continue;
      if (fields.some(s => names.includes(s.endsWith("|") ? s : s + "|"))) return 2;
      best = 3;
    }
    return best;
  };
}

let index: Promise<Entry[]> | undefined;

export async function findPlaces(raw: string): Promise<SkyPlace[]> {
  const query = queryText(raw);
  if (!query) return [];
  index ??= loadIndex().catch(error => {
    index = undefined;
    throw error;
  });
  const full = "|" + key(query);
  const exact = full + "|";
  const qualifiedRank = qualifiers(query);
  const groups: SkyPlace[][] = [[], [], [], [], [], []];
  // The file is already ordered by capital status and population. Keep
  // that ordering inside each match tier and return only a small page.
  for (const { place, names, region, country } of await index) {
    let rank;
    if (names.includes(exact)) rank = 0;
    else if (country.includes(exact)) rank = 1;
    else if (names.includes(full)) rank = 2;
    else {
      rank = qualifiedRank(names, region, country);
      if (rank < 0) {
        if (region.includes(exact)) rank = 4;
        else if (full.length >= 3 && (region.includes(full) || country.includes(full))) rank = 5;
        else continue;
      }
    }
    if (groups[rank].length < 10) groups[rank].push(place);
    if (groups[0].length === 10) break;
  }
  return groups.flat().slice(0, 10);
}
