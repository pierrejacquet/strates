import { CAPTURE_RADIUS, DEFLECTION_SAMPLES } from "./lens-deflection.js";

export const MAX_VISIBLE_LENSES = 6;

export const lensFragment = `#version 300 es
precision highp float;
uniform sampler2D u_scene;
uniform sampler2D u_deflection;
uniform bool u_classic;
uniform vec2 u_size;
uniform int u_lens_count;
uniform vec4 u_lenses[${MAX_VISIBLE_LENSES}];
out vec4 color;

vec2 sourceRay(vec2 pixel, vec4 lens) {
  vec2 p = (pixel - lens.xy) / lens.z;
  float radius2 = dot(p, p);
  float radius = sqrt(radius2);
  if (!u_classic) {
    float index = clamp(radius, 0., 1.) * float(${DEFLECTION_SAMPLES - 1});
    int lo = min(int(index), ${DEFLECTION_SAMPLES - 2});
    float near = texelFetch(u_deflection, ivec2(lo, 0), 0).r;
    float far = texelFetch(u_deflection, ivec2(lo + 1, 0), 0).r;
    float sourceRadius = mix(near, far, index - float(lo));
    return lens.xy + lens.z * p * (sourceRadius / max(radius, .0001));
  }
  float influence = 1.0 - smoothstep(.60, 1.0, radius);
  // The sign change creates the opposed image inside the Einstein radius.
  // A finite core keeps the central ray stable as the source moves subpixel.
  float bend = lens.w * influence / (radius2 + .020);
  return lens.xy + lens.z * p * (1.0 - bend);
}

vec4 sourceColor(vec2 pixel) {
  return texture(u_scene, pixel / u_size);
}

void main() {
  vec2 pixel = gl_FragCoord.xy;
  vec4 lens = vec4(0.);
  float radius2 = 1.;
  for (int i = 0; i < u_lens_count; i++) {
    vec4 candidate = u_lenses[i];
    vec2 p = (pixel - candidate.xy) / candidate.z;
    float r2 = dot(p, p);
    if (r2 < radius2) {
      lens = candidate;
      radius2 = r2;
    }
  }
  if (radius2 >= 1.) {
    color = texelFetch(u_scene, ivec2(pixel), 0);
    return;
  }

  vec2 source = sourceRay(pixel, lens);
  vec2 dx = sourceRay(pixel + vec2(1., 0.), lens) - source;
  vec2 dy = sourceRay(pixel + vec2(0., 1.), lens) - source;
  float footprint = max(length(dx), length(dy));
  color = sourceColor(source);
  if (footprint > 1.) {
    // Keep an extremely steep ray from sampling a distant tile in a single frame.
    float limit = min(1., 4.5 / footprint);
    vec2 major = dx * (.30 * limit);
    vec2 minor = dy * (.30 * limit);
    vec4 filtered = (
      sourceColor(source + major + minor) +
      sourceColor(source - major - minor) +
      sourceColor(source + major - minor) +
      sourceColor(source - major + minor)
    ) * .25;
    color = mix(color, filtered, smoothstep(1., 2.65, footprint) * .78);
  }
  if (!u_classic) {
    float capture = 1. - smoothstep(${CAPTURE_RADIUS} - 1.25 / lens.z, ${CAPTURE_RADIUS} + 1.25 / lens.z, sqrt(radius2));
    color = mix(color, vec4(.024, .023, .034, 1.), capture);
  }
}`;
