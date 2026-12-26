import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cameraAxes, globePoint, globeProject, panGlobe, scaleGlobe, turnAngle, sunlight, pinLayout,
} from '../lib/sky-globe.ts';

const home = { lat: 37.32, lng: 126.83, zoom: 1 };
const zero = { lat: 0, lng: 0, zoom: 1 };
const almost = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, x + ' != ' + y);

test('front, horizon, back and the canvas use the same north-up camera', () => {
  const axes = cameraAxes(zero);
  const center = globeProject(axes, zero);
  almost(center.x, 0); almost(center.y, 0); almost(center.depth, 1);
  almost(globeProject(axes, {lat: 0, lng: 90}).x, 1);
  almost(globeProject(axes, {lat: 90, lng: 0}).y, -1);
  assert.ok(globeProject(axes, {lat: 0, lng: 180}).depth < 0);
  assert.equal(globePoint(axes, .9, .8), null);
});

test('a tap resolves to the projected location, including around the seam and poles', () => {
  for (const view of [home, {lat: -63,lng:-179.99}, {lat:87,lng:179.99},zero]) {
    const axes = cameraAxes(view);
    for (const [x,y] of [[0,0],[.7,.1],[-.1,-.45],[.15,.93],[-.55,.61]]) {
      const p = globePoint(axes,x,y);
      assert.ok(p && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180);
      const back = globeProject(axes,p);
      almost(back.x,x);almost(back.y,y);
    }
  }
  assert.equal(turnAngle(179,-179),2);
  assert.equal(turnAngle(-179,179),-2);
});

test('drag direction follows the finger, zoom preserves scale limits and poles do not flip', () => {
  const moved = panGlobe(home,40,30,160);
  const pin = globeProject(cameraAxes(moved),home);
  assert.ok(pin.x > 0 && pin.y > 0);
  assert.ok(Math.abs(panGlobe(home,-100000,100000,170).lat) <= 89);
  assert.ok(Math.abs(panGlobe(home,-100000,100000,170).lng) <= 180);
  assert.equal(scaleGlobe(home,0).zoom,1);
  assert.equal(scaleGlobe(home,1000).zoom,5);
  assert.equal(scaleGlobe(home,2).zoom,2);
  assert.deepEqual(panGlobe(home,1,0,0),home);
});

test('daylight direction follows UTC, solstices and the date line', () => {
  const noon = s => sunlight(Date.parse(s));
  const [x,y,z] = noon('2028-03-20T12:00Z');
  almost(Math.hypot(x,y,z),1);
  assert.ok(Math.abs(y)<.02 && z>.99);
  assert.ok(noon('2026-06-21T12:00Z')[1]>.39);
  assert.ok(noon('2026-12-21T00:00Z')[1]<-.39);
  assert.ok(noon('2026-12-21T00:00Z')[2]<-.90);
  assert.ok(noon('2026-03-20T06:00Z')[0]>.99);
});

test('city buttons prioritize the selection, never overlap or show distant-side cities', () => {
  const places = Array.from({length:60},(_,i)=>({id:i,name:'도시'+i,lat:i%7*18-50,lng:(i*39%206)-103}));
  const chosen = { ...zero, id:999, name:'중심' };
  const rear = { ...chosen, lng:180, id:1000 };
  for(const [width,height,radius] of [[285,280,125],[400,420,180],[550,290,240]]) {
    const pins=pinLayout([rear,...places],chosen,zero,width,height,radius);
    assert.equal(pins[0].city.id,chosen.id);
    assert.ok(!pins.some(p=>p.city.id===rear.id));
    assert.ok(pins.length>=2 && pins.length<=9);
    for(const [i,a] of pins.entries()) {
      assert.ok(a.width>=44 && a.x>=a.width/2 && a.x<=width-a.width/2);
      assert.ok(a.y>=22 && a.y<=height-22);
      for(const b of pins.slice(0,i)) assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2 || Math.abs(a.y-b.y)>=44);
    }
  }
});

test('nearby Japanese cities can be reached from the initial phone view without covering Ansan', () => {
  const start = { ...home, id: 0, name: '안산' };
  const capital = { lat:37.57,lng:126.98,id:1,name:'서울' };
  const tokyo = { lat:35.69,lng:139.69,id:2,name:'도쿄' };
  const shanghai = { lat:31.23,lng:121.47,id:3,name:'상하이' };
  const pinList = [capital, tokyo, shanghai];
  for (const [width, height, radius] of [[320,300,132],[390,500,174],[390,500,261]]) {
    const pins = pinLayout(pinList, start, home, width, height, radius);
    assert.deepEqual(pins.slice(0, 2).map(pin => pin.city.id), [0, 2]);
    const [a, b] = pins;
    assert.ok(b.x - a.x >= (a.width+b.width)/2);
    assert.ok(Math.abs(b.pointX-b.x) <= b.width/2 - 2);
    assert.ok(b.pointX > a.pointX);
  }
});
