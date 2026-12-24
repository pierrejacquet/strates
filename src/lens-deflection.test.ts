import { expect, it } from "vitest";
import { CAPTURE_RADIUS, DEFLECTION_SAMPLES, makeDeflectionTable, schwarzschildDeflection } from "./lens-deflection.js";

it("approche la déviation faible et augmente près de la sphère photonique", () => {
  expect(schwarzschildDeflection(100)).toBeCloseTo(.02, 3);
  expect(schwarzschildDeflection(2.61)).toBeGreaterThan(schwarzschildDeflection(3));
});

it("déforme les deux côtés de l’image tout en rejoignant le terrain intact", () => {
  const table = makeDeflectionTable();
  expect(table.every(Number.isFinite)).toBe(true);
  expect(table[Math.ceil(CAPTURE_RADIUS * DEFLECTION_SAMPLES)]).toBeLessThan(0);
  expect(table[Math.round(.6 * DEFLECTION_SAMPLES)]).toBeGreaterThan(0);
  expect(table[DEFLECTION_SAMPLES - 1]).toBe(1);
});
