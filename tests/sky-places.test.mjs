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
