import test from 'node:test';
import assert from 'node:assert/strict';
import { findPlaces, queryText } from '../lib/sky-places.ts';

const first = async query => (await findPlaces(query))[0];

test('short Korean city names find populated places with rounded coordinates', async () => {
  const cases = [
    ['서울', 37.57, 126.98], ['부산', 35.16, 129.07], ['제주시', 33.5, 126.52],
    ['안산', 37.32,126.83], ['강릉',37.75,128.88], ['경기도',37.6,127.25],
  ];
  for (const [query,lat,lng] of cases) {
    const hit = await first(query);
    assert.equal(hit?.zone,'Asia/Seoul',query);
    assert.ok(Math.abs(hit.lat-lat)<.12 && Math.abs(hit.lng-lng)<.12,JSON.stringify(hit));
    assert.equal(+hit.lat.toFixed(2),hit.lat);
    assert.equal(+hit.lng.toFixed(2),hit.lng);
    assert.match(hit.area,/대한민국/);
  }
  assert.match((await first('제주')).name,/제주/);
  assert.match((await first('제주도')).name,/제주/);
  assert.match((await first('강원도')).name,/강원/);
  assert.equal((await first('서울특별시')).name,'서울');
});

test('country, city, district and province terms can be combined in either order', async () => {
  for (const term of ['강남구','서울 강남','서울시 강남구','Gangnam-gu','강남 서울']) {
    const hit = await first(term);
    assert.equal(hit?.name,'강남구',term);
    assert.match(hit.area,/서울/);
  }
  assert.match((await first('경기도 광주')).area,/경기/);
  assert.match((await first('안산 상록구')).area,/안산/);
  assert.match((await first('성남 분당')).area,/성남/);
  const gwangju = await findPlaces('광주');
  assert.ok(gwangju.some(p => /경기/.test(p.area)));
  assert.ok(gwangju.some(p => p.name==='광주' && p.lat < 36));
  const london = await findPlaces('London');
  assert.match(london[0].area,/영국/);
  assert.ok(london.some(p => p.area.includes('캐나다')));
  assert.match((await first('London, Canada')).area,/캐나다/);
  assert.match((await first('캐나다 런던')).area,/캐나다/);
});

test('country searches offer real cities, with each local timezone intact', async () => {
  for (const [name,city] of [['일본','도쿄'],['프랑스','파리'],['미국','뉴욕'],['영국','런던'],['한국','서울'],['Australia','시드니']]) {
    const matches = await findPlaces(name);
    assert.ok(matches.some(p=>p.name===city), name);
    assert.ok(matches.length>1 && matches.length<=10);
    assert.equal(new Set(matches.map(p=>p.id)).size,matches.length);
  }
  const cities = await findPlaces('미국');
  assert.ok(new Set(cities.map(p=>p.zone)).size>1);
});

test('common aliases, local scripts and accents resolve to the same city', async () => {
  for (const [name,other,zone] of [
    ['뉴욕',' new    york ','America/New_York'], ['도쿄','東京','Asia/Tokyo'],
    ['파리','PARIS','Europe/Paris'], ['시드니','sydNey','Australia/Sydney'],
    ['상파울루','sao paulo','America/Sao_Paulo'], ['서울','Seoul','Asia/Seoul'],
    ['오사카','Osaka','Asia/Tokyo'], ['LA','로스앤젤레스','America/Los_Angeles'],
  ]) {
    const a = await first(name), b = await first(other);
    assert.equal(a?.zone,zone,name);
    assert.equal(b?.id,a.id,other);
  }
});

test('search handles empty, malformed, excessively long and incomplete input', async () => {
  for (const bad of ['', ' ', '!', '@@@', 'ㅎ', null, 5, [], {}, 'x'.repeat(81)]) {
    assert.equal(queryText(bad),null,String(bad));
  }
  assert.deepEqual(await findPlaces('존재하지않는지명zzzzz'),[]);
  assert.equal(queryText('  New    York '),'New York');
  assert.ok((await findPlaces('도쿄'.normalize('NFD'))).length);
});

