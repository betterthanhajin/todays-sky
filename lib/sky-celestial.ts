// The camera looks through a fixed window. Project each ray onto a distant
// spinning celestial sphere. Translating the observer does not move the stars.
export const celestial = `
uniform float lunarRadius, mapsReady, catalogueReady;
uniform sampler2D albedoMap, elevationMap, stellarMap;
const float tau = 6.28318530718;

vec3 starField(vec2 spherical, float latitudeScale, float count, float threshold, float size) {
  vec2 p=spherical*count;
  vec2 cell=floor(p);
  cell.x=mod(cell.x,count);
  float k=hash(cell+count);
  if(k<threshold) return vec3(0.);
  vec2 center=vec2(hash(cell+12.79),hash(cell+5.51))*.66+.17;
  vec2 offset=(fract(p)-center)*vec2(latitudeScale,1.);
  float d=length(offset)*(tau*res.y/count);
  float magnitude=(k-threshold)/(1.-threshold);
  float power=magnitude*magnitude*magnitude;
  float radius=size*clamp(res.y/1030.,.84,1.44);
  float glow=exp(-d*d/(radius*radius))+.085*exp(-d*.68/radius);
  vec3 tint=mix(vec3(.61,.77,1.),vec3(1.,.91,.75),hash(cell+67.5));
  float flicker=.88+.12*sin(time*(.7+1.5*power)+cell.y+k*122.);
  return tint*glow*(.19+power)*flicker;
}

vec3 starlight(vec2 q, float up) {
  vec3 ray=normalize(vec3(q.x,up,.94));
  ray.xy=mat2(.929,.370,-.370,.929)*ray.xy;
  ray.xz=mat2(spin.x,-spin.y,spin.y,spin.x)*ray.xz;
  vec3 stars;
  if(catalogueReady>.5) {
    vec2 uv=gl_FragCoord.xy/res;
    vec4 point=texture2D(stellarMap,vec2(uv.x,1.-uv.y));
    float twinkle=.94+.06*sin(1.45*time+uv.x*69.+uv.y*97.);
    stars=point.rgb*point.a*twinkle;
  } else {
    // The original field is a fallback if no catalogue texture is available.
    vec2 dome=vec2(atan(ray.x,ray.z),asin(clamp(ray.y,-1.,1.)))/tau+vec2(.5,.25);
    float scale=length(ray.xz);
    stars=starField(dome,scale,317.,.946,1.18)
      +starField(dome,scale,688.,.951,.76)*.81
      +starField(dome,scale,167.,.982,1.8);
  }
  stars*=1.-smoothstep(.008,.268,day);
  // Sample the dust along a tilted great circle, without a longitude seam.
  float band=dot(ray,vec3(.62,.42,.66));
  vec2 dust=vec2(ray.x-ray.z,ray.y+ray.z*.15);
  float veil=exp(-8.5*abs(band+.09*fbm(dust*4.)));
  veil*=fbm(dust*vec2(17.,8.))*(.32+.68*fbm(dust*42.));
  return (stars+vec3(.126,.145,.22)*veil)*smoothstep(.012,.26,up);
}

// Orthographic ray/sphere intersection. The near hemisphere has positive Z.
// Both equirectangular LRO maps are centred at 0 degrees longitude.
vec3 moonSurface(vec2 disk, vec3 unlit) {
  vec3 normal=vec3(disk,sqrt(max(0.,1.-dot(disk,disk))));
  vec3 albedo;
  vec3 relief=normal;
  float incidence=dot(normal,lunarLight);
  if(mapsReady>.5) {
    vec2 uv=vec2(.5+atan(normal.x,normal.z)/tau,.5-asin(clamp(normal.y,-1.,1.))*2./tau);
    float span=clamp(1./(tau*lunarRadius*res.y),1./1024.,1./128.);
    vec2 dx=vec2(span,0.);
    vec2 dy=vec2(0.,span*2.);
    vec3 rock=texture2D(albedoMap,uv,-.5).rgb;
    albedo=mix(vec3(dot(rock,vec3(.299,.587,.114))),rock,.47)*1.39+.136;
    // Central differences are evaluated in the sphere's tangent frame.
    float east=texture2D(elevationMap,uv+dx).r-texture2D(elevationMap,uv-dx).r;
    float north=texture2D(elevationMap,uv-dy).r-texture2D(elevationMap,uv+dy).r;
    vec3 tangent=normalize(vec3(normal.z+.0001,0.,-normal.x));
    vec3 bitangent=cross(normal,tangent);
    vec3 slope=tangent*east/max(length(normal.xz),.36)+bitangent*north;
    relief=normalize(normal-.94*slope*smoothstep(.0,.3,normal.z));
  } else {
    float plains=fbm(disk*4.+5.);
    float basalt=smoothstep(.36,.55,plains+.14*fbm(disk*21.));
    albedo=vec3(.63+.31*basalt+.12*n(disk*24.));
  }
  float light=dot(relief,lunarLight);
  float direct=smoothstep(-.06,.072,light)*smoothstep(-.045,.045,incidence);
  direct*=smoothstep(-1.,-.975,lunarLight.z);
  float facing=max(0.,normal.z);
  float scatter=2.*max(0.,light)/max(.045,max(0.,light)+facing);
  float value=.30+.45*min(1.18,scatter)+.31*sqrt(max(0.,light));
  vec3 sunTint=mix(vec3(1.,.77,.53),vec3(1.,.98,.93),smoothstep(.0,.15,moon.y-horizon));
  vec3 surface=sunTint*albedo*value;
  vec3 earthshine=unlit*.6+vec3(.032,.051,.083)*albedo;
  return mix(earthshine,surface,direct);
}

vec3 nightSky(vec2 q, vec2 lunar, float up) {
  float glow=exp(-max(0.,up)*4.6);
  vec3 night=mix(vec3(.012,.026,.089),vec3(.156,.244,.386),glow);
  float d=length(lunar);
  float r=lunarRadius;
  float illumination=.5+.5*lunarLight.z;
  float above=smoothstep(-r,.016,moon.y-horizon);
  float a=above*illumination;
  vec3 sky=night+starlight(q,up)*(1.-a*.84*exp(-d*9.));
  vec3 halo=vec3(.42,.62,1.)*(.147*exp(-d*5.8)+.24*exp(-max(0.,d-r)*26.));
  sky+=halo*a;
  float edge=1.05/res.y;
  if(d<r+edge) {
    vec2 disk=lunar/max(d,r);
    vec3 surface=moonSurface(disk,night+halo*a*.13);
    float limb=(1.-smoothstep(r-edge,r+edge,d))*above*smoothstep(0.,.0125,illumination);
    sky=mix(sky,surface,limb);
  }
  return sky;
}
`;
