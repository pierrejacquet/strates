export const DEFLECTION_SAMPLES = 512;
export const CAPTURE_RADIUS = .16;

// Schwarzschild null geodesic, in units of the Schwarzschild radius.
// Bruneton 2020, eq. (8): (du/dφ)² = 1/b² - u²(1-u).
export function schwarzschildDeflection(impact: number) {
  const inverseSquare = 1 / (impact * impact);
  let low = 0;
  let high = 2 / 3;
  for (let i = 0; i < 32; i++) {
    const u = (low + high) / 2;
    if (u * u * (1 - u) < inverseSquare) low = u;
    else high = u;
  }
  const turningPoint = (low + high) / 2;
  // u = turningPoint * (1 - s²) removes the endpoint singularity.
  let integral = 0;
  const steps = 192;
  for (let i = 0; i < steps; i++) {
    const s = (i + .5) / steps;
    const v = 1 - s * s;
    integral += 1 / Math.sqrt(1 + v - turningPoint * (1 + v + v * v));
  }
  return 4 * integral / steps - Math.PI;
}

export function makeDeflectionTable() {
  const criticalImpact = 1.5 * Math.sqrt(3);
  return Float32Array.from({ length: DEFLECTION_SAMPLES }, (_, i) => {
    const r = i / (DEFLECTION_SAMPLES - 1);
    const impact = criticalImpact * Math.max(1.0003, r / CAPTURE_RADIUS);
    const angle = schwarzschildDeflection(impact);
    const fade = Math.max(0, Math.min(1, (r - .63) / .37));
    // Project the curved ray onto the game's finite 2D background.
    const displacement = .87 * Math.tanh(angle * 1.65) * (1 - fade * fade * (3 - 2 * fade));
    return r - displacement;
  });
}
