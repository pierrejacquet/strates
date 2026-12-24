import { Renderer } from "./renderer.js";
import { Simulation } from "./simulation.js";
import { paintLaser, paintShockWave } from "./power-effects.js";
import type { PowerFlash } from "./power-shaders.js";
import { BALL_FRAME_STRIDE, BEAM_FRAME_STRIDE, Material as M, ReactionFlash, TILE, isSolid } from "./rules.js";
import type { Action, PowerUpgrade } from "./rules.js";
import type { BallState } from "./reaction-index.js";

type Recipe =
  | { kind: "matter"; left: M; right: M }
  | { kind: "ball"; state: BallState; material: M }
  | { kind: "action"; action: Action; upgrade?: PowerUpgrade };

const matterCycle = 56;
const ballCycle = 41;
const vortexCycle = 61;
const vortexStepMs = 50;
const formats = {
  matrix: { columns: 10, rows: 12, scale: 3 },
  lens: { columns: 5, rows: 2, scale: 6 },
  card: { columns: 3, rows: 1, scale: 12 },
  detail: { columns: 1, rows: 1, scale: 12 },
} as const;
type Format = keyof typeof formats;
type SampleFlash = { kind: ReactionFlash; x: number; y: number; ex: number; ey: number; until: number; strength?: number; progress?: number };
export type SampleFrame = {
  source: HTMLCanvasElement; x: number; y: number; width: number; height: number; time: number;
  scale: number; centerY: number; flashes: readonly SampleFlash[]; trail?: readonly { x: number; y: number }[];
  opacity?: number;
};
const atlases = new Map<Format, { canvas: HTMLCanvasElement; renderer: Renderer }>();

const isLiquid = (id: M) => id === M.Water || id === M.Lava;

