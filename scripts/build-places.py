"""Build a server-only Gazetteer with Python 3, without extra dependencies.

Download cities15000.zip, KR.zip, admin1CodesASCII.txt and admin2Codes.txt from the GeoNames
dump into one directory, then run python3 scripts/build-places.py DIRECTORY.
The checked-in index is used at runtime. A normal build needs no download.
"""

from collections import Counter
import gzip
import io
from pathlib import Path
import re
import sys
import unicodedata
import zipfile

source = Path(sys.argv[1])
root = Path(__file__).resolve().parents[1]
# GeoNames uses numeric admin codes. Keep the familiar short form for metro
# areas and current full name for provinces, retaining aliases such as 강원도.
provinces = {
    "01": "제주특별자치도", "03": "전북특별자치도", "05": "충청북도", "06": "강원특별자치도",
    "10": "부산", "11": "서울", "12": "인천", "13": "경기도", "14": "경상북도",
    "15": "대구", "16": "전라남도", "17": "충청남도", "18": "광주", "19": "대전",
    "20": "경상남도", "21": "울산", "22": "세종",
}
districts = {
    "Buk-gu": "북구", "Nam-gu": "남구", "Deokjin-gu": "덕진구", "Wansan-gu": "완산구",
    "Suji-gu": "수지구", "Cheoin-gu": "처인구", "Deogyang-gu": "덕양구", "Danwon-gu": "단원구",
    "Sangnok-gu": "상록구", "Dongan-gu": "동안구", "Manan-gu": "만안구", "Jungwon-gu": "중원구",
    "Sujeong-gu": "수정구", "Yeongtong-gu": "영통구", "Paldal-gu": "팔달구",
    "Gwonseon-gu": "권선구", "Jangan-gu": "장안구", "Gyeyang-gu": "계양구",
}
# Preferred current names and useful abbreviations when the source lists
# multiple Korean spellings, including historical names, in lexical order.
preferred = {
    "3448439": "상파울루", "3530597": "멕시코시티", "2729907": "롱이어비엔",
    "2028462": "울란바토르", "498817": "상트페테르부르크", "5391959": "샌프란시스코",
    "5128581": "뉴욕", "4140963": "워싱턴 D.C.", "5368361": "로스앤젤레스",
    "1850147": "도쿄", "1816670": "베이징", "1796236": "상하이", "1566083": "호찌민",
    "1277333": "벵갈루루", "1880252": "싱가포르", "1668341": "타이베이",
    "745044": "이스탄불", "3176959": "피렌체", "703448": "키이우", "5506956": "라스베이거스",
    "5133273": "퀸스", "6940394": "사이타마", "1622846": "우붓", "1639002": "쿠타",
}
# Avoid aliases belonging to a different municipality in the same region.
corrections = {"2983489": "Riom", "6796453": "산척면", "6889522": "엄사면", "12909063": "전동면"}
aliases = {
    "1833753": ["울릉도", "Ulleungdo"], "1645528": ["발리", "Bali"],
    "5128581": ["NYC", "New York"], "5368361": ["LA"], "5391959": ["SF"],
    "2643743": ["런던시"], "5856195": ["하와이"], "1856035": ["오키나와"],
}
regions = {
    "US.NY": "뉴욕주", "US.CA": "캘리포니아", "US.HI": "하와이", "US.DC": "컬럼비아 특별구",
    "US.IL": "일리노이", "US.TX": "텍사스", "US.PA": "펜실베이니아", "US.FL": "플로리다",
    "US.WA": "워싱턴주", "US.NV": "네바다", "US.AK": "알래스카", "GB.SCT": "스코틀랜드",
    "ID.02": "발리", "JP.47": "오키나와현", "JP.19": "가나가와현", "JP.34": "사이타마현",
    "GB.ENG": "잉글랜드", "FR.11": "일드프랑스", "JP.40": "도쿄도", "JP.32": "오사카부",
    "JP.12": "홋카이도", "JP.22": "교토부", "CA.08": "온타리오", "AU.02": "뉴사우스웨일스",
}


def records(filename):
    with zipfile.ZipFile(source / (filename + ".zip")) as archive:
        with io.TextIOWrapper(archive.open(filename + ".txt"), encoding="utf-8") as file:
            for line in file:
                yield line.rstrip("\n").split("\t")


def korean(row):
    if row[0] in corrections:
        return [corrections[row[0]]]
    return [s for s in row[3].split(",") if re.fullmatch(r"[가-힣][가-힣0-9 .·-]*", s)]


def admin_names(filename):
    labels = {}
    for line in (source / filename).read_text(encoding="utf-8").splitlines():
        key, name, *_ = line.split("\t")
        labels[key] = name
    return labels


admin = admin_names("admin1CodesASCII.txt")
counties = admin_names("admin2Codes.txt")

places = []


