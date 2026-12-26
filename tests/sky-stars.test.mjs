import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as time from '../lib/sky-time.ts';
import * as sky from '../lib/sky-stars.ts';

const evening = { lat: 37.32, lng: 126.83, instant: Date.parse('2026-12-26T13:15Z') };
const catalog = async () => JSON.parse(await readFile(new URL('../lib/sky-catalogue.json', import.meta.url), 'utf8'));

test('manual time follows the local date and corrects for offset changes', () => {
  const at = (date, zone, minute) => {
    const local = time.clockAt(new Date(date), zone);
    const selection = time.timelineForDate(local.date, zone)(minute);
    return new Date(selection.instant).toISOString().slice(0,16);
  };
  assert.equal(at('2026-12-26T15:02:47Z','Asia/Seoul',1335),'2026-12-27T13:15');
  assert.equal(at('2026-12-26T04:00Z','Asia/Kathmandu',0),'2026-12-25T18:15');
  assert.equal(at('2026-03-08T19:00Z','America/New_York',60),'2026-03-08T06:00');
  assert.equal(at('2026-11-01T04:30Z','America/New_York',1200),'2026-11-02T01:00');
  assert.equal(at('2026-11-01T05:59Z','America/New_York',90),'2026-11-01T05:30');
  assert.equal(at('2026-11-01T06:30Z','America/New_York',90),'2026-11-01T05:30');
  assert.equal(at('2026-03-08T19:00Z','America/New_York',150),'2026-03-08T07:00');
});

test('scrubbing forward cannot reverse stars across a gap or a repeated interval', () => {
  for (const [date,zone] of [['2026-03-08','America/New_York'],['2026-11-01','America/New_York'],
    ['2026-10-04','Australia/Lord_Howe'],['2026-12-26','Asia/Seoul']]) {
    const resolve = time.timelineForDate(date, zone);
    let previous = -Infinity;
    for (let minute=0; minute<1440; minute++) {
      const selection = resolve(minute);
      assert.ok(selection.instant >= previous);
      assert.ok(selection.minute >= minute);
      previous = selection.instant;
    }
  }
  const resolve = time.timelineForDate('2026-03-08','America/New_York');
  assert.equal(resolve(179).minute,180);
  assert.equal(resolve(179,true).minute,119);
  const halfHour = time.timelineForDate('2026-10-04','Australia/Lord_Howe');
  assert.equal(halfHour(125).minute,150);
  assert.equal(halfHour(125,true).minute,119);
});

test('all constellation paths refer to real and credited star entries', async () => {
  const { stars, figures } = await catalog();
  assert.equal(stars.length, 5047);
  assert.equal(new Set(figures.map(f => f.id)).size, 88);
  assert.equal(figures.find(f => f.id === 'Ori').name, '오리온자리');
  assert.equal(figures.find(f => f.id === 'Gem').name, '쌍둥이자리');
  const sources = await readFile(new URL('../public/stars/credits.txt', import.meta.url), 'utf8');
  assert.match(sources, /Olaf Frohn/);
  assert.match(sources, /XHIP/);
  for (const r of stars) {
    assert.ok(r.every(Number.isFinite));
    assert.ok(Math.abs(r[0]) <= 180 && Math.abs(r[1]) <= 90 && r[2] <= 7);
  }
  for (const f of figures) {
    assert.match(f.name, /^[가-힣]+자리$/);
    for (const path of f.paths) {
      assert.ok(path.length >= 2);
      for (const i of path) assert.ok(stars[i] && Number.isInteger(i));
    }
  }
});

test('winter star altitudes and azimuths match independent unrefracted reference positions', () => {
  const horizon = sky.horizonAt(evening);
  // Reference vectors from Astronomy Engine 2.1.19, EQJ -> HOR.
  for (const [ra,dec,alt,az] of [[84.0534,-1.2019,45.655,144.803],[101.2872,-16.7161,23.607,136.764],[37.95,89.264,37.924,359.811]]) {
    const { east,north,up } = horizon(ra,dec);
    assert.ok(Math.abs(Math.asin(up)*180/Math.PI - alt) < .03);
    assert.ok(Math.abs((Math.atan2(east,north)*180/Math.PI + 360)%360 - az) < .03);
    assert.ok(Math.abs(1-Math.hypot(east,north,up)) < 1e-9);
  }
});