function createScene(recipe: Recipe) {
  const scene = new Simulation(TILE, TILE, true);
  scene.setFogDisabled(true);
  const paint = (x: number, y: number, w: number, h: number, type: M) => scene.paintSample(x, y, w, h, type);
  const floor = () => paint(10, 46, 44, 2, M.Rock);
  const trough = () => {
    floor();
    paint(14, 37, 2, 9, M.Rock);
    paint(49, 37, 2, 9, M.Rock);
  };
  if (recipe.kind === "matter") {
    const { left, right } = recipe;
    if (left === M.Lava && right === M.Adhesive || right === M.Lava && left === M.Adhesive) {
      paint(20, 38, 24, 5, M.Adhesive);
      scene.paintSample(27, 24, 9, 6, M.Lava, { heat: 172, grade: 0 });
      return { scene };
    }
    if (left === M.Air || right === M.Air) {
      const material = left === M.Air ? right : left;
      if (isLiquid(material)) {
        trough();
        if (material === M.Lava) paint(27, 16, 8, 6, material);
        else {
          paint(0, 46, TILE, 2, M.Rock);
          paint(20, 22, 12, 2, M.Rock);
          paint(26, 17, 9, 5, material);
        }
        return { scene, feed: material };
      }
      if (material === M.Steam) {
        paint(12, 19, 40, 2, M.Rock);
        paint(28, 41, 5, 3, material);
        return { scene, feed: material };
      }
      if (isSolid(material)) paint(26, 34, 12, 8, material);
      return { scene };
    }
    if ((isLiquid(left) && right === M.Steam) || (isLiquid(right) && left === M.Steam)) {
      const liquid = isLiquid(left) ? left : right;
      trough();
      paint(27, 25, 5, 4, liquid);
      paint(25, 29, 11, 9, M.Steam);
      return { scene };
    }
    floor();
    if (left === M.Steam || right === M.Steam) paint(12, 23, 40, 2, M.Rock);
    if (left === M.Ice && right === M.Steam || right === M.Ice && left === M.Steam) {
      paint(24, 28, 8, 18, M.Ice);
      scene.paintSample(32, 29, 11, 12, M.Steam, { heat: 139, grade: 0 });
      return { scene };
    }
    paint(19, 37, 12, 9, left);
    paint(31, 37, 12, 9, right);
    return { scene };
  }
  if (recipe.kind === "action" && recipe.action === "ricochet") {
    const upper = recipe.upgrade === "reserve" || recipe.upgrade === "glance" ? 28 : 24;
    const lower = upper === 28 ? 35 : 40;
    const material = recipe.upgrade === "spring" ? M.Elastic : M.Rock;
    scene.paintSample(18, upper, 27, 2, material, { heat: 30, grade: 2 });
    scene.paintSample(18, lower, 27, 2, material, { heat: 30, grade: 2 });
    const vx = recipe.upgrade === "glance" ? .66 : .17;
    const vy = recipe.upgrade === "glance" ? -.22 : -.93;
    scene.addSampleBall(22, 32, vx, vy, ["ricochet"], undefined, recipe.upgrade);
    scene.addSampleBall(26, 33, vx, vy, recipe.upgrade ? ["ricochet"] : []);
    return { scene };
  }
  if (recipe.kind === "action" && recipe.action === "accelerate") {
    paint(18, 24, 30, 1, M.Rock);
    paint(18, 39, 30, 1, M.Rock);
    scene.addSampleBall(22, 29, .44, 0, ["accelerate"]);
    scene.addSampleBall(22, 34, .44, 0, []);
    return { scene };
  }
  const state = recipe.kind === "ball" ? recipe.state : recipe.action;
  const upgrade = recipe.kind === "action" ? recipe.upgrade : undefined;
  if (state === "magnet") {
    scene.addSampleBall(31.5, 32.5, .15, 0, ["magnet"]);
    scene.addSampleBall(35.5, 25.5, .46, .06, []);
    scene.addSampleBall(37.5, 35.5, -.11, .33, []);
    return { scene };
  }
  if (state === "laser" && upgrade) {
    if (upgrade === "range") paint(38, 27, 4, 12, M.Rock);
    if (upgrade === "force") scene.paintSample(33, 27, 6, 12, M.Rock, { grade: 1, heat: 30 });
    if (upgrade === "focus") scene.paintSample(41, 28, 4, 9, M.Rock, { grade: 2, heat: 30 });
    if (upgrade === "orbit") {
      scene.paintSample(39, 25, 2, 15, M.Rock, { grade: 2, heat: 30 });
      scene.paintSample(25, 40, 16, 2, M.Rock, { grade: 2, heat: 30 });
      scene.paintSample(25, 24, 16, 2, M.Rock, { grade: 2, heat: 30 });
      scene.addSampleBall(32.5, 32.5, .12, 0, ["laser"], undefined, upgrade);
      return { scene };
    }
    if (upgrade === "fan") {
      paint(41, 30, 2, 6, M.Rock);
      paint(24, 23, 6, 2, M.Rock);
      paint(24, 40, 6, 2, M.Rock);
      scene.addSampleBall(32.5, 32.5, .31, 0, ["laser"], undefined, upgrade);
      return { scene };
    }
    scene.addSampleBall(23.5, 32.5, .52, 0, ["laser"], undefined, upgrade);
    return { scene };
  }
  const previewMaterial: Partial<Record<Action, M>> = {
    ignite: M.Water, freeze: M.Lava, pierce: M.Adhesive,
    ...(upgrade === "relay" ? { arc: M.Water } : {}),
    ...(upgrade === "ripple" ? { shock: M.Water } : {}),
  };
  const target = recipe.kind === "ball" ? recipe.material : previewMaterial[recipe.action] ?? M.Rock;
  if (state === "vortex" && (recipe.kind === "action" || target === M.Water || target === M.Steam)) {
    scene.paintSample(23, 29, 21, 1, M.Rock, { grade: 1, heat: 105 });
    scene.paintSample(27, 29, 3, 1, M.Adhesive, { grade: 0, heat: 105 });
    scene.paintSample(34, 29, 4, 1, M.Rock, { grade: 2, heat: 105 });
    scene.paintSample(23, 36, 21, 1, M.Rock, { grade: 2, heat: 30 });
    paint(27, 36, 4, 1, M.Elastic);
    paint(34, 36, 3, 1, M.Adhesive);
    paint(23, 30, 1, 6, M.Rock);
    paint(43, 30, 1, 6, M.Rock);
    paint(25, 28, 4, 1, M.Rock);
    paint(35, 37, 4, 1, M.Rock);
    if (recipe.kind === "action" || target === M.Water) {
      if (upgrade === "range") paint(38, 35, 5, 1, M.Water);
      else paint(31, 35, 6, 1, M.Water);
      if (upgrade === "tide") paint(32, 34, 6, 1, M.Water);
    }
    if (recipe.kind === "action" || target === M.Steam) {
      paint(25, 30, 3, 1, M.Steam);
      if (upgrade === "eddy") paint(24, 31, 4, 1, M.Steam);
    }
    scene.addSampleBall(29.5, 32.5, .18, 0.015, ["vortex"], undefined, upgrade);
    return { scene };
  }
  if (state === "laser" && target === M.Ice) {
    scene.paintSample(20, 32, 2, 9, M.Rock, { grade: 2, heat: 30 });
    paint(30, 26, 3, 17, M.Ice);
    scene.setDevMaterials(true);
    scene.setBuild({ [M.Rock]: ["laser"] });
    scene.addSampleBall(25.5, 36.5, -.43, -.17, []);
    return { scene };
  }
  if (state === "shock" && target === M.Water) {
    paint(22, 38, 2, 6, M.Rock);
    paint(42, 38, 2, 6, M.Rock);
    paint(22, 43, 22, 2, M.Rock);
    paint(24, 39, 18, 4, M.Water);
    scene.addSampleBall(29.5, 35.5, .37, .64, ["shock"], undefined, upgrade);
    return { scene };
  }
  if (state === "laser" && target === M.Water) {
    trough();
    paint(14, 28, 37, 1, M.Rock);
    paint(28, 38, 17, 8, M.Water);
    scene.addSampleBall(24, 40.5, .61, .10, ["laser"]);
    return { scene };
  }
  if (state === "arc" && (target === M.Water || isSolid(target))) {
    const water = target === M.Water;
    const height = water ? 39 : 32;
    const distance = upgrade === "range" ? (water ? 6 : 14) : upgrade === "relay" ? 4 : 5;
    scene.paintSample(22, height - distance, 22, 2, water ? M.Rock : target, { heat: 30, grade: 1 });
    scene.paintSample(22, height + distance - 1, 22, 2, water ? M.Rock : target, { heat: 30, grade: 1 });
    if (water) paint(24, height - 2, 20, 5, M.Water);
    if (upgrade === "branches") {
      paint(24, 32, 2, 1, M.Rock);
      paint(32, 32, 2, 1, M.Rock);
      paint(31, 30, 2, 2, M.Rock);
    }
    scene.addSampleBall(28.5, height + .5, .37, 0, ["arc"], undefined, upgrade);
    return { scene };
  }
  let x = 25.5;
  let y = 29.5;
  let vy = (32.5 - y) * .72 / (35 - x);
  if (state === "gravity" && (isSolid(target) || target === M.Air)) {
    x = 28.5;
    y = 31.5;
    vy = .22;
    if (target === M.Air) paint(39, 27, 1, 6, M.Rock);
    scene.addSampleBall(x, y + 3, .72, vy, []);
  }
  if (state === "laser" && isSolid(target)) {
    x = 24.5;
    y = 36.5;
    vy = (33.5 - y) * .72 / (35 - x);
  }
  if (target === M.Steam) {
    paint(14, 21, 39, 2, M.Rock);
    paint(29, 23, 18, 8, target);
    y = 27.5;
    vy = 0;
  } else if (isLiquid(target)) {
    trough();
    paint(26, 39, 18, 7, target);
    if (state === "shock") paint(24, 44, 24, 2, M.Rock);
    y = 36.2;
    vy = .36;
    x = 22;
  } else if (isSolid(target)) {
    if (target === M.Rock && (state === "fire" || state === "frost")) {
      scene.paintSample(35, 26, 6, 15, target, { heat: state === "fire" ? 5 : 118, grade: 2 });
    } else paint(35, 26, 6, 15, target);
  }
  const setup: Exclude<Action, "split">[] = [];
  if (state === "fire") setup.push("ignite");
  if (state === "frost") setup.push("freeze");
  if (state !== "neutral" && state !== "fire" && state !== "frost" && state !== "split") setup.push(state);
  if (state === "split" && target !== M.Air) {
    scene.setDevMaterials(true);
    scene.setBuild({ [target]: ["split"] });
  }
  scene.addSampleBall(x, y, .72, vy, setup, state === "split" ? .33 : undefined, upgrade);
  return { scene };
}

