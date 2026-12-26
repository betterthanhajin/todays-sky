// From the repository root, run node scripts/build-sky-catalogue.mjs [source-directory].
// Source data is needed only here. Both outputs are checked in for offline builds.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const revision = '7e720a3de062059d4c5400a379146a601d9010e0';
const source = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/' + revision;
async function input(file) {
  const directory = process.argv[2];
  if (directory) return readFile(join(directory, file), 'utf8');
  const response = await fetch(source + (file === 'LICENSE' ? '/' : '/data/') + file);
  if (!response.ok) throw new Error(file + ' ' + response.status);
  return response.text();
}

const names = {
  And:'안드로메다', Ant:'공기펌프', Aps:'극락조', Aqr:'물병', Aql:'독수리', Ara:'제단', Ari:'양', Aur:'마차부',
  Boo:'목동', Cae:'조각칼', Cam:'기린', Cnc:'게', CVn:'사냥개', CMa:'큰개', CMi:'작은개', Cap:'바다염소',
  Car:'용골', Cas:'카시오페이아', Cen:'센타우루스', Cep:'세페우스', Cet:'고래', Cha:'카멜레온', Cir:'컴퍼스',
  Col:'비둘기', Com:'머리털', CrA:'남쪽왕관', CrB:'북쪽왕관', Crv:'까마귀', Crt:'컵', Cru:'남십자', Cyg:'백조',
  Del:'돌고래', Dor:'황새치', Dra:'용', Equ:'조랑말', Eri:'에리다누스', For:'화로', Gem:'쌍둥이', Gru:'두루미',
  Her:'헤르쿨레스', Hor:'시계', Hya:'큰물뱀', Hyi:'물뱀', Ind:'인디언', Lac:'도마뱀', Leo:'사자', LMi:'작은사자',
  Lep:'토끼', Lib:'천칭', Lup:'이리', Lyn:'살쾡이', Lyr:'거문고', Men:'멘사', Mic:'현미경', Mon:'외뿔소',
  Mus:'파리', Nor:'직각자', Oct:'팔분의', Oph:'뱀주인', Ori:'오리온', Pav:'공작', Peg:'페가수스', Per:'페르세우스',
  Phe:'봉황', Pic:'화가', Psc:'물고기', PsA:'남쪽물고기', Pup:'고물', Pyx:'나침반', Ret:'그물', Sge:'화살',
  Sgr:'궁수', Sco:'전갈', Scl:'조각가', Sct:'방패', Ser:'뱀', Sex:'육분의', Tau:'황소', Tel:'망원경', Tri:'삼각형',
  TrA:'남쪽삼각형', Tuc:'큰부리새', UMa:'큰곰', UMi:'작은곰', Vel:'돛', Vir:'처녀', Vol:'날치', Vul:'여우',
};

const lines = JSON.parse(await input('constellations.lines.json')).features;
const vertices = new Set(lines.flatMap(g => g.geometry.coordinates.flat().map(xy => xy.join())));
const stars = [];
const indices = new Map();
for (const file of ['stars.6.json', 'stars.8.json']) {
  for (const { geometry, properties } of JSON.parse(await input(file)).features) {
    const key = geometry.coordinates.join();
    if (indices.has(key) || (file === 'stars.8.json' && !vertices.has(key))) continue;
    indices.set(key, stars.length);
    stars.push([...geometry.coordinates, properties.mag, Math.round(Number(properties.bv) * 100) / 100]);
  }
}

// Serpens consists of two separate parts. Never add a connecting segment.
const groups = new Map();
for (const { id, geometry, properties } of lines) {
  if (!names[id]) throw new Error('Missing name for ' + id);
  const figure = groups.get(id) ?? { id, name: names[id] + '자리', rank: +properties.rank, paths: [] };
  for (const path of geometry.coordinates) {
    figure.paths.push(path.map(xy => {
      const index = indices.get(xy.join());
      if (index === undefined) throw new Error('Missing star in ' + id);
      return index;
    }));
  }
  groups.set(id, figure);
}
const rows = data => Array.from(data, row => JSON.stringify(row)).join(',\n');
const data = '{"stars":[\n' + rows(stars) + '\n],"figures":[\n' + rows(groups.values()) + '\n]}\n';
const credits = `Today's Sky | Stars and constellation figures

The star catalogue and figures were adapted from D3-Celestial by Olaf Frohn.
https://github.com/ofrohn/d3-celestial/tree/${revision}/data

Positions (J2000 right ascension and declination in degrees), apparent magnitudes
and rounded B-V colours are from stars.6.json plus three line vertices from
stars.8.json. Source: XHIP, Anderson & Francis (2012), VizieR V/137D.
Paths are indexed from constellations.lines.json, based on IAU charts with
modifications by Olaf Frohn. Connecting lines are illustrative.

Korean names were checked against KASI's 2024 Astronomical Almanac, pp. 191-193.
https://www.kasi.re.kr/file/1698036056805_1.pdf#page=192

Sidereal time and local coordinates
https://aa.usno.navy.mil/faq/GAST
https://aa.usno.navy.mil/faq/alt_az
https://ntrs.nasa.gov/api/citations/19950016436/downloads/19950016436.pdf#page=43

${await input('LICENSE')}`;
await writeFile('lib/sky-catalogue.json', data);
await writeFile('public/stars/credits.txt', credits);
console.log(stars.length + ' stars, ' + groups.size + ' figures');
