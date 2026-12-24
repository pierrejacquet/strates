import { actions } from "./rules.js";
import type { Action } from "./rules.js";
import { paintSampleFlashes } from "./sample-gallery.js";
import type { SampleFrame } from "./sample-gallery.js";

const tau = Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

function noise(x: number, y: number, seed: number) {
  const column = Math.floor(x);
  const row = Math.floor(y);
  const u = smooth(x - column);
  const v = smooth(y - row);
  const sample = (a: number, b: number) => {
    const h = Math.imul(a ^ seed, 0x45d9f3b) ^ Math.imul(b, 0x27d4eb2d);
    return ((h ^ (h >>> 15)) >>> 0) / 0x100000000 * 2 - 1;
  };
  return mix(mix(sample(column, row), sample(column + 1, row), u),
    mix(sample(column, row + 1), sample(column + 1, row + 1), u), v);
}

export function createLensPainter(canvas: HTMLCanvasElement, action: Action) {
  const ctx = canvas.getContext("2d")!;
  const color = actions[action].color;
  const seed = Array.from(action).reduce((sum, char) => Math.imul(sum, 31) + char.charCodeAt(0) | 0, 0);
  const orientation = (seed >>> 0) % 628 / 100;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  return (frame: SampleFrame) => {
    const { source, x, y, width, height, time } = frame;
    const dpr = Math.min(1.65, window.devicePixelRatio || 1);
    const size = Math.max(1, Math.round(canvas.clientWidth * dpr));
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    const t = reducedMotion.matches ? 0 : time / 1000;
    const spin = orientation + t * .62;
    const driftX = Math.cos(spin * .71) * .46;
    const driftY = Math.sin(spin * .89) * .51;
    const center = size / 2;
    const radius = size * .453;
    const shape = new Path2D();
    for (let j = 0; j <= 100; j++) {
      const angle = j * tau / 100 + spin;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const foldAngle = angle - spin * .67;
      const fold = noise(Math.cos(foldAngle) * 1.65 + driftX, Math.sin(foldAngle) * 1.65 + driftY, seed);
      const ripple = noise(dx * 3.4 - driftY + fold * .5, dy * 3.4 + driftX, seed + 17);
      const edge = radius * (1 + fold * .065 + ripple * .027);
      const px = center + dx * edge;
      const py = center + dy * edge;
      if (j === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
    shape.closePath();
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.clip(shape);
    ctx.fillStyle = "#0a0b0f";
    ctx.fillRect(0, 0, size, size);
    const square = Math.min(width, height);
    const edge = Math.ceil(radius * 1.10);
    const origin = Math.floor(center - edge);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, x + Math.floor((width - square) / 2), y + Math.floor((height - square) / 2), square, square,
      origin, origin, edge * 2 + 1, edge * 2 + 1);
    paintSampleFlashes(ctx, frame, origin, origin, edge * 2 + 1, true);
    ctx.restore();
    const gleamX = Math.cos(spin) * radius;
    const gleamY = Math.sin(spin) * radius;
    const metal = ctx.createLinearGradient(center - gleamX, center - gleamY, center + gleamX, center + gleamY);
    metal.addColorStop(0, "#ffe8b7");
    metal.addColorStop(.24, color);
    metal.addColorStop(.68, color + "62");
    metal.addColorStop(1, "#f3d9a8");
    ctx.strokeStyle = metal;
    ctx.lineWidth = dpr * 1.05;
    ctx.stroke(shape);
  };
}
