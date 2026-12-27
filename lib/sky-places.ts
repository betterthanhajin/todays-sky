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

function catalogue() {
  return index ??= loadIndex().catch(error => {
    index = undefined;
    throw error;
  });
}

export function placeQueryId(params: URLSearchParams) {
  const value = params.get("id");
  return params.size === 1 && value && /^[1-9]\d{0,7}$/.test(value) ? Number(value) : null;
}

export async function findPlaceById(id: number) {
  return (await catalogue()).find(entry => entry.place.id === id)?.place ?? null;
}

export async function findPlaces(raw: string): Promise<SkyPlace[]> {
  const query = queryText(raw);
  if (!query) return [];
  const full = "|" + key(query);
  const exact = full + "|";
  const qualifiedRank = qualifiers(query);
  const groups: SkyPlace[][] = [[], [], [], [], [], []];
  // The file is already ordered by capital status and population. Keep
  // that ordering inside each match tier and return only a small page.
  for (const { place, names, region, country } of await catalogue()) {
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

// GeoNames IDs in display priority order. A tap between labels can select
// any of the other entries without sending the full catalogue to a phone.
const waypoints = [
  1835847, 1850147, 5128581, 2988507, 2147714, 2643743, // 서울, 도쿄, 뉴욕, 파리, 시드니, 런던
  1796236, 1880252, 1819729, 1609350, 292223, 5368361, // 상하이, 싱가포르, 홍콩, 방콕, 두바이, 로스앤젤레스
  3169070, 524901, 3369157, 3448439, 3530597, 1645528, // 로마, 모스크바, 케이프타운, 상파울루, 멕시코시티, 덴파사르
  2193733, 3451190, 360630, 3413829, 6167865, 6173331, // 오클랜드, 리우데자네이루, 카이로, 레이캬비크, 토론토, 밴쿠버
  5391959, 4887398, 4164138, 5856195, 3143244, 3133895, // 샌프란시스코, 시카고, 마이애미, 호놀룰루, 오슬로, 트롬쇠
  658225, 3117735, 745044, 2950159, 1283240, 1581130, // 헬싱키, 마드리드, 이스탄불, 베를린, 카트만두, 하노이
  1668341, 1261481, 1275339, 2028462, 1816670, 2128295, // 타이베이, 뉴델리, 뭄바이, 울란바토르, 베이징, 삿포로
  1701668, 1642911, 2063523, 2158177, 2174003, 5879400, // 마닐라, 자카르타, 퍼스, 멜버른, 브리즈번, 앵커리지
  184745, 2253354, 2332459, 3435910, 3936456, 3871336, // 나이로비, 다카르, 라고스, 부에노스아이레스, 리마, 산티아고
  3688689, 5861897, 2013348, 2013159, 2023469, 2073124, // 보고타, 페어뱅크스, 블라디보스토크, 야쿠츠크, 이르쿠츠크, 다윈
  1838519, 1846261, 1853909, 1857910, 1863967, 1856035, // 부산, 제주시, 오사카, 교토, 후쿠오카, 나하
  1841808, 1835224, 1835327, 1843136, 8393792, 2673730, // 광주, 대전, 대구, 강릉시, 안산, 스톡홀름
  2267057, 3067696, 264371, 3128760, 2759794, 3421319, // 리스본, 프라하, 아테네, 바르셀로나, 암스테르담, 누크
  6185377, 1526384, 1512569, 112931, 98182, 108410, // 옐로나이프, 알마티, 타슈켄트, 테헤란, 바그다드, 리야드
  993800, 1040652, 2553604, 344979, 890299, 160263, // 요하네스버그, 마푸토, 카사블랑카, 아디스아바바, 하라레, 다르에스살람
  2314302, 1070940, 2179537, 4035413, 2198148, 2088122, // 킨샤사, 안타나나리보, 웰링턴, 아피아, 수바, 포트모르즈비
  4044012, 7828758, 1248991, 1282027, 1153671, 1151254, // 하갓냐, 사이판, 콜롬보, 말레, 치앙마이, 푸껫
  1735161, 1583992, 1566083, 1280737, 1815286, 2037013, // 쿠알라룸푸르, 다낭, 호찌민, 라사, 청두, 하얼빈
  1529102, 1496747, 2123628, 2022890, 2729907, 2964574, // 우루무치, 노보시비르스크, 마가단, 하바롭스크, 롱이어비엔, 더블린
  756135, 2867714, 2657896, 2761369, 2618425, 2990440, // 바르샤바, 뮌헨, 취리히, 비엔나, 코펜하겐, 니스
  6094817, 6077243, 4930956, 4140963, 4699066, 5506956, // 오타와, 몬트리올, 보스턴, 워싱턴 D.C., 휴스턴, 라스베이거스
  5809844, 5419384, 4684888, 5308655, 5746545, 3531673, // 시애틀, 덴버, 달라스, 피닉스, 포틀랜드, 칸쿤
  3553478, 3621849, 3652462, 4568127, 3646738, 3703443, // 아바나, 산호세, 키토, 산후안, 카라카스, 파나마 시
  3469058, 3911925, 3833367, 3874787, 2139521, 4033936, // 브라질리아, 라파스, 우수아이아, 푼타아레나스, 누메아, 파페에테
  2172797, 2078025, 2650225, 524305, 2122104, 2306104, // 케언스, 애들레이드, 에든버러, 무르만스크, 페트로파블로프스크 캄차스키, 아크라
  2293538, 1298824, 1185241, 1174872, 361058, // 아비장, 양곤, 다카, 카라치, 알렉산드리아
];
let landmarks: SkyPlace[] | undefined;

export async function globeCities() {
  if (!landmarks) {
    const wanted = new Set(waypoints);
    const entries = new Map<number, SkyPlace>();
    for (const { place } of await catalogue()) {
      if (wanted.has(place.id)) entries.set(place.id, place);
    }
    landmarks = waypoints.flatMap(id => entries.get(id) ?? []);
  }
  return landmarks;
}

export async function nearestPlace(lat: number, lng: number) {
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  const rad = Math.PI / 180, earthKm = 6371;
  const cosLat = Math.cos(lat * rad);
  // Compare the squared half chord. The sine handles the date line.
  const limit = 220;
  let closest = Math.sin(limit / (2 * earthKm)) ** 2;
  let match: SkyPlace | null = null;
  for (const { place } of await catalogue()) {
    const delta = (place.lat - lat) * rad;
    if (Math.abs(delta) * earthKm > limit) continue;
    const chord = Math.sin(delta / 2) ** 2
      + cosLat * Math.cos(place.lat * rad) * Math.sin((place.lng - lng) * rad / 2) ** 2;
    if (chord < closest) {
      closest = chord;
      match = place;
    }
  }
  return match ? { place: match, km: Math.round(2 * earthKm * Math.asin(Math.sqrt(closest))) } : null;
}