def keys(values):
    # Precompute prefix keys once instead of normalizing 37k rows on startup.
    # Keep these folds in sync with key() in lib/sky-places.ts.
    result = {}
    for value in values:
        parts = unicodedata.normalize("NFD", value.lower())
        text = unicodedata.normalize("NFC", "".join(c for c in parts if not unicodedata.category(c).startswith("M")))
        text = text.replace("ø", "o").replace("ł", "l").replace("ß", "ss")
        key = "".join(c for c in text if c.isalnum())
        if key:
            result[key] = True
    return "|" + "|".join(result) + "|"


def add(row, name, region, terms, priority, region_aliases=()):
    lng, lat = round(float(row[5]), 2), round(float(row[4]), 2)
    assert -90 <= lat <= 90 and -180 <= lng <= 180 and row[17]
    labels = keys([name, row[1], row[2], *terms, *aliases.get(row[0], [])])
    areas = keys([region, *region.split(), *region_aliases])
    fields = [row[0], name, row[8], region, str(lat), str(lng), row[17], labels, areas]
    assert all("\t" not in f and "\n" not in f for f in fields)
    county = counties.get(".".join([row[8], row[10], row[11]]), "") if row[8] != "KR" else ""
    places.append((priority, fields, county))


# Administrative areas include districts that are absent from the cities file.
kr = [r for r in records("KR") if r[7] in ("ADM1", "ADM2", "ADM3", "PPLC", "PPLA")]
centers = {r[10]: r[4:6] for r in kr if r[7] in ("PPLC", "PPLA")}
parents, province_aliases = {}, {}
for r in sorted(kr, key=lambda row: row[7]):
    level, province, county = r[7], r[10], r[11]
    if not level.startswith("ADM"):
        continue
    terms = korean(r)
    region = provinces[province]
    if level == "ADM1":
        name, region = region, ""
        # The metropolitan area and its seat should be a single choice.
        if len(name) == 2:
            terms.append(name + "시")
            r[4:6] = centers[province]
        priority = 40_000_000 if name == "서울" else 17_000_000 + int(r[14])
        province_aliases[province] = [*terms, r[1]]
    elif level == "ADM2":
        if province == "22":
            parents[province, county] = "세종"
            continue
        name = districts.get(r[1]) or next(n for n in terms if n.endswith(("시", "군", "구")))
        parents[province, county] = name
        if name == "안산시":
            name = "안산"
        priority = 3_000_000 + int(r[14])
    else:
        name = districts.get(r[1]) or next((n for n in terms if n.endswith(("구", "읍", "동", "면"))), terms[0] if terms else r[1])
        parent = parents.get((province, county), "")
        if parent and parent != region:
            region += " " + parent
        priority = int(r[14]) + (500_000 if name.endswith("구") else 0)
    terms.append(re.sub(r"-(?:si|do|gu|gun|eup|myeon|dong)$", "", r[2], flags=re.I))
    if level != "ADM1" and len(name) > 2:
        terms.append(re.sub(r"[시군구읍면동]$", "", name))
    if name == "제주시":
        r[4:6] = centers[province]
        terms.append("Jeju City")
        priority = 30_000_000
    add(r, name, region, terms, priority, province_aliases[province] if region else ())

for r in records("cities15000"):
    # GeoNames sometimes marks a superseded row in the display name.
    if r[8] == "KR" or " DUPLICATE OF " in r[1].upper():
        continue
    names = korean(r)
    key = r[8] + "." + r[10]
    region = admin.get(key, "")
    local = [s for s in r[3].split(",") if re.fullmatch("[一-龥ぁ-ヿー]{1,22}", s)]
    name = preferred.get(r[0], names[0] if names else r[1])
    if r[8] in ("CN", "JP"):
        name = re.sub(" 시$", "", name)
    terms = names + local
    priority = int(r[14]) + (35_000_000 if r[7] == "PPLC" else 0)
    add(r, name, regions.get(key, region), terms, priority, [region])

# Keep ranking stable for equal scores. No runtime request for population data.
places.sort(key=lambda item: (-item[0], item[1][0]))
# Omit duplicate records representing the same labelled point. For namesakes
# show a county first, then coordinates only if labels would still collide.
unique = {}
for _, fields, county in places:
    unique.setdefault(tuple(fields[1:7]), (fields, county))
rows = list(unique.values())
counts = Counter(tuple(f[1:4]) for f, _ in rows)
for fields, county in rows:
    if county and counts[tuple(fields[1:4])] > 1 and county != fields[3]:
        fields[3] = " · ".join(filter(None, [county, fields[3]]))
        fields[8] += keys([county])[1:]
counts = Counter(tuple(f[1:4]) for f, _ in rows)
for fields, _ in rows:
    if counts[tuple(fields[1:4])] > 1:
        point = f"{fields[4]}°, {fields[5]}°"
        fields[3] = " · ".join(filter(None, [fields[3], point]))
assert len({tuple(f[1:4]) for f, _ in rows}) == len(rows)
data = "\n".join("\t".join(fields) for fields, _ in rows).encode("utf-8")
target = root / "lib" / "sky-places.tsv.gz"
with target.open("wb") as file:
    with gzip.GzipFile(filename="", mode="wb", fileobj=file, mtime=0) as packed:
        packed.write(data)
print(len(rows), "locations,", len(data), "bytes before compression,", target.stat().st_size, "stored")
