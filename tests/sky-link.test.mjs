import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPlaces, findPlaceById, placeQueryId } from '../lib/sky-places.ts';
import { readSkyLink, resolveSkyLink, skyLinkURL, skyInCity } from '../lib/sky-link.ts';

const origin = 'https://sky.example';
const ny = { id: 5128581, name: '뉴욕', zone: 'America/New_York', lat: 40.71, lng: -74.01, area: '미국' };
const july = { id: ny.id, instant: Date.parse('2026-07-28T02:00:00Z'), guides: true };
const parse = url => readSkyLink(new URL(url).hash);

test('a shared address includes only the catalogue ID, UTC minute and guide flag', () => {
  const url = skyLinkURL(origin + '/?globe=2&other=text#old', { ...ny, ...july, note: 'private' });
  assert.equal(url, origin + '/#sky=5128581.29753400.1');
  assert.deepEqual(parse(url), july);
  assert.deepEqual(resolveSkyLink(parse(url), ny), {
    place: ny, date: '2026-07-27', minute: 1320, instant: july.instant, guides: true,
  });
  assert.equal(skyLinkURL(origin, { lat: 37.32, lng: 126.83, instant: july.instant, guides: false }), null);
  assert.equal(skyLinkURL(origin, { ...july, instant: NaN }), null);
  assert.equal(skyLinkURL(origin, { ...july, instant: july.instant + 1 }), null);
  assert.equal(skyLinkURL(origin, { ...july, guides: 'true' }), null);
  assert.equal(skyLinkURL(origin, { ...july, id: -1 }), null);
});

test('unknown, oversized, malformed and ambiguous values fail closed', () => {
  for (const data of [
    '', '#sky=', '#sky=-1.1.0', '#sky=0.0.0', '#sky=12.0.2', '#sky=12.0.1#sky=3.2.1',
    '#sky=1.-0.0', '#sky=02.123.0', '#sky=2.01.0', '#sky=1.123.1&extra=1', '#sky=1.1.1 ',
    '#sky=1.99999999.0', '#sky=1.1e4.0', '#sky=1.+1.0', '#sky=123456789.12.0',
    '#sky=12.123.1\n', '#sky=' + '1234'.repeat(300),
  ]) assert.equal(readSkyLink(data), null, data.slice(0, 32));
  assert.equal(resolveSkyLink(july, { ...ny, id: 1 }), null);
  assert.equal(resolveSkyLink(july, { ...ny, zone: 'Unknown/Place' }), null);
  assert.equal(resolveSkyLink(july, null), null);
});

test('catalogue lookup returns namesakes by id and no invented locations', async () => {
  const city = await findPlaceById(ny.id);
  assert.deepEqual(city, (await findPlaces('New York, USA'))[0]);
  assert.equal((await findPlaceById(8393792)).name, '안산');
  assert.equal(await findPlaceById(99999999), null);
  assert.equal(placeQueryId(new URLSearchParams('id=5128581')), ny.id);
  for (const q of ['id=', 'id=-1', 'id=12&id=13', 'id=01', 'id=2.3', 'id=1&q=US', 'id=1e4', 'id=123456789']) {
    assert.equal(placeQueryId(new URLSearchParams(q)), null, q);
  }
});

test('the second occurrence of a repeated New York hour stays an hour apart', () => {
  const views = ['05', '06'].map(hour => {
    const instant = Date.parse('2026-11-01T' + hour + ':30:00Z');
    const decoded = parse(skyLinkURL(origin, { ...july, instant }));
    return resolveSkyLink(decoded, ny);
  });
  assert.deepEqual(views.map(v => [v.date, v.minute]), [['2026-11-01', 90], ['2026-11-01', 90]]);
  assert.equal(views[1].instant - views[0].instant, 3600000);
});

test('sharing a public city in place of GPS preserves midnight and rejects impossible wall times', async () => {
  const sydney = await findPlaceById(2147714);
  const view = skyInCity(sydney, '2028-02-29', 0, false);
  assert.equal(view.instant, Date.parse('2028-02-28T13:00Z'));
  assert.equal(view.guides, false);
  const link = skyLinkURL(origin, { id: sydney.id, instant: view.instant, guides: false });
  assert.deepEqual(resolveSkyLink(parse(link), sydney), view);
  assert.equal(skyInCity(ny, '2026-03-08', 150, true), null);
  assert.equal(skyInCity(ny, '2027-02-29', 0, true), null);
  assert.equal(skyInCity(ny, '2027-02-28', 1440, true), null);
  assert.equal(skyInCity(ny, '2027-02-28', -1, true), null);
});

test('year limits apply in local time, even when the UTC year differs', () => {
  for (const [zone, date, minute] of [
    ['Asia/Seoul', '1900-01-01', 0], ['Pacific/Honolulu', '2100-12-31', 1439],
    ['Pacific/Kiritimati', '2027-01-01', 0], ['Asia/Kathmandu', '1969-12-31', 5],
    ['UTC', '1970-01-01', 0],
  ]) {
    const place = { ...ny, zone };
    const view = skyInCity(place, date, minute, true);
    const link = skyLinkURL(origin, { ...july, instant: view.instant });
    assert.deepEqual(resolveSkyLink(parse(link), place), view);
  }
  assert.equal(resolveSkyLink({ ...july, instant: Date.parse('2101-01-01T20:00Z') }, ny), null);
});