function viewAtlas(format: Format) {
  let atlas = atlases.get(format);
  if (!atlas) {
    const { columns, rows } = formats[format];
    const canvas = document.createElement("canvas");
    const renderer = new Renderer(canvas, TILE * columns, TILE * rows, true);
    renderer.fogDisabled = true;
    atlas = { canvas, renderer };
    atlases.set(format, atlas);
  }
  return atlas;
}

export class SamplePreview {
  readonly context: CanvasRenderingContext2D;
  private running?: ReturnType<typeof createScene>;
  private tick = 0;
  private tiles = new Uint8Array(TILE * TILE * 2);
  private flashes: SampleFlash[] = [];
  private trail: { x: number; y: number }[] = [];
  private motion?: { at: number; before: Float32Array; current: ReturnType<SamplePreview["frame"]> };

  constructor(readonly canvas: HTMLCanvasElement, private readonly recipe: Recipe, private lead = 0, private readonly painter?: (frame: SampleFrame) => void) {
    this.context = canvas.getContext("2d")!;
  }

  present(frame: SampleFrame) {
    if (this.painter) {
      this.painter(frame);
      return;
    }
    if (this.canvas.width !== frame.width || this.canvas.height !== frame.height) {
      this.canvas.width = frame.width;
      this.canvas.height = frame.height;
    }
    this.context.fillStyle = "#0a0b0f";
    this.context.fillRect(0, 0, frame.width, frame.height);
    this.context.globalAlpha = frame.opacity ?? 1;
    this.context.drawImage(frame.source, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
    this.context.globalAlpha = 1;
    paintSampleFlashes(this.context, frame, 0, 0, frame.width);
  }

  get crop() {
    if (this.recipe.kind === "matter") return { width: 46, height: 34, y: 32 };
    if (this.recipe.kind === "action") {
      const y = this.recipe.action === "ignite" || this.recipe.action === "freeze" || this.recipe.upgrade === "relay" ? 39 : 32;
      if (this.recipe.action === "arc" && this.recipe.upgrade === "range") return { width: 36, height: 34, y };
      if (this.recipe.action === "vortex") return { width: 26, height: 15, y: 33 };
      return { width: 26, height: 24, y };
    }
    return { width: 30, height: 24, y: isLiquid(this.recipe.material) && this.recipe.state !== "vortex" ? 39 : 32 };
  }

  get smoothMotion() {
    return this.recipe.kind === "action" ? this.recipe.action === "vortex" :
      this.recipe.kind === "ball" && this.recipe.state === "vortex";
  }

  interpolatedFrame(time: number) {
    if (!this.motion) {
      const current = this.frame(0);
      this.motion = { at: time, before: current.balls, current };
    }
    let motion = this.motion;
    const elapsed = time - motion.at;
    if (elapsed >= vortexStepMs) {
      const tick = this.tick;
      const current = this.frame(1);
      const before = this.tick > tick && current.balls.length === motion.current.balls.length ? motion.current.balls : current.balls;
      motion = this.motion = {
        at: elapsed < vortexStepMs * 2 ? motion.at + vortexStepMs : time,
        before, current,
      };
    }
    const progress = (time - motion.at) / vortexStepMs;
    const balls = motion.current.balls.slice();
    for (let i = 0; i < balls.length; i += BALL_FRAME_STRIDE) {
      balls[i] = motion.before[i]! + (balls[i]! - motion.before[i]!) * progress;
      balls[i + 1] = motion.before[i + 1]! + (balls[i + 1]! - motion.before[i + 1]!) * progress;
    }
    const loop = Math.max(0, this.tick - 1 + progress);
    const opacity = Math.max(0, Math.min(1, loop / 3, (vortexCycle - loop) / 3));
    return { ...motion.current, balls, opacity, startedAt: motion.at };
  }

  frame(steps: number) {
    const cycle = this.recipe.kind === "matter" ? matterCycle : this.smoothMotion ? vortexCycle : ballCycle;
    if (!this.running || this.tick >= cycle) {
      this.running = createScene(this.recipe);
      this.tick = 0;
      this.flashes = [];
      this.trail = [];
      steps += this.lead;
      this.lead = 0;
    }
    const { scene, feed } = this.running;
    const state = this.recipe.kind === "action" ? this.recipe.action : this.recipe.kind === "ball" ? this.recipe.state : undefined;
    for (let i = 0; i < steps; i++, this.tick++) {
      if (feed !== undefined && this.tick % (feed === M.Lava ? 4 : 5) === 0 && this.tick < 38) {
        const steam = feed === M.Steam;
        const x = steam ? 28 : 29;
        const y = steam ? 40 : 17;
        if (scene.material[y * TILE + x] === M.Air) scene.paintSample(x, y, steam ? 4 : 7, 2, feed);
      }
      scene.step();
      if (state === "gravity" || state === "magnet") {
        const ball = scene.balls.length > 1 ? scene.balls[1] : scene.balls[0];
        if (ball) {
          this.trail.push({ x: ball.x, y: ball.y });
          if (this.trail.length > 17) this.trail.shift();
        }
      }
    }
    const frame = scene.frame();
    if (frame.tiles.length) this.tiles.set(frame.tiles);
    this.flashes = this.flashes.filter(flash => flash.until > this.tick);
    for (let i = 0; i < frame.reactions.length && this.flashes.length < 20; i += 5) {
      const kind = frame.reactions[i]!;
      if (kind === ReactionFlash.Melt && this.recipe.kind === "ball" &&
          this.recipe.state === "laser" && this.recipe.material === M.Ice) continue;
      this.flashes.push({ kind, x: frame.reactions[i + 1]!, y: frame.reactions[i + 2]!,
        ex: frame.reactions[i + 3]!, ey: frame.reactions[i + 4]!, until: this.tick + sampleFlashDuration(kind) });
    }
    const flashes: SampleFlash[] = this.flashes.map(flash => ({
      ...flash, progress: 1 - (flash.until - this.tick) / sampleFlashDuration(flash.kind),
    }));
    for (let i = 0; i < frame.beams.length; i += BEAM_FRAME_STRIDE) {
      flashes.push({ kind: ReactionFlash.Laser, x: frame.beams[i]!, y: frame.beams[i + 1]!,
        ex: frame.beams[i + 2]!, ey: frame.beams[i + 3]!, strength: frame.beams[i + 4]!, until: this.tick });
    }
    return { tiles: this.tiles, balls: frame.balls, flashes, trail: this.trail, flow: frame.flow };
  }
}

function sampleFlashDuration(kind: ReactionFlash) {
  if (kind === ReactionFlash.WaterShock || kind === ReactionFlash.Blast) return 16;
  if (kind === ReactionFlash.Arc || kind === ReactionFlash.ArcSurge) return 10;
  if (kind === ReactionFlash.Poison) return 14;
  return 5;
}

export function paintSampleFlashes(ctx: CanvasRenderingContext2D, frame: SampleFrame, left: number, top: number, width: number, square = false) {
  if (!frame.flashes.length && !frame.trail?.length) return;
  const colors = ["#b2f674", "#9aefff", "#ff8fc9", "#b8dc82", "#c0f1ff", "#83caff"];
  const originW = square ? Math.min(frame.width, frame.height) : frame.width;
  const ratio = width / originW;
  const scale = frame.scale * ratio;
  const centerX = left + width / 2;
  const centerY = top + (square ? width : frame.height * ratio) / 2;
  ctx.save();
  ctx.globalAlpha = .68;
  ctx.lineWidth = Math.max(.85, scale * .16);
  if (frame.trail) for (let i = 1; i < frame.trail.length; i++) {
    const previous = frame.trail[i - 1]!;
    const point = frame.trail[i]!;
    ctx.globalAlpha = .58 * i / frame.trail.length;
    ctx.strokeStyle = "#dec9ff";
    ctx.beginPath();
    ctx.moveTo(centerX + (previous.x - TILE / 2) * scale, centerY + (previous.y - frame.centerY) * scale);
    ctx.lineTo(centerX + (point.x - TILE / 2) * scale, centerY + (point.y - frame.centerY) * scale);
    ctx.stroke();
  }
  ctx.globalAlpha = .68;
  for (const flash of frame.flashes) {
    const x = centerX + (flash.x - TILE / 2) * scale;
    const y = centerY + (flash.y - frame.centerY) * scale;
    const ex = centerX + (flash.ex - TILE / 2) * scale;
    const ey = centerY + (flash.ey - frame.centerY) * scale;
    if (flash.kind === ReactionFlash.WaterShock || flash.kind === ReactionFlash.Blast) {
      ctx.globalAlpha = 1;
      const water = flash.kind === ReactionFlash.WaterShock;
      paintShockWave(ctx, x, y, (water ? flash.ey : flash.ex - flash.x) * scale, flash.progress ?? 0, water);
      ctx.globalAlpha = .68;
      continue;
    }
    if (flash.kind === ReactionFlash.Laser) {
      ctx.globalAlpha = 1;
      paintLaser(ctx, x, y, ex, ey, scale, flash.strength);
      ctx.globalAlpha = .68;
      continue;
    }
    if (flash.kind === ReactionFlash.Arc || flash.kind === ReactionFlash.ArcSurge || flash.kind === ReactionFlash.Poison) continue;
    ctx.strokeStyle = colors[flash.kind]!;
    ctx.lineWidth = Math.max(.85, scale * .16);
    ctx.beginPath();
    ctx.moveTo(x - scale * .4, y);
    ctx.lineTo(x, y - scale * .4);
    ctx.lineTo(x + scale * .4, y);
    ctx.lineTo(x, y + scale * .4);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSampleGallery(samples: readonly SamplePreview[], time: number, steps: number, format: Format = "matrix") {
  if (!samples.length) return;
  const { canvas, renderer } = viewAtlas(format);
  if (format === "detail") {
    const sample = samples[0]!;
    const { width, height, y } = sample.crop;
    const viewport = sample.canvas.getBoundingClientRect();
    const dpr = Math.min(1.65, window.devicePixelRatio || 1);
    const scale = Math.max(3, Math.min(48, Math.floor(Math.min(viewport.width / width, viewport.height / height) * dpr)));
    const pixels = { width: width * scale, height: height * scale };
    const smooth = sample.smoothMotion && steps === 1;
    const frame = smooth ? sample.interpolatedFrame(time) : { ...sample.frame(steps), opacity: 1, startedAt: time };
    renderer.update(new Uint16Array(2), frame.tiles, frame.balls, smooth ? frame.flow : new Float32Array(0),
      frame.startedAt, { start: frame.startedAt, duration: vortexStepMs });
    renderer.render({ x: TILE / 2, y, zoom: scale }, time, pixels, frame.flashes);
    sample.present({ source: canvas, x: 0, y: 0, ...pixels, time, scale, centerY: y, flashes: frame.flashes, trail: frame.trail, opacity: frame.opacity });
    return;
  }
  const { columns, scale } = formats[format];
  const sampleSize = TILE * scale;
  const tiles = new Uint8Array(samples.length * TILE * TILE * 2);
  const coords = new Uint16Array(samples.length * 2);
  const balls: number[] = [];
  const powerFlashes: PowerFlash[] = [];
  const effects: (readonly SampleFlash[])[] = [];
  const trails: (readonly { x: number; y: number }[])[] = [];
  samples.forEach((sample, index) => {
    const x = index % columns * TILE;
    const y = Math.floor(index / columns) * TILE;
    const frame = sample.frame(steps);
    effects.push(frame.flashes);
    for (const flash of frame.flashes) {
      if (flash.kind === ReactionFlash.Arc || flash.kind === ReactionFlash.ArcSurge || flash.kind === ReactionFlash.Poison) {
        powerFlashes.push({ ...flash, x: x + flash.x, y: y + flash.y, ex: x + flash.ex, ey: y + flash.ey });
      }
    }
    trails.push(frame.trail);
    coords.set([x, y], index * 2);
    tiles.set(frame.tiles, index * TILE * TILE * 2);
    for (let ball = 0; ball < frame.balls.length; ball += BALL_FRAME_STRIDE) {
      balls.push(frame.balls[ball]! + x, frame.balls[ball + 1]! + y, ...frame.balls.subarray(ball + 2, ball + BALL_FRAME_STRIDE));
    }
  });
  const width = Math.min(samples.length, columns) * sampleSize;
  const height = Math.ceil(samples.length / columns) * sampleSize;
  renderer.update(coords, tiles, Float32Array.from(balls));
  renderer.render({ x: width / (2 * scale), y: height / (2 * scale), zoom: scale }, time, { width, height }, powerFlashes);
  samples.forEach((sample, index) => {
    const { crop } = sample;
    const width = crop.width * scale;
    const height = crop.height * scale;
    const x = index % columns * sampleSize + (sampleSize - width) / 2;
    const y = Math.floor(index / columns) * sampleSize + (crop.y - crop.height / 2) * scale;
    sample.present({ source: canvas, x, y, width, height, time, scale, centerY: crop.y, flashes: effects[index]!, trail: trails[index]! });
  });
}