test('equatorial meridian, right ascension wrap and local midnight have no jump', () => {
  const j2000 = { lat:0, lng:0, instant: Date.UTC(2000,0,1,12) };
  assert.ok(sky.horizonAt(j2000)(280.46061837,0).up > .999999);
  const before = sky.horizonAt({...evening, instant:Date.parse('2026-12-26T14:59Z')})(-179,15);
  const after = sky.horizonAt({...evening, instant:Date.parse('2026-12-26T15:00Z')})(181,15);
  const delta = Math.hypot(after.up-before.up,after.east-before.east,after.north-before.north);
  assert.ok(delta > .004 && delta < .0045);
});

const phone = {
  width:390, height:844,
  avoid:[
    {x:0,y:0,width:390,height:74},
    {x:21,y:140,width:150,height:125},
    {x:0,y:670,width:390,height:174},
    {x:100,y:470,width:64,height:64},
  ],
};

test('projection discards the far side and stars below the horizon, including at the poles', () => {
  assert.equal(sky.projectStars([[0,-90,1,0]], evening, phone)[0], null);
  const zenith = sky.projectStars([[0,90,1,0]], { ...evening,lat:-90 }, phone);
  assert.equal(zenith[0],null);
  const [left,right] = sky.projectStars([[101.2872,-16.716,1,0],[-258.7128,-16.716,1,0]],evening,phone);
  assert.ok(left && right && left.x > phone.width/2);
  assert.ok(Math.hypot(left.x-right.x,left.y-right.y) < 1e-8);
  const later = sky.projectStars([[101.2872,-16.716,1,0]],{...evening,instant:evening.instant+1800000},phone)[0];
  assert.ok(later.x > left.x && later.y < left.y);
});

test('guides use the same points as the star field and include the winter patterns', async () => {
  const { stars,figures } = await catalog();
  const points = sky.projectStars(stars, evening, phone);
  const guides = sky.guideLayout(figures, points, phone);
  assert.deepEqual(guides.map(g => g.id).sort(), ['CMa','Gem','Ori']);
  for (const g of guides) {
    assert.ok(g.edges.length > 1);
    assert.ok(g.label && g.name);
    for (const [start,end] of g.edges) {
      assert.ok(points.includes(start) && points.includes(end) && start !== end);
    }
  }
});

test('lines crossing the clock or Moon are excluded even if both endpoints are clear', () => {
  const bounds = {width:390,height:844,avoid:[{x:110,y:260,width:20,height:60}]};
  const shape = [{id:'T',name:'시험자리',rank:2,paths:[[0,1]]}];
  const p = (x,y) => ({x,y,up:.8,mag:2,bv:.4});
  assert.equal(sky.guideLayout(shape,[p(35,280),p(345,310)],bounds).length,0);
  assert.equal(sky.guideLayout(shape,[p(35,280),p(345,100)],bounds).length,1);
  assert.equal(sky.guideLayout(shape,[p(35,280),null],bounds).length,0);
});

test('short, portrait and wide scenes have limited, disjoint names clear of controls', async () => {
  const { stars,figures } = await catalog();
  for (const [width,height,budget] of [[320,568,3],[390,844,3],[844,390,3],[568,320,2],[1440,900,5]]) {
    const avoid = [{x:0,y:0,width,height:56}, {x:13,y:72,width:130,height:90},
      {x:0,y:height-89,width,height:89}];
    const screen = {width,height,avoid};
    for (let offset=0; offset<24; offset+=2) {
      const points = sky.projectStars(stars,{...evening,instant:evening.instant+offset*3600000},screen);
      const guides = sky.guideLayout(figures, points, screen);
      assert.ok(guides.length > 0 && guides.length <= budget, [width,height,offset,guides.length].join('/'));
      const blocks = [...avoid];
      for (const {label} of guides) {
        assert.ok(label.x>0 && label.x+label.width<width && label.y>0 && label.y+label.height<height*.74);
        for (const r of blocks) assert.ok(label.x>r.x+r.width || r.x>label.x+label.width
          || label.y>r.y+r.height || r.y>label.y+label.height);
        blocks.push(label);
      }
    }
  }
});
