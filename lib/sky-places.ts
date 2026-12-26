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
  KR: ["한국", "Korea"], US: ["미합중국", "USA", "United States of America"],
  GB: ["UK", "Britain"], AU: ["호주"], TR: ["터키", "Turkey"],
  DE: ["Deutschland"], JP: ["日本"], CN: ["中国", "中國"], NL: ["Holland"],
  AE: ["UAE"], HK: ["홍콩", "Hong Kong"], TW: ["타이완"],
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
  const parts = query.split(/[\s,，]+/).map(key).filter(Boolean).map(s => "|" + s);
  const groups: SkyPlace[][] = [[], [], [], [], [], []];
  // The file is already ordered by capital status and population. Keep
  // that ordering inside each match tier and return only a small page.
  for (const { place, names, region, country } of await index) {
    let rank;
    if (names.includes(exact)) rank = 0;
    else if (country.includes(exact)) rank = 1;
    else if (names.includes(full)) rank = 2;
    else if (parts.length > 1 && parts.every(s => names.includes(s) || region.includes(s) || country.includes(s))) {
      rank = parts.some(s => names.includes(s + "|")) ? 2 : 3;
    } else if (region.includes(exact)) rank = 4;
    else if (full.length >= 3 && (region.includes(full) || country.includes(full))) rank = 5;
    else continue;
    if (groups[rank].length < 10) groups[rank].push(place);
    if (groups[0].length === 10) break;
  }
  return groups.flat().slice(0, 10);
}
