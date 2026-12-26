import { celestial } from "./sky-celestial";

export const vertex = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0., 1.); }
`;

// X and Y of the sun and moon use the same normalized presentation space as
// the horizon. Directions and distances below use square, aspect-correct units.
export const atmosphere = `
precision highp float;
uniform vec2 res, sun, moon, spin, eye;
uniform vec3 lunarLight;
uniform float time, day, clouds, mist;
uniform sampler2D noiseMap;
const float horizon = .252;

float sat(float v) { return clamp(v, 0., 1.); }
// The vertical arc is shortened on phones. Keep the end of twilight tied
// to local daylight, independent of the projected distance to the ridge.
float solarFade() { return smoothstep(0.,.28,day); }
float hash(vec2 p) {
  vec3 v = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}

// The texture packs adjacent slices into separate channels. Hardware
// filtering supplies four neighbours on each slice with one texture read.
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f*f*(3.-2.*f);
  vec2 t = texture2D(noiseMap, (i.xy + vec2(37.,17.)*i.z + f.xy + .5) / 256.).rg;
  return mix(t.r, t.g, f.z);
}
float n(vec2 p) { return texture2D(noiseMap, (p+.5)/256.).r; }
float fbm(vec2 p) {
  mat2 rot = mat2(1.73,1.12,-1.12,1.73);
  float f = .51*n(p);
  p = rot*p; f += .25*n(p);
  p = rot*p; f += .135*n(p);
  p = rot*p; f += .07*n(p);
  p = rot*p; f += .035*n(p);
  return f;
}

`;

export const fragment = `
${atmosphere}
${celestial}
uniform sampler2D cloudLayer;
uniform vec4 meteorTrack;
uniform vec2 meteorGlow;

// Distances in device pixels keep the narrow streak round on every screen.
vec3 shootingStar(vec2 uv) {
  vec2 offset=(uv-meteorTrack.xy)*res;
  vec2 trail=(meteorTrack.zw-meteorTrack.xy)*res;
  float t=sat(dot(offset,trail)/max(dot(trail,trail),.001));
  vec2 nearest=offset-trail*t;
  float scale=clamp(res.y/820.,.94,2.);
  float d2=dot(nearest,nearest)/(scale*scale);
  if(d2>400.) return vec3(0.);
  float head2=dot(offset,offset)/(scale*scale);
  float width=mix(.95,.48,t);
  float wake=pow(1.-t,1.45)*(exp(-d2/(width*width))+.17*exp(-d2/13.));
  float tip=meteorGlow.y*(1.24*exp(-head2/2.8)+.27*exp(-head2/38.)+.055*exp(-head2/124.));
  return meteorGlow.x*(vec3(.73,.86,1.)*wake+vec3(1.,.965,.89)*tip);
}

float ridge(float x, float seed) {
  vec2 p=vec2(x,seed);
  return n(p)*.49+n(p*2.13)*.244+n(p*4.67)*.13+n(p*10.2)*.07
    +n(p*22.3)*.035+n(p*50.7)*.019+n(p*121.)*.012;
}