test('multiword city, region and country qualifiers stay together', async () => {
  for (const [query, city] of [
    ['New York, USA', '뉴욕'], ['New York City, United States', '뉴욕'],
    ['U.S.', '워싱턴 D.C.'], ['Los Angeles USA', '로스앤젤레스'], ['USA San Francisco', '샌프란시스코'],
    ['San Francisco California', '샌프란시스코'], ['Sydney New South Wales', '시드니'],
    ['Sydney, New South Wales, Australia', '시드니'], ['South Korea, Seoul', '서울'],
    ['서울강남구', '강남구'], ['안산시상록구', '상록구'], ['경기도광주', '광주시'],
  ]) assert.equal((await first(query))?.name, city, query);
  assert.deepEqual(await findPlaces('Paris, Japan'), []);
});

test('common destinations use current names and distinguish matches in the same region', async () => {
  assert.equal((await first('이스탄불')).name, '이스탄불');
  assert.equal((await first('인도네시아 발리')).name, '덴파사르');
  assert.equal((await first('발리')).zone, 'Asia/Makassar');
  assert.match((await first('남아프리카 공화국')).area, /남아공|남아프리카/);
  assert.equal((await first('울릉도')).name, '울릉군');
  assert.equal((await first('세종 전동면')).name, '전동면');
  for (const name of ['리옹', '브렌트우드', 'Hayes', 'Hanjishart']) {
    const places = await findPlaces(name);
    assert.ok(places.length > 0);
    assert.equal(new Set(places.map(p => p.name + p.area)).size, places.length, name);
  }
  const brentwood = await findPlaces('Brentwood California');
  assert.ok(brentwood.some(p => p.area.includes('Contra Costa')));
  assert.ok(brentwood.some(p => p.area.includes('Los Angeles')));
});

test('the initial globe exposes a bounded set of cities with the same ids as search', async () => {
  const { globeCities } = await import('../lib/sky-places.ts');
  const cities = await globeCities();
  assert.ok(cities.length >= 100 && cities.length <= 200);
  assert.equal(cities.length, new Set(cities.map(p => p.id)).size);
  for (const name of ['안산', '도쿄', '시드니', '뉴욕', '파리', '리마', '케이프타운', '트롬쇠']) {
    const city = await first(name);
    assert.deepEqual(cities.find(p => p.id === city.id), city);
  }
  assert.ok(JSON.stringify(cities).length < 32000);
});

test('tapping an unlabelled region uses the nearest real location and respects the ocean', async () => {
  const { nearestPlace } = await import('../lib/sky-places.ts');
  for (const name of ['상록구', '서울', '도쿄', '라파스', '레이캬비크', '카트만두', '몬트리올']) {
    const city = await first(name);
    const found = await nearestPlace(city.lat, city.lng);
    assert.equal(found.place.lat, city.lat);
    assert.equal(found.place.lng, city.lng);
    assert.equal(found.km, 0);
  }
  assert.equal(await nearestPlace(0, -145), null);
  assert.equal(await nearestPlace(-88, -60), null);
  assert.equal(await nearestPlace(180, 15), null);
  assert.equal(await nearestPlace(NaN, 0), null);
  const near = await nearestPlace(-16.75, -179.99);
  assert.ok(near && near.km < 220 && near.place.lng > 170);
});

test('map taps and search ignore source annotations for duplicate towns', async () => {
  const { nearestPlace } = await import('../lib/sky-places.ts');
  const match = await nearestPlace(42.39, -83.3);
  assert.equal(match.place.name, 'Redford');
  assert.equal(match.place.id, 5006917);
  const results = await findPlaces('Redford');
  assert.ok(results.every(p => !/DUPLICATE OF|https?:/i.test(p.name)));
});
