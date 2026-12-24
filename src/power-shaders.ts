import { ReactionFlash } from "./rules.js";

export type PowerFlash = {
  kind: ReactionFlash;
  x: number;
  y: number;
  ex: number;
  ey: number;
  progress?: number;
};

export const powerVertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_segment;
layout(location=1) in vec2 a_effect;
uniform vec2 u_size;
uniform vec2 u_origin;
uniform vec2 u_camera;
uniform float u_scale;
out vec2 v_local;
out vec2 v_world;
flat out vec4 v_fx;
void main() {
  vec2 start = a_segment.xy;
  vec2 direction = a_segment.zw - start;
  float lengthWorld = length(direction);
  vec2 axis = lengthWorld > .001 ? direction / lengthWorld : vec2(1., 0.);
  bool poison = a_effect.x == float(${ReactionFlash.Poison});
  float margin = poison ? 1.65 : 1.25;
  vec2 quad = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_local = mix(vec2(-margin), vec2(lengthWorld + margin, margin), quad);
  v_world = start + axis * v_local.x + vec2(-axis.y, axis.x) * v_local.y;
  v_fx = vec4(lengthWorld, a_effect.x, a_effect.y, dot(a_segment, vec4(.19, .41, .61, .13)));
  vec2 p = (v_world - u_camera) * u_scale + u_origin;
  gl_Position = vec4(p.x / u_size.x * 2. - 1., 1. - p.y / u_size.y * 2., 0., 1.);
}`;

export const powerFragment = `#version 300 es
precision highp float;
uniform float u_scale;
in vec2 v_local;
in vec2 v_world;
flat in vec4 v_fx;
out vec4 color;

float hash(float n) { return fract(sin(n * 91.73) * 43758.54); }
float zig(float x, float seed) {
  float i = floor(x);
  return mix(hash(i + seed), hash(i + seed + 1.), fract(x)) * 2. - 1.;
}
float lineGlow(float distance, float width) {
  return exp(-distance * distance / (width * width));
}
float boltPath(float t, float count, float seed) {
  float envelope = min(1., 6. * min(t, 1. - t));
  return envelope * (zig(t * count, seed) * .48 + zig(t * count * 2.8, seed + 23.1) * .15);
}
vec4 lightning() {
  float age = v_fx.z;
  float lengthWorld = max(.01, v_fx.x);
  float t = clamp(v_local.x / lengthWorld, 0., 1.);
  float seed = v_fx.w + floor(age * 5.) * 13.89;
  float path = boltPath(t, clamp(lengthWorld * 1.35, 4., 22.), seed);
  float d = length(vec2(v_local.x - t * lengthWorld, v_local.y - path));
  float coreWidth = max(.035, .66 / u_scale);
  float conductor = exp(-age * 3.25);
  float core = lineGlow(d, coreWidth) * conductor;
  float halo = lineGlow(d, max(.23, coreWidth * 2.2)) * conductor;
  float branches = 0.;
  for (int i = 0; i < 3; i++) {
    float index = float(i);
    float root = (.18 + .24 * index) * lengthWorld;
    float spread = min(2.1, lengthWorld * .21);
    float q = (v_local.x - root) / spread;
    float side = mod(index, 2.) * 2. - 1.;
    float turn = boltPath(clamp(root / lengthWorld, 0., 1.), clamp(lengthWorld * 1.35, 4., 22.), seed);
    float fork = turn + side * q * .83 + (zig(q * 7., seed + 11. * index) - zig(0., seed + 11. * index)) * .13;
    if (q > 0. && q < 1.) branches += lineGlow(abs(v_local.y - fork), max(.028, coreWidth * .65)) * (1. - q);
  }
  vec2 impact = v_local - vec2(v_fx.x, 0.);
  float ion = lineGlow(length(impact), mix(.28, .70, age)) * exp(-age * 5.);
  float sparks = 0.;
  for (int i = 0; i < 5; i++) {
    float h = hash(v_fx.w + float(i) * 7.3);
    float a = 1.5 + 3.4 * h;
    vec2 p = vec2(cos(a), sin(a)) * age * (1.2 + 1.7 * h);
    sparks += lineGlow(length(impact - p), coreWidth * .83) * (1. - age);
  }
  vec3 tint = v_fx.y == float(${ReactionFlash.ArcSurge}) ? vec3(.57, .41, 1.) : vec3(.24, .69, 1.);
  vec3 light = tint * (halo * .52 + branches * conductor * .6 + ion * .65) +
    vec3(.91, .98, 1.) * (core * .90 + sparks * .29);
  return vec4(min(vec3(1.), light), min(1., max(light.r, max(light.g, light.b))));
}

vec4 venom() {
  float age = v_fx.z;
  float remaining = 1. - smoothstep(.34, 1., age);
  vec2 p = v_local - vec2(v_fx.x, 0.);
  float t = clamp(v_local.x / max(.05, v_fx.x), 0., 1.);
  float channel = boltPath(t, 5., v_fx.w) * .41;
  float strand = lineGlow(abs(v_local.y - channel), max(.045, .58 / u_scale)) *
    step(.05, v_fx.x) * step(0., v_local.x) * step(v_local.x, v_fx.x) * smoothstep(t - .2, t + .05, age * 3.);
  float acid = 0.;
  for (int i = 0; i < 5; i++) {
    float n = float(i);
    float a = n * 2.399 + v_fx.w;
    vec2 axis = vec2(cos(a), sin(a));
    float along = dot(p, axis);
    float side = dot(p, vec2(-axis.y, axis.x));
    float size = (.26 + .34 * hash(n + v_fx.w)) * smoothstep(0., .45, age + .12);
    float fork = zig(along * 7., n + v_fx.w) * .12 * clamp(along / max(.06, size), 0., 1.);
    if (along > 0. && along < size) acid += lineGlow(abs(side - fork), max(.028, .52 / u_scale)) * (1. - along / size);
  }
  vec2 mist = p + vec2(.15 * sin(p.y * 4. + v_fx.w), age * .40);
  float grain = .42 + .33 * sin(dot(v_world, vec2(23.1, 16.7)) + age * 14.);
  float haze = lineGlow(length(mist * vec2(.86, 1.13)), .32 + age * .45) * grain;
  float stain = lineGlow(length(p), .33) * remaining;
  float alpha = min(.91, (strand * .72 + acid * .74 + haze * .48 + stain * .37) * remaining);
  vec3 tint = mix(vec3(.20, .58, .33), vec3(.78, .97, .35), clamp(strand + acid, 0., 1.));
  return vec4(tint * alpha, alpha);
}

void main() {
  color = v_fx.y == float(${ReactionFlash.Poison}) ? venom() : lightning();
  if (color.a < .005) discard;
}`;
