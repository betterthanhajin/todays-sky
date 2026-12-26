import { celestial } from "./sky-celestial";

export const vertex = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0., 1.); }
`;

// X and Y of the sun and moon use the same normalized presentation space as
// the horizon. Directions and distances below use square, aspect-correct units.
export const fragment = `
precision highp float;
uniform vec2 res, sun, moon;
uniform float time, day, clouds, drift, mist;
uniform sampler2D noiseMap;
const float horizon = .252;

float sat(float v) { return clamp(v, 0., 1.); }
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

${celestial}

// Low, slowly advecting banks of cumulus. Sample an actual cloud slab from
// front to back and attenuate direct light with an extra sample toward the sun.
float mass(vec3 p) {
  return noise3(p)*.58 + noise3(p*2.14+10.)*.28 + noise3(p*4.28-4.)*.14;
}
vec4 cloudBank(vec3 ray, vec3 light, vec3 sky, vec3 lit, vec3 shade, float cloudiness) {
  float elevation=max(.045,ray.y);
  float first=.83/elevation;
  float stepLen=.48/(elevation*10.);
  vec3 wind=vec3(-time*.006-spin.y*.48,6.1,spin.x*.32);
  vec4 result=vec4(0.);
  float cover=mix(.625,.30,pow(cloudiness,.83));
  float rnd=hash(gl_FragCoord.xy);
  for(int i=0;i<10;i++) {
    float h=(float(i)+.18+rnd*.63)/10.;
    vec3 p=ray*(first+h*.48/elevation);
    vec3 v=p*vec3(1.45,2.6,1.52)+wind;
    float base = mass(v);
    float profile = 4.*h*(1.-h);
    float density=base-cover-(1.-profile)*.20;
    if(density>-.037) {
      density+=(noise3(v*8.9)*.067+noise3(v*18.3)*.034-.05);
      if (density>0.) {
        float occlusion=max(0.,mass(v+light*.25)-cover-.2*(1.-profile));
        float sunlight=exp(-occlusion*7.8) * (.49+.51*h);
        float edges=pow(sat(1.-density*5.2),3.);
        vec3 color=mix(shade,lit,sat(sunlight+.34*edges));
        float alpha=1.-exp(-density*stepLen*10.);
        result+=vec4(color*alpha,alpha)*(1.-result.a);
        if(result.a>.986) break;
      }
    }
  }
  float fade=exp(-first*.038)*smoothstep(0.,.07,ray.y);
  return vec4(mix(sky*result.a,result.rgb,fade)*fade,result.a*fade);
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
  float twilight=exp(-abs(sunH)*13.);
  float blueHour=exp(-abs(sunH+.061)*23.);
  float visible=smoothstep(-.083,.025,sunH);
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
  sky=mix(sky,max(sky,vec3(1.4,1.29,1.05)),(1.-smoothstep(sunRadius-.001,sunRadius+.001,dist))*smoothstep(-.036,-.01,sunH));

  vec3 ray=normalize(vec3(q.x,up+.032,.592));
  vec3 light=normalize(vec3((sun.x-.5)*ratio.x,max(.025,sunH),.592));
  vec3 lit=mix(vec3(.17,.248,.37),vec3(1.03,1.015,.99),day);
  lit=mix(lit,vec3(1.125,.64,.399),warmth*.95);
  vec3 shade=mix(vec3(.044,.076,.145),vec3(.553,.653,.782),day);
  shade=mix(shade,vec3(.369,.322,.469),twilight*.76);
  lit*=1.-clouds*.145;
  shade*=1.-clouds*.18;
  float overcast=smoothstep(.60,1.,clouds);
  sky=mix(sky,shade*1.09,overcast*.55);
  if(up>-.034) {
    vec2 high=vec2(q.x*2.-spin.y*.55-time*.002,up*9.)+32.;
    float streaks=fbm(high+fbm(high*.51)*2.);
    sky=mix(sky,lit,smoothstep(.47,.79,streaks)*(.17+.21*clouds)*smoothstep(0.,.28,up));
    vec4 volume=cloudBank(ray,light,sky,lit,shade,clouds);
    sky=mix(sky,volume.rgb+sky*(1.-volume.a),.32+.68*smoothstep(.0,.55,clouds));
  }

  // Overlapping, hazier distant ridges anchor the horizon. The sun sets
  // behind the furthest ridge, the foreground stays dark under the controls.
  if(uv.y<.378) {
    float x=q.x;
    float a=.244+(ridge(x*4.6+12.,31.56)-.48)*.091;
    float b=.206+(ridge(x*2.8+4.,54.)-.48)*.139;
    float c=.124+(ridge(x*2.65+8.,14.)-.45)*.18;
    float d=.054+(ridge(x*1.69+5.,17.5)-.49)*.137;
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
