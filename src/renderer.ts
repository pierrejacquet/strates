import { BALL_FRAME_STRIDE, BallEffect, HEART_TILE, HEIGHT, Material, ReactionFlash, SURFACE_HEIGHT, TILE, WIDTH, materials } from "./rules.js";
import { powerFragment, powerVertex } from "./power-shaders.js";
import type { PowerFlash } from "./power-shaders.js";
import { lensFragment, MAX_VISIBLE_LENSES } from "./lens-shader.js";
import { DEFLECTION_SAMPLES, makeDeflectionTable } from "./lens-deflection.js";

const MAX_POWER_FLASHES = 96;
const deflectionTable = makeDeflectionTable();

const terrainVertex = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const terrainFragment = `#version 300 es
precision highp float;
uniform sampler2D u_map;
uniform sampler2D u_flow;
uniform vec2 u_size;
uniform vec2 u_origin;
uniform vec2 u_camera;
uniform float u_scale;
uniform float u_time;
uniform bool u_no_fog;
uniform bool u_open_air;
uniform bool u_interpolate_flow;
uniform vec3 u_palette[${Material.Soft + 2}];
out vec4 color;

float grain(vec2 p) {
  return fract(sin(dot(mod(p, 127.0), vec2(23.432, 64.93))) * 4321.57);
}
float trace(float distance, float width) {
  return 1.0 - smoothstep(0.0, width, distance);
}
vec3 daylight(vec2 world) {
  vec2 pixel = floor(world);
  vec3 sky = mix(vec3(.29, .45, .68), vec3(.69, .79, .84), floor(clamp((pixel.y + 120.0) / 146.0, 0.0, 1.0) * 13.0) / 13.0);
  vec2 sun = abs(pixel - vec2(1910., -88.));
  if (sun.x + sun.y * .56 < 18. && max(sun.x, sun.y) < 14.) sky = vec3(1.0, .90, .64);
  float band = floor((pixel.y + 41.) / 52.);
  float sweep = floor(pixel.x - u_time * 2.0 + band * 97.);
  float lane = floor(sweep / 173.);
  vec2 cloud = vec2(mod(sweep, 173.) - 65., pixel.y - (band * 52. - 19. - grain(vec2(lane, band)) * 11.));
  if (pixel.y < -2. && abs(cloud.y) < 10.) {
    float width = cloud.y < -5. ? 19. : cloud.y < 1. ? 30. : cloud.y < 7. ? 41. : 32.;
    if (abs(cloud.x + floor(cloud.y / 3.) * 4.) < width && grain(vec2(lane, band + 15.)) > .2) {
      sky = cloud.y < 5. ? vec3(.84, .89, .91) : vec3(.72, .79, .86);
    }
  }
  return sky;
}
float materialPattern(int id, vec2 p) {
  float mote = grain(p);
  vec2 seam = floor((p + vec2(5. * sin(p.y * .19), 4. * sin(p.x * .21))) / vec2(11., 7.));
  float deposit = grain(seam);
  if (id == ${Material.Rock + 1}) {
    return .062 * (deposit - .5) + .049 * sin(p.y * .46 + .74 * sin(p.x * .18) + sin(p.y * .09 + p.x * .16));
  }
  if (id == ${Material.Ice + 1}) {
    float glint = trace(abs(sin(p.x * .54 + p.y * .45 + 2. * deposit)), .23);
    return .15 * glint * (.25 + .75 * mote) + .094 * (deposit - .5);
  }
  if (id == ${Material.Water + 1}) {
    return .34 * trace(fract(p.y / 4.0 + .18 * sin(p.x * .64 - u_time * 2.5)), .24);
  }
  if (id == ${Material.Lava + 1}) {
    return .42 * trace(abs(fract(p.x / 7.0 + .16 * sin(p.y * .72 + u_time * 2.)) - .5), .13);
  }
  if (id == ${Material.Steam + 1}) {
    vec2 cloud = fract(vec2((p.x + sin(p.y * .28) * 1.8) / 6.0, (p.y + u_time * 1.7) / 6.0)) - .5;
    return .42 * trace(abs(length(cloud) - (id == ${Material.Steam + 1} ? .28 : .13)), .14);
  }
  if (id == ${Material.Adhesive + 1}) {
    return .11 * (deposit - .5) - .085 * step(.80, mote);
  }
  if (id == ${Material.Elastic + 1}) {
    return .12 * (deposit - .5) + .12 * trace(abs(sin(p.y * .43 + sin(p.x * .27) + deposit * 2.)), .24) * mote;
  }
  return .07 * (deposit - .5);
}
void main() {
  vec2 screen = vec2(gl_FragCoord.x, u_size.y - gl_FragCoord.y);
  vec2 world = (screen - u_origin) / u_scale + u_camera;
  ivec2 pixel = ivec2(floor(world));
  float vignette = smoothstep(0.46, 0.78, length((screen / u_size - 0.5) * vec2(1.0, .63)));
  vec3 sky = vec3(0.042, 0.047, 0.075) + grain(floor(world)) * 0.018;
  sky -= 0.010 * vignette;
  ivec2 mapSize = textureSize(u_map, 0);
  if (pixel.x < 0 || pixel.y < 0 || pixel.x >= mapSize.x || pixel.y >= mapSize.y) {
    color = u_open_air ? vec4(0.) : vec4(pixel.y < 0 ? daylight(world) : sky * 0.67, 1.0);
    return;
  }
  vec2 materialCell = texelFetch(u_map, pixel, 0).rg;
  int encoded = int(materialCell.r * 255.0 + 0.5);
  int id = encoded & 15;
  int originalId = id;
  float fluidCoverage = 1.0;
  vec2 within = fract(world);
  if (u_interpolate_flow && (id <= 1 || id == ${Material.Water + 1} || id == ${Material.Lava + 1} || id == ${Material.Steam + 1})) {
    vec4 flow = texelFetch(u_flow, ivec2(gl_FragCoord.xy), 0);
    if (flow.g > 0.0 || flow.r > 0.0) {
      encoded = flow.g > 0.0 ? int(flow.g * 255.0 + .5) : 1;
      id = encoded & 15;
      if (flow.g > 0.0 && u_scale >= 1.0) within = flow.ba;
      else if (flow.g > 0.0) fluidCoverage = flow.a;
    }
  }
  if (u_open_air && id <= 1) {
    color = vec4(0.);
    return;
  }
  float light = u_no_fog && materialCell.r > 0.0 ? 1.0 : texture(u_map, world / vec2(mapSize)).g;
  if (!u_open_air && pixel.y < ${SURFACE_HEIGHT + 7} && light > .96) sky = daylight(world);
  float mist = sin(world.x / 113.0 + sin(world.y / 67.0)) * cos(world.y / 130.0 - world.x / 160.0);
  vec3 fog = vec3(0.093, 0.100, 0.144) + mist * 0.020 + (grain(floor(world / 2.0)) - 0.5) * 0.016 - vignette * 0.020;
  if (light < 0.008) {
    color = vec4(fog, 1.0);
    return;
  }
  if (id <= 1) {
    color = vec4(mix(fog, sky, smoothstep(0.02, 0.9, light)), 1.0);
    return;
  }
  int visual = encoded >> 4;
  if (id == ${HEART_TILE}) {
    vec3 heart = vec3(.16, .025, .078);
    if (visual == 2) heart = vec3(.38, .048, .14);
    if (visual == 3) heart = vec3(.64, .083, .21);
    if (visual == 4) heart = vec3(.83, .20, .30);
    if (visual == 5) heart = vec3(.25, .020, .10);
    if (visual == 6) heart = vec3(.99, .53, .36);
    if (visual == 7) heart = vec3(1., .83, .60);
    if (visual == 8) heart = vec3(.082, .014, .06);
    float beat = .67 + .31 * pow(max(0., sin(u_time * 4.3 - float(visual) * .3)), 4.);
    float blink = step(3.14, mod(u_time, 3.26));
    if (visual >= 6) heart = mix(heart * (1.0 + .11 * sin(u_time * 6.8)), vec3(.43, .052, .14), blink * .91);
    else heart *= beat + grain(vec2(pixel)) * .19;
    float facet = .15 * step(within.y, within.x) + .11 * step(within.x + within.y, .51);
    heart += heart * facet * smoothstep(4., 13., u_scale);
    color = vec4(mix(fog, heart, smoothstep(.015, .9, light)), 1.0);
    return;
  }
  float damage = float(visual);
  vec3 base = u_palette[clamp(id, 0, ${Material.Soft + 1})];
  float dither = grain(vec2(pixel));
  float shale = grain(floor(world / vec2(8.0, 4.0)));
  base *= 0.84 + dither * 0.14 + shale * 0.10 + materialPattern(id, vec2(pixel));
  if (id == ${Material.Rock + 1}) {
    bool nugget = visual >= 12;
    int grade = nugget ? visual - 12 : visual >> 2;
    damage = nugget ? 0.0 : float(visual & 3) * 1.35;
    if (grade == 0) base = base * .94 + vec3(.12, .081, .048) * (0.58 + dither * .42);
    if (grade == 1) base = base * .91 + vec3(.01, .052, .094);
    if (grade == 2) base = base * .73 + vec3(.095, .03, .14) + .048 * step(.87, dither) * vec3(1., .78, 1.);
    if (nugget) {
      vec2 facet = abs(within - .5);
      float gem = 1.0 - smoothstep(.40, .49, facet.x + facet.y);
      float glint = .81 + .19 * sin(u_time * 2.4 + dither * 6.28);
      base = mix(base * .78 + vec3(.16,.10,.01), mix(vec3(1.,.51,.10), vec3(1.,.92,.55), step(within.y, within.x)) * glint, gem);
    }
  }
  if (id == ${Material.Adhesive + 1} && visual >= 8) {
    damage = float(visual & 3);
    if (visual >= 12) base = mix(base, vec3(.38, .68, .74), .71);
    else base = mix(base, vec3(.20, .52, .55), .51) + .048 * sin(world.x * .9 + u_time * 2.7);
  }
  int above = int(texelFetch(u_map, ivec2(pixel.x, max(0, pixel.y - 2)), 0).r * 255.0 + 0.5) & 15;
  if (!u_open_air && id == ${Material.Rock + 1} && pixel.y < ${SURFACE_HEIGHT + 10}) {
    if (above <= 1 || pixel.y < 2) {
      float blade = step(0.16 + grain(vec2(pixel.x, 11.)) * .39, within.y);
      base = mix(vec3(.50, .72, .23), vec3(.24, .45, .17), blade) + dither * .07;
    } else {
      base = mix(base, vec3(.42, .27, .19) * (.81 + .31 * dither), .75);
    }
  }
  if (above <= 1) base = base * 1.16 + 0.055;
  if (id == ${Material.Water + 1} || id == ${Material.Lava + 1} || id == ${Material.Steam + 1}) {
    float shimmer = sin(world.x * 0.17 + world.y * 0.12 + u_time * 2.4);
    base *= 1.0 + shimmer * 0.09;
  }
  if (id == ${Material.Steam + 1}) base = mix(sky, base, 0.59);
  base = mix(base, base * 0.49 + vec3(0.12, 0.06, 0.015), damage * (0.12 + 0.045 * dither));
  vec2 edge = min(within, 1.0 - within);
  float grid = (1.0 - smoothstep(0.2, 1.12, min(edge.x, edge.y) * u_scale)) * smoothstep(10.0, 23.0, u_scale);
  base *= 1.0 - 0.34 * grid;
  if (fluidCoverage < 1.0) {
    vec3 surface = originalId <= 1 ? sky : u_palette[clamp(originalId, 0, ${Material.Soft + 1})] * .9;
    base = mix(surface, base, fluidCoverage);
  }
  color = vec4(mix(fog, base * (1.0 - vignette * 0.051), smoothstep(0.015, 0.90, light)), 1.0);
}`;

const flowVertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_route;
layout(location=1) in float a_material;
uniform sampler2D u_map;
uniform vec2 u_size;
uniform vec2 u_origin;
uniform vec2 u_camera;
uniform float u_scale;
uniform float u_progress;
flat out float v_material;
out vec2 v_cell;
void main() {
  const vec2 corners[4] = vec2[4](vec2(0.,0.), vec2(1.,0.), vec2(0.,1.), vec2(1.,1.));
  float encoded = texelFetch(u_map, ivec2(a_route.zw), 0).r;
  if ((int(encoded * 255.0 + .5) & 15) != int(a_material) + 1) {
    gl_Position = vec4(2.,2.,0.,1.);
    v_material = 0.;
    v_cell = vec2(0.);
    return;
  }
  v_cell = corners[gl_VertexID];
  float footprint = u_scale < 1.0 ? 1.15 / u_scale : 1.0;
  vec2 world = mix(a_route.xy, a_route.zw, u_progress) + .5 + (v_cell - .5) * footprint;
  vec2 p = (world - u_camera) * u_scale + u_origin;
  gl_Position = vec4(p.x / u_size.x * 2.0 - 1.0, 1.0 - p.y / u_size.y * 2.0, 0., 1.);
  v_material = encoded;
}`;

const flowFragment = `#version 300 es
precision highp float;
uniform float u_scale;
uniform float u_progress;
flat in float v_material;
in vec2 v_cell;
out vec4 color;
void main() {
  float coverage = min(1.0, u_scale * 1.2) * (1.0 - smoothstep(.66, 1.0, u_progress));
  color = vec4(1., v_material, v_cell.x, u_scale < 1.0 ? coverage : v_cell.y);
}`;

const ballVertex = `#version 300 es
layout(location=0) in vec4 a_ball;
layout(location=1) in vec2 a_velocity;
layout(location=2) in float a_rotation;
uniform vec2 u_origin;
uniform vec2 u_camera;
uniform vec2 u_size;
uniform float u_scale;
flat out int v_effect;
flat out float v_radius;
flat out float v_feather;
flat out vec2 v_direction;
flat out vec2 v_phase;
flat out vec2 v_spin;
out vec2 v_local;
void main() {
  const vec2 corners[4] = vec2[4](vec2(-1., -1.), vec2(1., -1.), vec2(-1., 1.), vec2(1., 1.));
  v_effect = int(a_ball.w);
  float radius = a_ball.z * u_scale;
  float extent = radius * (v_effect != 0 ? 2.9 : 1.9);
  vec2 corner = corners[gl_VertexID];
  v_radius = radius / extent;
  v_feather = 0.62 / max(extent, 0.001);
  v_direction = length(a_velocity) < 0.001 ? vec2(1., 0.) : normalize(a_velocity);
  float back = (v_effect & ${BallEffect.Fire}) != 0 ? 3.15 : 1.0;
  float along = corner.x < 0.0 ? -back : 1.0;
  v_local = v_direction * along + vec2(-v_direction.y, v_direction.x) * corner.y;
  vec2 strata = a_ball.xy * vec2(.093, .117);
  v_phase = vec2(dot(strata, vec2(.61, .83)), dot(strata, vec2(-.76, .64)));
  v_spin = (v_effect & ${BallEffect.Spin}) == 0 ? vec2(1., 0.) : vec2(cos(a_rotation), sin(a_rotation));
  vec2 p = (a_ball.xy - u_camera) * u_scale + u_origin + v_local * extent;
  gl_Position = vec4(p.x / u_size.x * 2.0 - 1.0, 1.0 - p.y / u_size.y * 2.0, 0., 1.);
}`;

const ballFragment = `#version 300 es
precision highp float;
precision highp int;
uniform float u_time;
uniform bool u_preview;
flat in int v_effect;
flat in float v_radius;
flat in float v_feather;
flat in vec2 v_direction;
flat in vec2 v_phase;
flat in vec2 v_spin;
in vec2 v_local;
out vec4 color;

