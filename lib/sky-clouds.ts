import { atmosphere } from "./sky-shader";

// Each ray passes through a low, thick cumulus layer and distant cirrus.
// Marching into a smaller render target keeps the cost off the pixel grid
// used for the Moon and stars. Both layers use the same observer in space.
export const cloudFragment = `
${atmosphere}

float weather(vec3 p) {
  return .595*noise3(p)+.275*noise3(p*2.09+13.4)+.13*noise3(p*4.27-12.7);
}

vec4 cumulus(vec3 origin, vec3 ray, vec3 light, vec3 lit, vec3 shade, float rim) {
  const int samples=17;
  float elevation=max(.08,ray.y);
  float first=(.82-origin.y)/elevation;
  float path=.54/elevation;
  float segment=path/float(samples);
  vec3 wind=vec3(-time*.038-spin.y*.88,5.61+.018*spin.x,spin.x*.62+time*.0031);
  vec3 stretch=vec3(1.62,2.2,1.62);
  float threshold=mix(.652,.292,pow(clouds,.8));
  float jitter=.28+.44*hash(gl_FragCoord.xy);
  vec4 sum=vec4(0.);
  for(int i=0;i<samples;i++) {
    float h=(float(i)+jitter)/float(samples);
    vec3 p=(origin+ray*(first+h*path))*stretch+wind;
    float profile=.19*pow(abs(h*2.-1.),2.);
    float boundary=threshold+profile;
    float density=weather(p)-boundary;
    if(density<-.05) continue;
    density+=(noise3(p*8.73)-.5)*.069+(noise3(p*17.1+5.)-.5)*.031;
    if(density<=0.) continue;

    // A short second march towards the light gives the billows shadowed
    // bases and bright edges. The distant sample needs less detail.
    float shadow=max(0.,weather(p+light*.19)-boundary)*.72
      +max(0.,noise3(p+light*.48)-boundary)*.44;
    float scatter=exp(-shadow*10.2)*(.39+.61*h);
    float fringe=pow(sat(1.-density*6.),3.);
    float brightness=sat(.11*h+scatter+.32*fringe+.22*rim);
    vec3 color=mix(shade,lit,brightness);
    color+=lit*rim*fringe*.52;
    float alpha=1.-exp(-density*segment*19.);
    sum+=vec4(color,1.)*alpha*(1.-sum.a);
    if(sum.a>.985) break;
  }
  // Leave clearer air between the horizon and distant banks.
  float rangeFade=exp(-first*.076)*smoothstep(.075,.195,ray.y);
  return sum*rangeFade*mix(.42,1.,smoothstep(.0,.31,clouds));
}

void main() {
  vec2 uv=gl_FragCoord.xy/res;
  vec2 ratio=vec2(res.x/res.y,1.);
  float up=uv.y-horizon;
  if(up<-.024) { gl_FragColor=vec4(0.); return; }
  vec3 ray=normalize(vec3((uv.x-.5)*ratio.x,up+.078,.78));
  vec3 origin=vec3(eye.x*.108,-eye.y*.043,eye.y*.036);
  float sunH=sun.y-horizon;
  float moonH=moon.y-horizon;
  float moonlight=smoothstep(-.03,.085,moonH)*(.5+.5*lunarLight.z);
  float solar=smoothstep(.0,.6,day);
  vec2 lamp=mix(moon,sun,solar);
  vec3 light=normalize(vec3((lamp.x-.5)*ratio.x,max(.075,lamp.y-horizon),.78));
  float forward=max(0.,dot(ray,light));
  float rim=pow(forward,28.)*mix(moonlight,1.,solar);
  float warmth=solarFade()*exp(-abs(sunH)*10.)*(.54+.46*exp(-abs(sun.x-uv.x)*ratio.x*3.));
  float grey=smoothstep(.55,.98,clouds);
  vec3 lit=mix(vec3(.15,.207,.326)+vec3(.18,.24,.32)*moonlight*(.34+.66*rim),
    vec3(1.07,1.065,1.036),smoothstep(.03,.96,day));
  lit=mix(lit,vec3(1.20,.662,.39),warmth*.96);
  vec3 shade=mix(vec3(.034,.059,.111),vec3(.46,.604,.77),day);
  shade=mix(shade,vec3(.385,.271,.432),warmth*.83);
  shade=mix(shade,mix(vec3(.042,.075,.128),vec3(.392,.496,.61),day),grey*.78);
  lit*=1.-grey*.178;

  vec4 low=cumulus(origin,ray,light,lit,shade,rim);
  // A thin, high cloud deck advects independently of the billows below.
  vec3 high=origin+ray*((2.96-origin.y)/max(.10,ray.y));
  vec2 t=high.xz*vec2(.59,1.28)+vec2(-time*.013-spin.y*.38,spin.x*.4)+32.;
  float wisps=fbm(t+fbm(t*.61)*1.83);
  float opacity=smoothstep(.428,.729,wisps)*(.25+.33*clouds)*smoothstep(.06,.27,up);
  vec3 silk=mix(shade,lit,.71+.25*rim);
  gl_FragColor=low+(1.-low.a)*vec4(silk*opacity,opacity);
}
`;