void main() {
  vec2 uv=gl_FragCoord.xy/res;
  vec2 ratio=vec2(res.x/res.y,1.);
  vec2 q=(uv-.5)*ratio;
  float up=uv.y-horizon;
  vec2 solar=(uv-sun)*ratio;
  vec2 lunar=(uv-moon)*ratio;
  float dist=length(solar);
  float sunH=sun.y-horizon;
  float twilight=exp(-abs(sunH)*13.)*solarFade();
  float blueHour=exp(-abs(sunH+.061)*23.)*smoothstep(0.,.12,day);
  float visible=smoothstep(-.083,.025,sunH)*solarFade();
  float strength=smoothstep(-.17,.18,sunH);
  float height=sat(up/.748);
  float haze=exp(-max(0.,up)*4.1);
  float local=exp(-abs(solar.x)*2.8);
  float warmth=twilight*(.25+.75*local);
  vec3 zenith=mix(vec3(.10,.195,.397),vec3(.068,.325,.675),smoothstep(.42,1.,day));
  vec3 edge=mix(vec3(.99,.589,.405),vec3(.812,.907,.983),smoothstep(.45,.98,day));
  vec3 sky=mix(zenith,edge,exp(-height*2.62));
  vec3 duskHigh=mix(vec3(.17,.204,.42),vec3(.25,.385,.59),day);
  vec3 duskLow=mix(vec3(.926,.48,.468),vec3(1.,.658,.30),local);
  vec3 sunset=mix(duskHigh,duskLow,exp(-height*4.));
  sunset+=vec3(.24,.07,.071)*exp(-abs(up-.088)*7.)*(.5+.5*local);
  sky=mix(sky,sunset,twilight);
  vec3 night=day<.68 ? nightSky(q,lunar,up) : vec3(0.);
  sky=mix(night,sky,smoothstep(.0,.68,day));
  sky+=vec3(.24,.083,.128)*blueHour*haze;
  sky+=vec3(.28,.163,.036)*warmth*haze;
  float solarGlow=.255*exp(-dist*4.7)+.26*exp(-dist*12.)+.53*exp(-dist*43.);
  vec3 sunColor=mix(vec3(1.,.59,.24),vec3(1.,.96,.86),smoothstep(-.05,.18,sunH));
  sky+=sunColor*solarGlow*visible;
  float sunRadius=mix(.023,.016,strength);
  sky=mix(sky,max(sky,vec3(1.4,1.29,1.05)),(1.-smoothstep(sunRadius-.001,sunRadius+.001,dist))*smoothstep(-.036,-.01,sunH)*solarFade());

  if(meteorGlow.x>0.) sky+=shootingStar(uv);

  // Cloud RGB is premultiplied, so a bright point behind a bank dims
  // in proportion to its remaining light transmission.
  vec4 vapor=texture2D(cloudLayer,uv);
  vec3 ambient=mix(vec3(.068,.106,.164),vec3(.54,.635,.742),day);
  sky=mix(sky,ambient,.72*smoothstep(.61,1.,clouds));
  sky=sky*(1.-vapor.a)+vapor.rgb;

  // Overlapping, hazier distant ridges anchor the horizon. The sun sets
  // behind the furthest ridge, the foreground stays dark under the controls.
  if(uv.y<.378) {
    float x=q.x;
    float a=.244+(ridge(x*4.6+12.,31.56)-.48)*.091;
    float b=.206+(ridge((x+eye.x*.0012)*2.8+4.,54.)-.48)*.139;
    float c=.124+(ridge((x+eye.x*.0028)*2.65+8.,14.)-.45)*.18;
    float d=.054+(ridge((x+eye.x*.005)*1.69+5.,17.5)-.49)*.137;
    vec3 far=mix(vec3(.047,.082,.163),vec3(.38,.504,.62),day);
    far+=vec3(.27,.064,.04)*warmth;
    vec3 near=mix(vec3(.009,.020,.049),vec3(.071,.154,.216),day);
    float aa=1.2/res.y;
    sky=mix(sky,far+(1.-smoothstep(.0,.058,a-uv.y))*.034,1.-smoothstep(a-aa,a+aa,uv.y));
    sky=mix(sky,mix(near,far,.58),1.-smoothstep(b-aa,b+aa,uv.y));
    sky=mix(sky,mix(near,far,.23),1.-smoothstep(c-aa,c+aa,uv.y));
    sky=mix(sky,near*.72,1.-smoothstep(d-aa,d+aa,uv.y));
  }
  float fog=smoothstep(.0,.8,mist)*(.09+.35*haze);
  sky=mix(sky,mix(vec3(.18,.227,.308),vec3(.79,.80,.82),day),fog);
  sky+=vec3((hash(gl_FragCoord.xy+31.)-.5)/255.);
  gl_FragColor=vec4(sky,1.);
}
`;