float ring(float distance, float target, float thickness) {
  return 1.0 - smoothstep(0.0, thickness + v_feather * .35, abs(distance - target));
}

float dotMark(vec2 point, vec2 center, float radius) {
  return 1.0 - smoothstep(radius * .52, radius + v_feather * .30, length(point - center));
}

float wobble(vec2 p, float time) {
  float phase = time * .47;
  float angle = atan(p.y, p.x + 0.00001) + phase;
  float current = sin(angle * 2. + sin(phase * .73 + v_phase.x) * .77);
  float eddy = cos(angle * 4. + current * .59 + v_phase.y + cos(phase * .83));
  return 1.0 + current * .087 + eddy * .042;
}

void main() {
  float distance = length(v_local);
  float core = 1.0 - smoothstep(max(0.0, v_radius - v_feather), v_radius + v_feather, distance);
  float outside = max(0.0, (distance - v_radius) / (1.0 - v_radius));
  vec2 petal = v_local / max(distance, 0.001) * outside;
  vec2 local = vec2(dot(petal, v_direction), dot(petal, vec2(-v_direction.y, v_direction.x)));
  float bubble = (v_effect & ${~(BallEffect.Vortex | BallEffect.VortexWide)}) == 0 ? outside : outside / wobble(v_local, u_time * 1.08);
  float halo = (1.0 - smoothstep(0.0, v_effect == 0 ? 0.62 : 0.74, bubble)) * (v_effect == 0 ? 0.58 : 0.62);
  if (u_preview) halo *= .35;
  else if (v_effect != 0) halo = max(halo, ring(bubble, .67, .073) * .31);
  vec3 tint = vec3(.76, 1., .62);
  float symbol = 0.0;
  vec3 signals = vec3(0.);
  if ((v_effect & ${BallEffect.Water}) != 0) {
    tint = vec3(.32, .82, 1.);
    vec2 drift = vec2(-.52, -.29 + .09 * sin(u_time * 9.));
    vec2 first = local - drift;
    vec2 second = local - vec2(-.69, .21);
    float bubbles = max(ring(length(first) / wobble(first, u_time * 1.4), .17, .05),
      ring(length(second) / wobble(second, u_time * 1.2 + 1.7), .105, .046));
    signals += bubbles * vec3(.35, .78, 1.);
    symbol = max(symbol, bubbles);
  }
  if ((v_effect & ${BallEffect.Fire}) != 0) tint = vec3(1., .42, .17);
  if ((v_effect & ${BallEffect.Pierce}) != 0) {
    float tip = .80 - abs(local.y) * 1.55;
    float drill = ring(local.x, tip, .052) * step(.23, local.x) * (1. - smoothstep(.29, .41, abs(local.y)));
    signals += drill * vec3(.42, .94, 1.);
    symbol = max(symbol, drill);
  }
  if ((v_effect & ${BallEffect.Frost}) != 0) {
    vec2 crystal = abs(petal);
    float spoke = min(crystal.x, abs(crystal.x * .5 - crystal.y * .866));
    float flake = (1. - smoothstep(.024, .061 + v_feather * .24, spoke)) *
      smoothstep(.17, .29, outside) * (1. - smoothstep(.48, .63, outside)) * .64;
    symbol = max(symbol, flake);
    signals += flake * vec3(.45, .72, .94);
  }
  if ((v_effect & ${BallEffect.Shock}) != 0) {
    float angle = atan(petal.y, petal.x + .00001);
    float spark = ring(outside, .52 + .105 * sin(angle * 7. + u_time * 3.), .061);
    signals += spark * vec3(1., .86, .36);
    symbol = max(symbol, spark);
  }
  if ((v_effect & ${BallEffect.Split}) != 0) {
    float forks = dotMark(vec2(local.x, abs(local.y)), vec2(-.40, .49), .14);
    signals += forks * vec3(.76, .51, 1.);
    symbol = max(symbol, forks);
  }
  if ((v_effect & ${BallEffect.Magnet}) != 0) {
    vec2 orbit = vec2(cos(u_time * 4.), sin(u_time * 4.)) * .81;
    float satellites = max(dotMark(petal, orbit, .135), dotMark(petal, -orbit, .135));
    float orbitLine = ring(outside, .81, .047) * .52;
    signals += max(satellites, orbitLine) * vec3(1., .78, .29);
    symbol = max(symbol, max(satellites, orbitLine));
  }
  if ((v_effect & ${BallEffect.Spin}) != 0) {
    float flecks = max(dotMark(petal, v_spin * .55, .108), dotMark(petal, -v_spin * .55, .074));
    signals += flecks * vec3(1., .86, .59);
    symbol = max(symbol, flecks);
  }
  if ((v_effect & ${BallEffect.Boost}) != 0) {
    float trail = abs(local.y) * .65;
    float arrows = max(ring(local.x, -.38 - trail, .048), ring(local.x, -.65 - trail, .048));
    float wake = arrows * (1. - smoothstep(.24, .33, abs(local.y)));
    signals += wake * vec3(.72, 1., .40);
    symbol = max(symbol, wake);
  }
  if ((v_effect & ${BallEffect.Ricochet}) != 0) {
    float brackets = ring(abs(local.y), .57, .068) * (1. - smoothstep(.27, .39, abs(local.x)));
    symbol = max(symbol, brackets);
    signals += brackets * vec3(.52, 1., .70);
  }
  if ((v_effect & ${BallEffect.Gravity}) != 0) {
    float bend = ring(length(petal - vec2(.0, .37)), .32, .071) * smoothstep(.28, .50, petal.y);
    signals += bend * vec3(.72, .46, 1.);
    symbol = max(symbol, bend);
  }
  if ((v_effect & ${BallEffect.Poison}) != 0) {
    float angle = atan(local.y, local.x);
    float film = ring(outside, .60 + .065 * sin(angle * 5. + u_time * 4.), .10);
    film *= .25 + .75 * pow(max(0., cos(angle * 2. - u_time * 3.)), 3.);
    signals += film * vec3(.48, .92, .18);
    symbol = max(symbol, film * .74);
  }
  if ((v_effect & ${BallEffect.Arc}) != 0) {
    float angle = atan(local.y, local.x);
    float teeth = abs(fract(angle * 2.37 + u_time * .65) - .5) * 2.;
    float arc = ring(outside, .70 + .18 * teeth, .048) *
      smoothstep(.31, .76, cos(angle * 3. + u_time * 5.));
    signals += arc * vec3(.54, .85, 1.);
    symbol = max(symbol, arc * .9);
  }
  if ((v_effect & ${BallEffect.Laser}) != 0) {
    float ray = (1. - smoothstep(.03, .1, abs(local.y))) * smoothstep(.27, .7, local.x);
    signals += ray * vec3(1., .30, .65);
    symbol = max(symbol, ray);
  }
  if ((v_effect & ${BallEffect.Fire}) != 0) {
    float along = dot(v_local, v_direction);
    float side = abs(dot(v_local, vec2(-v_direction.y, v_direction.x)));
    float reach = smoothstep(-3.12, -.3, along);
    float flicker = .8 + .2 * sin(u_time * 21. + along * 15.);
    float width = mix(.05, .26, reach);
    float streak = (1.0 - smoothstep(width * .18, width, side)) * reach *
      (1.0 - smoothstep(-.06, .12, along)) * flicker;
    signals += streak * mix(vec3(1., .23, .06), vec3(1., .61, .22), reach);
    symbol = max(symbol, streak);
  }
  vec3 base = mix(tint, vec3(1.0), core * .82);
  color = vec4(min(vec3(1.), base * (1.0 - symbol * .75) + signals), min(1.0, core + max(halo, symbol)));
}`;

export type Camera = { x: number; y: number; zoom: number };

export class Renderer {
  static classicLens = false;
  private readonly gl: WebGL2RenderingContext;
  private readonly terrain: WebGLProgram;
  private readonly ballProgram: WebGLProgram;
  private readonly flowProgram: WebGLProgram;
  private readonly powerProgram: WebGLProgram;
  private readonly lensProgram: WebGLProgram;
  private readonly texture: WebGLTexture;
  private readonly flowTexture: WebGLTexture;
  private readonly flowFramebuffer: WebGLFramebuffer;
  private readonly sceneTexture: WebGLTexture;
  private readonly sceneFramebuffer: WebGLFramebuffer;
  private readonly flowBuffer: WebGLBuffer;
  private readonly vector: WebGLBuffer;
  private readonly powerBuffer: WebGLBuffer;
  private readonly terrainVao: WebGLVertexArrayObject;
  private readonly ballVao: WebGLVertexArrayObject;
  private readonly flowVao: WebGLVertexArrayObject;
  private readonly powerVao: WebGLVertexArrayObject;
  private readonly terrainUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly ballUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly flowUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly powerUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly lensUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly powerData = new Float32Array(MAX_POWER_FLASHES * 6);
  private readonly vortexCandidates: number[] = [];
  private readonly visibleLenses = new Float32Array(MAX_VISIBLE_LENSES * 4);
  private ballCount = 0;
  private flowCount = 0;
  private flowTick = -1;
  private flowStart = 0;
  private flowDuration = 19;
  private flowWidth = 1;
  private flowHeight = 1;
  private sceneWidth = 0;
  private sceneHeight = 0;
  fogDisabled = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly mapWidth = WIDTH, private readonly mapHeight = HEIGHT, transparentAir = false) {
    const gl = canvas.getContext("webgl2", { alpha: transparentAir, antialias: false, depth: false });
    if (!gl) throw new Error("WebGL2 est nécessaire pour afficher le plateau.");
    if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < Math.max(mapWidth, mapHeight)) throw new Error("Le GPU ne peut pas afficher la texture du plateau.");
    this.gl = gl;
    this.terrain = this.program(terrainVertex, terrainFragment);
    this.ballProgram = this.program(ballVertex, ballFragment);
    this.flowProgram = this.program(flowVertex, flowFragment);
    this.powerProgram = this.program(powerVertex, powerFragment);
    this.lensProgram = this.program(terrainVertex, lensFragment);
    this.terrainVao = gl.createVertexArray()!;
    this.ballVao = gl.createVertexArray()!;
    this.flowVao = gl.createVertexArray()!;
    this.powerVao = gl.createVertexArray()!;
    this.texture = gl.createTexture()!;
    this.flowTexture = gl.createTexture()!;
    this.flowFramebuffer = gl.createFramebuffer()!;
    this.sceneTexture = gl.createTexture()!;
    this.sceneFramebuffer = gl.createFramebuffer()!;
    this.flowBuffer = gl.createBuffer()!;
    this.vector = gl.createBuffer()!;
    this.powerBuffer = gl.createBuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG8, mapWidth, mapHeight);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindVertexArray(this.ballVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vector);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, BALL_FRAME_STRIDE * 4, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, BALL_FRAME_STRIDE * 4, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, BALL_FRAME_STRIDE * 4, 24);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(this.flowVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flowBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(this.powerVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.powerBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.flowTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.flowFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.flowTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE3);
    const deflectionTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, deflectionTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, DEFLECTION_SAMPLES, 1, 0, gl.RED, gl.FLOAT, deflectionTable);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
    const names = ["u_size", "u_origin", "u_camera", "u_scale"];
    this.terrainUniforms = Object.fromEntries([...names, "u_time", "u_palette[0]", "u_no_fog", "u_interpolate_flow"].map(name => [name, gl.getUniformLocation(this.terrain, name)]));
    this.ballUniforms = Object.fromEntries([...names, "u_time"].map(name => [name, gl.getUniformLocation(this.ballProgram, name)]));
    this.flowUniforms = Object.fromEntries([...names, "u_progress"].map(name => [name, gl.getUniformLocation(this.flowProgram, name)]));
    this.powerUniforms = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(this.powerProgram, name)]));
    this.lensUniforms = Object.fromEntries(["u_size", "u_scene", "u_deflection", "u_classic", "u_lens_count", "u_lenses[0]"].map(name => [name, gl.getUniformLocation(this.lensProgram, name)]));
    const palette = new Float32Array((Material.Soft + 2) * 3);
    for (const [id, material] of Object.entries(materials)) {
      const rgb = Number.parseInt(material.color.slice(1), 16);
      palette.set([(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255], (Number(id) + 1) * 3);
    }
    gl.useProgram(this.terrain);
    gl.uniform3fv(this.terrainUniforms["u_palette[0]"]!, palette);
    gl.uniform1i(gl.getUniformLocation(this.terrain, "u_open_air"), Number(transparentAir));
    gl.uniform1i(gl.getUniformLocation(this.terrain, "u_flow"), 1);
    gl.useProgram(this.ballProgram);
    gl.uniform1i(gl.getUniformLocation(this.ballProgram, "u_preview"), Number(transparentAir));
    gl.useProgram(this.lensProgram);
    gl.uniform1i(this.lensUniforms.u_scene!, 2);
    gl.uniform1i(this.lensUniforms.u_deflection!, 3);
  }

  private program(vertex: string, fragment: string) {
    const gl = this.gl;
    const program = gl.createProgram()!;
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const;
    for (const [type, source] of shaders) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Erreur GLSL");
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Erreur WebGL");
    return program;
  }

  reset() {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.mapWidth, this.mapHeight, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(this.mapWidth * this.mapHeight * 2));
    this.ballCount = 0;
    this.vortexCandidates.length = 0;
    this.flowCount = 0;
    this.flowTick = -1;
  }

  update(coords: Uint16Array, tiles: Uint8Array, balls: Float32Array, flow?: Float32Array, tick = 0,
    flowTiming?: { start: number; duration: number }) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    for (let i = 0; i < coords.length; i += 2) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, coords[i]!, coords[i + 1]!, TILE, TILE, gl.RG, gl.UNSIGNED_BYTE, tiles, i / 2 * TILE * TILE * 2);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vector);
    gl.bufferData(gl.ARRAY_BUFFER, balls, gl.DYNAMIC_DRAW);
    this.ballCount = balls.length / BALL_FRAME_STRIDE;
    this.vortexCandidates.length = 0;
    for (let i = 0; i < balls.length; i += BALL_FRAME_STRIDE) {
      const effect = balls[i + 3]!;
      if (effect & BallEffect.Vortex) {
        this.vortexCandidates.push(balls[i]!, balls[i + 1]!, effect & BallEffect.VortexWide ? 5.35 : 4.45);
      }
    }
    if (flow && tick !== this.flowTick) {
      const now = flowTiming?.start ?? performance.now();
      if (flowTiming) this.flowDuration = flowTiming.duration;
      else if (this.flowStart) this.flowDuration = Math.max(17, Math.min(36, this.flowDuration * .72 + (now - this.flowStart) * .28));
      this.flowTick = tick;
      this.flowStart = now;
      this.flowCount = flow.length / 5;
      if (this.flowCount) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.flowBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, flow, gl.DYNAMIC_DRAW);
      }
    }
  }

  render(camera: Camera, time: number, surface?: { width: number; height: number }, flashes: readonly PowerFlash[] = []) {
    const gl = this.gl;
    const ratio = surface ? 1 : Math.min(1.65, window.devicePixelRatio || 1);
    const width = surface?.width ?? Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = surface?.height ?? Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    const view = (uniforms: Record<string, WebGLUniformLocation | null>) => {
      gl.uniform2f(uniforms.u_size!, width, height);
      gl.uniform2f(uniforms.u_origin!, width / 2, height / 2);
      gl.uniform2f(uniforms.u_camera!, camera.x, camera.y);
      gl.uniform1f(uniforms.u_scale!, camera.zoom * ratio);
    };
    gl.disable(gl.BLEND);
    const progress = Math.max(0, (time - this.flowStart) / this.flowDuration);
    const interpolate = this.flowCount > 0 && progress < 1;
    if (interpolate) {
      if (width !== this.flowWidth || height !== this.flowHeight) {
        this.flowWidth = width;
        this.flowHeight = height;
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.flowFramebuffer);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.useProgram(this.flowProgram);
      gl.bindVertexArray(this.flowVao);
      view(this.flowUniforms);
      // Mark the current cells, then place their material at the interpolated positions.
      if (camera.zoom * ratio >= 1) {
        gl.colorMask(true, false, false, false);
        gl.uniform1f(this.flowUniforms.u_progress!, 1);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.flowCount);
      }
      gl.colorMask(false, true, true, true);
      gl.uniform1f(this.flowUniforms.u_progress!, progress);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.flowCount);
      gl.colorMask(true, true, true, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    const scale = camera.zoom * ratio;
    const horizontal = width / (2 * scale);
    const vertical = height / (2 * scale);
    let lensCount = 0;
    for (let i = 0; i < this.vortexCandidates.length && lensCount < MAX_VISIBLE_LENSES; i += 3) {
      const x = this.vortexCandidates[i]!;
      const y = this.vortexCandidates[i + 1]!;
      const reach = this.vortexCandidates[i + 2]!;
      if (Math.abs(x - camera.x) > horizontal + reach || Math.abs(y - camera.y) > vertical + reach) continue;
      this.visibleLenses.set([
        (x - camera.x) * scale + width / 2,
        (camera.y - y) * scale + height / 2,
        reach * scale,
        .235,
      ], lensCount++ * 4);
    }
    if (lensCount) {
      if (width !== this.sceneWidth || height !== this.sceneHeight) {
        this.sceneWidth = width;
        this.sceneHeight = height;
        gl.activeTexture(gl.TEXTURE2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFramebuffer);
    }
    gl.useProgram(this.terrain);
    gl.bindVertexArray(this.terrainVao);
    view(this.terrainUniforms);
    gl.uniform1f(this.terrainUniforms.u_time!, time / 1000);
    gl.uniform1i(this.terrainUniforms.u_no_fog!, Number(this.fogDisabled));
    gl.uniform1i(this.terrainUniforms.u_interpolate_flow!, Number(interpolate));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (lensCount) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneFramebuffer);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.useProgram(this.lensProgram);
      gl.uniform2f(this.lensUniforms.u_size!, width, height);
      gl.uniform1i(this.lensUniforms.u_classic!, Number(Renderer.classicLens));
      gl.uniform1i(this.lensUniforms.u_lens_count!, lensCount);
      gl.uniform4fv(this.lensUniforms["u_lenses[0]"]!, this.visibleLenses, 0, lensCount * 4);
      gl.enable(gl.SCISSOR_TEST);
      for (let i = 0; i < lensCount * 4; i += 4) {
        const x = this.visibleLenses[i]!;
        const y = this.visibleLenses[i + 1]!;
        const radius = this.visibleLenses[i + 2]!;
        const left = Math.max(0, Math.floor(x - radius));
        const bottom = Math.max(0, Math.floor(y - radius));
        const right = Math.min(width, Math.ceil(x + radius));
        const top = Math.min(height, Math.ceil(y + radius));
        if (right <= left || top <= bottom) continue;
        gl.scissor(left, bottom, right - left, top - bottom);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.SCISSOR_TEST);
    }
    let flashCount = 0;
    for (const { kind, x, y, ex, ey, progress } of flashes) {
      if (flashCount >= MAX_POWER_FLASHES) break;
      if (kind !== ReactionFlash.Arc && kind !== ReactionFlash.ArcSurge && kind !== ReactionFlash.Poison) continue;
      if (Math.min(x, ex) > camera.x + horizontal + 2 || Math.max(x, ex) < camera.x - horizontal - 2 ||
          Math.min(y, ey) > camera.y + vertical + 2 || Math.max(y, ey) < camera.y - vertical - 2) continue;
      this.powerData.set([x, y, ex, ey, kind, progress ?? 0], flashCount++ * 6);
    }
    if (!this.ballCount && !flashCount) return;
    gl.enable(gl.BLEND);
    if (flashCount) {
      gl.useProgram(this.powerProgram);
      gl.bindVertexArray(this.powerVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.powerBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.powerData, gl.DYNAMIC_DRAW, 0, flashCount * 6);
      view(this.powerUniforms);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, flashCount);
    }
    if (!this.ballCount) return;
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.ballProgram);
    gl.bindVertexArray(this.ballVao);
    view(this.ballUniforms);
    gl.uniform1f(this.ballUniforms.u_time!, time / 1000);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.ballCount);
  }
}
