// Rose shader helpers and branching fan topology, ported unchanged.
// UV v=0 is the Magnolia petal attachment; no time dependence or sparks.
export const ROSE_VEIN_GLSL=`
float rsm(float a, float b, float x){ float t = clamp((x-a)/(b-a), 0.0, 1.0); return t*t*(3.0-2.0*t); }
float rmr(float x, float a, float b, float c, float d){ return mix(c, d, rsm(a, b, x)); }
float rml(float x, float a, float b, float c, float d){ return mix(c, d, clamp((x-a)/(b-a), 0.0, 1.0)); }
vec2 rHash22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p)*43758.5453); }
float rVorEdge(vec2 x, float rnd){
  vec2 n = floor(x), f = fract(x); vec2 mg = vec2(0.0), mr = vec2(0.0); float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 r = g + rHash22(n + g)*rnd - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j)); vec2 r = g + rHash22(n + g)*rnd - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5*(mr + r), normalize(r - mr)));
  }
  return md;
}
float rNoise(vec2 p){                                          // градиентный шум 0..1
  vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0 - 2.0*f);
  float a = dot(rHash22(i) - 0.5, f), b = dot(rHash22(i + vec2(1, 0)) - 0.5, f - vec2(1, 0));
  float c = dot(rHash22(i + vec2(0, 1)) - 0.5, f - vec2(0, 1)), d = dot(rHash22(i + vec2(1, 1)) - 0.5, f - vec2(1, 1));
  return 0.5 + 1.4*mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float rFbm(vec2 p){ return (rNoise(p) + 0.5*rNoise(p*2.03 + 7.1) + 0.25*rNoise(p*4.01 + 3.7))/1.75; }
float rLine(float d, float width){ float aa = fwidth(d); return 1.0 - smoothstep(0.0, width + aa, d); }
float magnoliaRoseVeins(vec2 uv,float offset){
  float u=uv.x,v=clamp(uv.y,0.,1.);
  float px = (u - 0.5)*1.4;
  float th = atan(px, v + 0.06) + offset*0.6;
  float d = sqrt(px*px + v*v);
  float nzs = rFbm(vec2(u + offset, v)*1.6) - 0.5;
  float thw = th + sin(d*4.0 + th*3.0)*0.12 + nzs*0.22;
  float main_ = rLine(rVorEdge(vec2(thw*7.0, d*0.55 + offset*3.0), 0.7), 0.032);
  float br = rLine(rVorEdge(vec2(thw*15.0, d*0.75 + offset*3.0), 0.6), 0.03) * rmr(v, 0.12, 0.45, 0.0, 1.0)*0.75;
  float fine = rLine(rVorEdge(vec2(thw*31.0, d*1.5 + offset*3.0), 0.75), 0.028) * rmr(v, 0.3, 0.8, 0.0, 1.0)*0.4;
  float veins = max(max(main_, br), fine) * rml(v, 0.0, 1.0, 1.0, 0.35);

 return veins*smoothstep(.025,.13,v);
}
`;
