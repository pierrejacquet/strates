import {
  ACCELERATION_LIMIT, ADHESIVE_MOBILITY, BALL_FRAME_STRIDE, BALL_RESTITUTION, BallEffect, HEIGHT, ICE_RESTITUTION, INITIAL_RADIUS, MAX_BALLS, MAX_SPEED, MIN_DRAG, MIN_LAVA_SPEED, MIN_RADIUS, MIN_WATER_SPEED, Material,
  ADHESIVE_PIERCE_BASE, ELASTIC_RESTITUTION, FROZEN_ADHESIVE_HEAT, FULL_BOUNCES, GRAVITY_ACCELERATION, MAGNET_RANGE, MAGNET_TICKS, STEAM_HEAT_CAP, STEAM_HEAT_GAIN,
  ROCK_RESTITUTION, ROCK_STRESS_COLD, ROCK_STRESS_HOT, VORTEX_RANGE, VORTEX_RANGE_BONUS, WATER_SHOCK_CELLS, WATER_SHOCK_RANGE, WET_ADHESIVE_MOBILITY,
  NUGGET_IMPACT, ReactionFlash, SHOCK_IMPACT, STANDARD_ROCK, START_CAVITY_RADIUS, START_ROCK_RADIUS, STARTING_CURRENCY, heatThresholds, rockGrades,
  TILE, WIDTH, actionMaterial, actionUnlocked, actions, budget, costOf, descentThreshold, initialLineage, isSolid, layerProfile, launchRadius, launchSpeed, lineageCost, liveBoostPrice, materials, passiveMaxRank, passivePrerequisites, passiveThresholds, shotRecoveryTicks,
  DEFAULT_MATTER_BUDGET, MAX_ARC_RANGE, arcProfile, impactRadius, isPower, MAX_POWER_RANK, nuggetPool, pointsFor, powerVariants, powers, shotCost, startingBuild,
  HEART_CAVITY_RADIUS, HEART_DIAMETER, HEART_HITS, HEART_IMPACT, HEART_REBUILD_MIN_TICKS, HEART_REBUILD_PER_STEP, HEART_REBUILD_MAX_RADIUS, HEART_REWARD, HEART_TILE, SURFACE_HEIGHT, SURFACE_VENT_INTERVAL, heartRebuildRadius, minimumHeartDistance,
} from "./rules.js";
import type { Action, Build, ConfigurationResult, DevSpecialties, DraftCard, FieldView, GameSettings, Lineage, NuggetOffer, PixelInspection, PowerLoadout, PowerUpgrade, Shot, Stats, Terrain } from "./rules.js";
import { NUGGET_LAYOUT, discoveryRarity, nuggetDraft, nuggetSpecialization, placeNuggets, rollDiscoveryCards } from "./nuggets.js";
import type { DraftDrought } from "./nuggets.js";
import { generateBiomePatches } from "./terrain-generation.js";

type Ball = {
  x: number; y: number; vx: number; vy: number; r: number; heat: number;
  magnet: number; pierce: number; medium: Material;
  boostFlash: number; splitFlash: number; elements: number; shock: boolean; ricochet: number;
  lastAdhesive: number;
  launchX: number; launchY: number; gravity: boolean; paidLiveBoost: number;
  poisonUntil?: number; arcUntil?: number; arcNext?: number; laserNext?: number;
  laserUntil?: number; laserActive?: boolean; beamX?: number; beamY?: number;
  transmittedX?: number; transmittedY?: number; reflectedX?: number; reflectedY?: number;
  laserUpgrades?: PowerUpgrade[]; arcUpgrades?: PowerUpgrade[]; sideBeams?: number[];
  poisonUpgrades?: PowerUpgrade[]; vortexUpgrades?: PowerUpgrade[];
  vortexActive?: boolean; vortexUntil?: number; vortexNext?: number; laserPhaseStart?: number;
  liftLockedUntil?: number; gasEscape?: number;
  poisonRank?: number; arcRank?: number; laserRank?: number; shockRank?: number;
  shockUpgrades?: PowerUpgrade[]; ricochetUpgrades?: PowerUpgrade[]; glanceReadyAt?: number;
  spin?: number; rotation?: number;
};
type Regrowth = { at: number; kind: Material.Adhesive | Material.Ice | Material.Rock; heart?: true; retries?: number };
type Corrosion = { at: number; hops: number; damage?: number; delay?: number; from?: number };
type Heart = { index: number; extracted: boolean; shape?: 1; maxHits?: number; sweep?: number };
const LEGACY_DRY_GAS = 9;
const migrateMaterial = (material: Material | typeof LEGACY_DRY_GAS) =>
  material === LEGACY_DRY_GAS ? Material.Steam : material === Material.Soft ? Material.Rock : material;

export type CampaignSnapshot = {
  version: 1; width: number; height: number; seed: number; level: number;
  target: number; destroyed: number; total: number; currency: number;
  shotsFired?: number;
  ticks: number; nextShot: number; phase: number; randomState: number;
  material: Uint8Array; temperature: Uint8Array; integrity: Uint8Array; objective: Uint8Array;
  fog: Uint8Array; revealed: Uint8Array; remaining: Uint16Array; pending: number[];
  balls: (Omit<Ball, "medium" | "launchX" | "launchY" | "gravity" | "paidLiveBoost"> &
    { medium: Material | typeof LEGACY_DRY_GAS } & Partial<Pick<Ball, "launchX" | "launchY" | "gravity" | "paidLiveBoost">>)[];
  build: Partial<Record<Terrain | typeof LEGACY_DRY_GAS, (Action | "grow")[]>>; lineage: Omit<Lineage, "thermalMass" | "conduction"> & Partial<Pick<Lineage, "thermalMass" | "conduction">>;
  touched?: (Terrain | typeof LEGACY_DRY_GAS)[]; earned?: Action[]; legacyActions?: Action[]; rockDensity?: Uint8Array;
  rockRules?: 2;
  terrainRules?: 2;
  laserRules?: 2;
  fieldActions?: Action[];
  arrivalShot?: boolean;
  nuggets?: number; nuggetsSpent?: number; deposits?: number[]; nuggetRules?: 2 | typeof NUGGET_LAYOUT; trials?: Action[];
  draftTicket?: boolean; draftRules?: 2 | 3 | 4; draftCards?: DraftCard[]; draftDrought?: DraftDrought; legacyPaidDraft?: boolean; debt?: number;
  powers?: PowerLoadout;
  corrosion?: [number, Corrosion][]; regrowth?: [number, number | Regrowth][];
  heart?: Heart;
  surface?: true;
};

const turn = (vx: number, vy: number, angle: number) => ({
  vx: vx * Math.cos(angle) - vy * Math.sin(angle), vy: vx * Math.sin(angle) + vy * Math.cos(angle),
});
const FOG_RADIUS = 8;
const fogBrush = Array.from({ length: (2 * FOG_RADIUS + 1) ** 2 }, (_, i) => {
  const dx = i % (2 * FOG_RADIUS + 1) - FOG_RADIUS;
  const dy = Math.floor(i / (2 * FOG_RADIUS + 1)) - FOG_RADIUS;
  return { dx, dy, light: Math.round(255 * (1 - Math.hypot(dx, dy) / (FOG_RADIUS + 1))) };
}).filter(point => point.light > 0);
const MAX_IMPACTS = 96;
const MAX_BALL_COLLISION_CHECKS = 4096;
const MAX_REACTION_FLASHES = 96;
const LASER_STEAM_HEAT = 185;
const LASER_DAMAGE_INTERVAL = 18;
const MAX_CORROSION = 384;
const MAX_REGROWTH = 256;
const MAX_HEART_REGROWTH = 8192;
const HEART_SWEEP_PER_STEP = 640;
const HEART_PATTERN = [
  "....1...1....",
  "...121.121...",
  "..123222321..",
  ".12334443321.",
  "1233456543321",
  "1234567654321",
  "1235678765321",
  "1234567654321",
  ".12345654321.",
  ".12334443321.",
  "..123232321..",
  "...121.121...",
  "....1...1....",
];
const MAX_FLOW_ROUTES = 26_000;
const FLOW_OUTLET_RANGE = 8;
const WATER_LEVEL_RANGE = 64;
const ARC_RAYS = Array.from({ length: 24 }, (_, index) => {
  const angle = index * Math.PI / 12;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const ray: { x: number; y: number; distanceSquared: number }[] = [];
  for (let distance = 1; distance <= MAX_ARC_RANGE; distance++) {
    const x = Math.round(dx * distance);
    const y = Math.round(dy * distance);
    if (ray.at(-1)?.x === x && ray.at(-1)?.y === y) continue;
    ray.push({ x, y, distanceSquared: x * x + y * y });
  }
  return ray;
});

function noise(field: Float32Array, columns: number, x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const tx = fx * fx * (3 - 2 * fx);
  const ty = fy * fy * (3 - 2 * fy);
  const cell = iy * columns + ix;
  const top = field[cell]! + (field[cell + 1]! - field[cell]!) * tx;
  const bottom = field[cell + columns]! + (field[cell + columns + 1]! - field[cell + columns]!) * tx;
  return top + (bottom - top) * ty;
}

function canFlowThrough(source: Material, destination: number) {
  return destination === Material.Air ||
    ((source === Material.Water || source === Material.Lava) && destination === Material.Steam);
}

export class Simulation {
  readonly columns: number;
  readonly rows: number;
  readonly material: Uint8Array;
  readonly temperature: Uint8Array;
  readonly integrity: Uint8Array;
  private readonly rockDensity: Uint8Array;
  readonly objective: Uint8Array;
  readonly revealed: Uint8Array;
  readonly remaining: Uint16Array;
  private readonly fog: Uint8Array;
  private readonly impacts = new Float32Array(MAX_IMPACTS * 3);
  private impactCount = 0;
  private pulseSlots = 120;
  private vortexCursor = -1;
  private readonly reactionFlashes: number[] = [];
  private deposits = new Set<number>();
  private readonly oreChunks: Uint8Array;
  private nuggets = 0;
  private nuggetsSpent = 0;
  private draftTicket = false;
  private legacyDraftVersion: 2 | 3 | undefined;
  private draftCards: DraftCard[] | undefined;
  private draftDrought: DraftDrought = {};
  private legacyPaidDraft = false;
  private debt = 0;
  private trials: Action[] = [];
  private powers: PowerLoadout = {};
  private corrosion = new Map<number, Corrosion>();
  private regrowth = new Map<number, Regrowth>();
  private heart: Heart | undefined;
  private readonly heartCells = new Map<number, number>();
  private readonly heartChunks = new Set<number>();
  private surface = false;
  private readonly ground: Uint8Array;
  private readonly ventReady: Uint32Array;
  private debugFog = false;
  private devMaterials = false;
  private devSpecialties: DevSpecialties | undefined;
  private previewBuild = false;
  private touched: Terrain[] = [];
  private earned: Action[] = [];
  private arrivalShot = false;
  private legacyActions: Action[] = [];
  private readonly magnetX = new Float32Array(MAX_BALLS);
  private readonly magnetY = new Float32Array(MAX_BALLS);
  private readonly magnetSpin = new Float32Array(MAX_BALLS);
  private readonly previousX = new Float32Array(MAX_BALLS);
  private readonly previousY = new Float32Array(MAX_BALLS);
  private ballCollisions = false;
  private readonly stamped: Uint16Array;
  private readonly active: Uint8Array;
  private readonly dirty = new Set<number>();
  private readonly pending: number[] = [];
  private pendingHead = 0;
  private phase = 1;
  private randomState = 1;
  private tickCount = 0;
  private nextShot = 0;
  private tickMs = 0;
  private children: Ball[] = [];
  private flow: number[] = [];
  private flowView: FieldView | undefined;
  private readonly fluidColumnValid: Uint8Array;
  private readonly airBlocks: Uint32Array;
  private readonly liquidBlocks: Uint32Array;
  private build: Build = structuredClone(startingBuild);
  private lineage: Lineage = { ...initialLineage };
  balls: Ball[] = [];
  target = 0;
  destroyed = 0;
  total = 0;
  currency = STARTING_CURRENCY;
  private shotsFired = 0;
  level = 0;
  seed = 0;

  constructor(readonly width = WIDTH, readonly height = HEIGHT, private readonly preview = false) {
    if (width < TILE || height < TILE || width % TILE || height % TILE) throw new RangeError("Terrain incompatible avec la taille des blocs.");
    this.columns = width / TILE;
    this.ground = new Uint8Array(width);
    this.ventReady = new Uint32Array(width);
    this.rows = height / TILE;
    const cells = width * height;
    const chunks = this.columns * this.rows;
    this.material = new Uint8Array(cells);
    this.temperature = new Uint8Array(cells);
    this.integrity = new Uint8Array(cells);
    this.rockDensity = new Uint8Array(cells / 4);
    this.objective = new Uint8Array(cells);
    this.stamped = new Uint16Array(cells);
    this.revealed = new Uint8Array(chunks);
    this.remaining = new Uint16Array(chunks);
    this.active = new Uint8Array(chunks);
    this.fog = new Uint8Array(cells);
    this.fluidColumnValid = new Uint8Array(cells / 32);
    this.airBlocks = new Uint32Array(cells / 32);
    this.liquidBlocks = new Uint32Array(cells / 32);
    this.oreChunks = new Uint8Array(chunks);
  }

  private random() {
    let value = this.randomState | 0;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    this.randomState = value;
    return (value >>> 0) / 4294967296;
  }

  private chunk(x: number, y: number) {
    return (y >>> 6) * this.columns + (x >>> 6);
  }

  paintSample(x: number, y: number, width: number, height: number, material: Material, setup?: { heat: number; grade: number }) {
    const heat = setup?.heat ?? (material === Material.Air ? 30 : materials[material].heat);
    for (let row = y; row < y + height; row++) for (let column = x; column < x + width; column++) {
      this.write(column, row, material, heat);
      if (setup && material === Material.Rock) {
        const index = row * this.width + column;
        this.setRockGrade(index, setup.grade);
        this.integrity[index] = rockGrades[setup.grade]!.hits;
      }
    }
  }

  addSampleBall(x: number, y: number, vx: number, vy: number, effects: readonly Exclude<Action, "split">[],
    radius = INITIAL_RADIUS, upgrade?: PowerUpgrade) {
    this.spawn(x, y, vx, vy);
    const ball = this.balls[this.balls.length - 1]!;
    ball.r = radius;
    for (const effect of effects) this.applyAction(ball, effect, x | 0, y | 0, 1, upgrade ? [upgrade] : undefined);
  }

  private rockGrade(index: number) {
    return (this.rockDensity[index >>> 2]! >> ((index & 3) * 2)) & 3;
  }

  private setRockGrade(index: number, grade: number) {
    const shift = (index & 3) * 2;
    this.rockDensity[index >>> 2] = (this.rockDensity[index >>> 2]! & ~(3 << shift)) | (grade << shift);
  }

  load(seed: number, level = 1) {
    this.seed = seed >>> 0;
    this.level = level;
    this.arrivalShot = false;
    this.corrosion.clear();
    this.regrowth.clear();
    this.heart = undefined;
    this.heartCells.clear();
    this.heartChunks.clear();
    this.surface = this.width >= 512 && this.height >= 512;
    this.reactionFlashes.length = 0;
    this.randomState = this.seed || 1;
    this.destroyed = 0;
    this.target = 0;
    this.balls = [];
    this.vortexCursor = -1;
    this.children = [];
    this.flow.length = 0;
    this.nextShot = 0;
    this.remaining.fill(0);
    this.revealed.fill(0);
    this.fog.fill(0);
    this.impactCount = 0;
    this.active.fill(0);
    this.stamped.fill(0);
    this.fluidColumnValid.fill(0);
    this.pending.length = 0;
    this.pendingHead = 0;
    this.dirty.clear();
    const step = 86;
    const cols = Math.ceil(this.width / step) + 4;
    const rows = Math.ceil(this.height / step) + 4;
    const rockMass = Float32Array.from({ length: cols * rows }, () => this.random());
    const fleckStep = 21;
    const fleckCols = Math.ceil(this.width / fleckStep) + 2;
    const fleckRows = Math.ceil(this.height / fleckStep) + 2;
    const flecks = Float32Array.from({ length: fleckCols * fleckRows }, () => this.random());
    const centerX = this.width / 2;
    const centerY = this.height / 2;
    const chamber = START_CAVITY_RADIUS;
    const profile = layerProfile(level);
    const patches = generateBiomePatches(this.width, this.height, profile, () => this.random());
    const xWarp = Float32Array.from({ length: this.width }, (_, x) => Math.sin(x / 51) * 25 + Math.sin(x / 183) * 33);
    const wall = Float32Array.from({ length: this.width }, (_, x) => {
      const dx = (x - centerX) * 0.84;
      return Math.sqrt(Math.max(0, chamber * chamber - dx * dx)) * (0.88 + 0.09 * Math.cos(x / 28) + 0.06 * Math.sin(x / 13));
    });
    this.setGroundProfile();

    for (let y = 0; y < this.height; y++) {
      const yWarp = Math.sin(y / 37) * 24 + Math.sin(y / 119) * 29;
      const dy = y - centerY;
      const ventDrift = Math.floor(4 * Math.sin(y / 16)) + this.seed % 509;
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        const chunk = this.chunk(x, y);
        let material = Material.Air;
        let grade = STANDARD_ROCK;
        const fromSurface = y - this.ground[x]!;
        const ground = this.surface && fromSurface === 0;
        if (fromSurface >= 0 && Math.abs(dy) >= wall[x]! &&
            !(this.surface && fromSurface > 0 && fromSurface < 144 && Math.abs((x + ventDrift) % 509 - 254) < 6 - fromSurface / 32)) {
          material = Material.Rock;
          const dx = x - centerX;
          if ((!this.surface || fromSurface > 4) && dx * dx + dy * dy > START_ROCK_RADIUS * START_ROCK_RADIUS) {
            const wx = (x + yWarp + step) / step;
            const wy = (y + xWarp[x]! + step) / step;
            const patch = patches[idx]!;
            if (patch) material = (patch - 1) as Terrain | Material.Air;
            else {
              const variation = noise(flecks, fleckCols, x / fleckStep, y / fleckStep) - .5;
              const density = noise(rockMass, cols, wx, wy) + variation * .38;
              grade = density < .49 ? 0 : density < .72 ? 1 : 2;
            }
          }
        }
        const objective = Number(!ground && isSolid(material));
        this.material[idx] = material;
        this.objective[idx] = objective;
        this.temperature[idx] = material === Material.Air ? 30 : materials[material].heat;
        if (material === Material.Rock) {
          this.setRockGrade(idx, grade);
          this.integrity[idx] = rockGrades[grade]!.hits;
        } else this.integrity[idx] = material === Material.Air ? 0 : materials[material].hits;
        if (objective) {
          this.remaining[chunk] = this.remaining[chunk]! + 1;
          this.target++;
        }
      }
    }
    if (level === 1 && this.height >= 512 && this.width >= 512) {
      this.reservoir(centerX - 29, centerY + 28, 16, 11, false);
      this.reservoir(centerX + 34, centerY + 36, 18, 12, true);
    }
    this.generateReservoirs(centerX, centerY);
    this.placeHeart();
    this.fortifyHeartGround(centerX, centerY);
    this.loadDeposits();
    this.discoverStartingCave(centerX, centerY, chamber);
    if (this.surface) this.exposeSurface(SURFACE_HEIGHT + 8);
    if (this.debugFog) this.queueAllTiles();
  }

  private setGroundProfile() {
    for (let x = 0; x < this.width; x++) {
      this.ground[x] = this.surface ? SURFACE_HEIGHT + Math.round(3 * Math.sin(x / 33 + this.seed % 91) + 2 * Math.sin(x / 11)) : 0;
      this.ventReady[x] = (x * 17) % SURFACE_VENT_INTERVAL;
    }
  }

  private fortifyHeartGround(startX: number, startY: number) {
    if (!this.heart || this.heart.extracted) return;
    const cx = this.heart.index % this.width;
    const cy = Math.floor(this.heart.index / this.width);
    for (let y = Math.max(0, cy - HEART_REBUILD_MAX_RADIUS); y <= Math.min(this.height - 1, cy + HEART_REBUILD_MAX_RADIUS); y++) {
      for (let x = Math.max(0, cx - HEART_REBUILD_MAX_RADIUS); x <= Math.min(this.width - 1, cx + HEART_REBUILD_MAX_RADIUS); x++) {
        const index = y * this.width + x;
        if (this.material[index] !== Material.Rock || !this.objective[index] || this.heartCells.has(index) ||
            (x - startX) ** 2 + (y - startY) ** 2 < 64 ** 2) continue;
        const influence = this.heartInfluence(x, y);
        const grade = influence <= .74 ? 2 : influence <= 1 ? 1 : 0;
        if (grade <= this.rockGrade(index)) continue;
        this.setRockGrade(index, grade);
        this.integrity[index] = rockGrades[grade]!.hits;
      }
    }
  }

  private sealGround() {
    if (!this.surface) return;
    for (let x = 0; x < this.width; x++) {
      const ground = this.ground[x]!;
      for (let y = 0; y <= ground; y++) {
        const index = y * this.width + x;
        if (this.objective[index]) {
          const chunk = this.chunk(x, y);
          this.objective[index] = 0;
          this.remaining[chunk] = this.remaining[chunk]! - 1;
          this.target--;
        }
        if (y < ground && (this.material[index] === Material.Air || this.material[index] === Material.Steam)) continue;
        this.material[index] = y === ground ? Material.Rock : Material.Air;
        this.temperature[index] = 30;
        this.integrity[index] = y === ground ? 1 : 0;
        this.setRockGrade(index, STANDARD_ROCK);
      }
    }
  }

  private groundClearance(x: number, radius: number) {
    let ground = 0;
    for (let column = Math.max(0, Math.floor(x - radius)); column <= Math.min(this.width - 1, Math.floor(x + radius)); column++) {
      ground = Math.max(ground, this.ground[column]!);
    }
    return ground + 1 + radius;
  }

  private exposeSurface(skyDepth: number) {
    for (let x = 0; x < this.width; x++) {
      let ground = 0;
      while (ground < skyDepth && !isSolid(this.material[ground * this.width + x]!)) ground++;
      for (let y = 0; y < ground + 11; y++) {
        const index = y * this.width + x;
        const light = 255 - Math.max(0, y - ground - 1) * 28;
        this.fog[index] = Math.max(this.fog[index]!, light);
      }
    }
    for (let id = 0; id < this.columns; id++) {
      this.revealed[id] = 1;
      this.dirty.add(id);
    }
  }

  private placeHeart() {
    if (!this.surface) return;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const angle = (this.seed % 997) * 2 * Math.PI / 997;
    const minimum = minimumHeartDistance(this.width, this.height);
    const eligible = (x: number, y: number) => {
      if (x < HEART_CAVITY_RADIUS || y < HEART_CAVITY_RADIUS + 26 ||
          x >= this.width - HEART_CAVITY_RADIUS || y >= this.height - HEART_CAVITY_RADIUS) return false;
      const index = y * this.width + x;
      if (this.material[index] !== Material.Rock || this.objective[index] !== 1 || this.fog[index]! >= 70) return false;
      const half = Math.floor(HEART_DIAMETER / 2);
      return HEART_PATTERN.every((row, dy) => {
        const start = index + (dy - half) * this.width - half;
        for (let dx = 0; dx < row.length; dx++) {
          if (row[dx] !== "." && this.fog[start + dx]! >= 70) return false;
        }
        return true;
      });
    };
    const bury = (x: number, y: number) => {
      const index = y * this.width + x;
      this.heart = { index, extracted: false, maxHits: HEART_HITS };
      this.assembleHeart(HEART_HITS);
    };
    for (let attempt = 0; attempt < 96; attempt++) {
      const direction = angle + attempt * 2.399963;
      const band = (this.seed % 9 + attempt * 7) % 17;
      const distance = minimum + 1 + band * Math.max(4, Math.floor(minimum / 32));
      const x = Math.round(cx + Math.cos(direction) * distance);
      const y = Math.round(cy + Math.sin(direction) * distance);
      if (Math.hypot(x - cx, y - cy) >= minimum && eligible(x, y) &&
          this.neighbors(y * this.width + x).every(index => isSolid(this.material[index]!))) {
        bury(x, y);
        return;
      }
    }
    // On a previously excavated plateau, find the nearest still-hidden seam.
    let best = Infinity;
    let position: [number, number] | undefined;
    for (let y = 64; y < this.height - 44; y += 11) for (let x = 44; x < this.width - 44; x += 11) {
      const distance = (x - cx) ** 2 + (y - cy) ** 2;
      if (distance < minimum ** 2 || distance >= best || !eligible(x, y)) continue;
      position = [x, y];
      best = distance;
    }
    if (position) bury(...position);
  }

  private assembleHeart(previousHits?: number) {
    this.heartCells.clear();
    this.heartChunks.clear();
    if (!this.heart || this.heart.extracted) return;
    const cx = this.heart.index % this.width;
    const cy = Math.floor(this.heart.index / this.width);
    const half = Math.floor(HEART_DIAMETER / 2);
    const radius = HEART_CAVITY_RADIUS;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || x >= this.width || y < 0 || y >= this.height) continue;
      const index = y * this.width + x;
      const glyph = Number(HEART_PATTERN[dy + half]?.[dx + half]);
      if (glyph) {
        this.heartCells.set(index, glyph);
        this.heartChunks.add(this.chunk(x, y));
        if (previousHits !== undefined) {
          this.material[index] = Material.Rock;
          this.setRockGrade(index, 2);
          this.integrity[index] = index === this.heart.index ? previousHits : rockGrades[2]!.hits;
          this.temperature[index] = 38;
        }
      } else if (previousHits !== undefined && dx * dx + dy * dy <= radius * radius) {
        if (this.objective[index]) {
          const chunk = this.chunk(x, y);
          this.objective[index] = 0;
          this.remaining[chunk] = this.remaining[chunk]! - 1;
          this.target--;
        }
        this.material[index] = Material.Air;
        this.integrity[index] = 0;
        this.temperature[index] = 30;
      }
    }
    this.heart.shape = 1;
  }

  private generateReservoirs(centerX: number, centerY: number) {
    const spacing = 264;
    for (let row = 0; row + spacing <= this.height; row += spacing) {
      for (let col = 0; col + spacing <= this.width; col += spacing) {
        const x = col + 58 + Math.floor(this.random() * (spacing - 116));
        const y = row + 58 + Math.floor(this.random() * (spacing - 116));
        if (Math.hypot(x - centerX, y - centerY) < 251) continue;
        this.reservoir(x, y, 14 + Math.floor(this.random() * 15), 8 + Math.floor(this.random() * 11), this.random() < 0.42);
      }
    }
  }

  private reservoir(cx: number, cy: number, rx: number, ry: number, full: boolean) {
    const shell = 5;
    const phase = this.random() * Math.PI * 2;
    const bank = 0.16 + this.random() * 0.30;
    const waterline = cy + Math.round((this.random() - 0.4) * ry);
    const shape = Array.from({ length: 2 * rx + 1 }, (_, index) => {
      const x = cx - rx + index;
      const dx = (x - cx) / rx;
      const outer = Math.pow(Math.max(0, 1 - dx * dx), bank);
      const ridge = Math.sin(dx * 7 + phase) * 0.19 + Math.sin(dx * 13 + phase * 0.5) * 0.09;
      const roof = cy - Math.round(ry * outer * (0.65 + ridge));
      const floor = Math.max(waterline + 1, cy + Math.round(ry * outer * (0.95 - ridge)));
      return { roof, floor };
    });
    for (let col = -shell; col < shape.length + shell; col++) {
      const x = cx - rx + col;
      let roof = Infinity;
      let floor = -Infinity;
      for (let neighbor = Math.max(0, col - shell); neighbor <= Math.min(shape.length - 1, col + shell); neighbor++) {
        roof = Math.min(roof, shape[neighbor]!.roof);
        floor = Math.max(floor, shape[neighbor]!.floor);
      }
      const interior = shape[col];
      for (let y = roof - shell; y <= floor + shell; y++) {
        const inside = interior && y >= interior.roof && y <= interior.floor;
        const contents = full || y >= waterline ? Material.Water : Material.Air;
        const material = inside ? contents : Material.Rock;
        this.placeGeneratedCell(x, y, material);
      }
    }
  }

  private placeGeneratedCell(x: number, y: number, material: Material) {
    const index = y * this.width + x;
    const objective = Number(isSolid(material));
    const delta = objective - this.objective[index]!;
    if (delta) {
      this.objective[index] = objective;
      const chunk = this.chunk(x, y);
      this.remaining[chunk] = this.remaining[chunk]! + delta;
      this.target += delta;
    }
    this.material[index] = material;
    this.temperature[index] = material === Material.Air ? 30 : materials[material].heat;
    this.integrity[index] = material === Material.Air ? 0 : materials[material].hits;
    if (material === Material.Rock) this.setRockGrade(index, STANDARD_ROCK);
  }

  setBuild(build: Build, restoring = false): ConfigurationResult {
    for (const id of Object.keys(build).map(Number) as Terrain[]) {
      const chain = build[id]!;
      if (!Object.hasOwn(materials, id) || !Array.isArray(chain) || chain.length > 10) return { ok: false, message: "Chaîne invalide." };
      if (chain.length && !restoring && !this.devMaterials && !this.touched.includes(id) &&
          chain.join() !== this.build[id]?.join()) return { ok: false, message: "Cette matière doit être touchée par une bille." };
      for (const action of chain) {
        if (!Object.hasOwn(actions, action) || (!restoring && !this.devMaterials && !this.unlocked(action))) {
          return { ok: false, message: "Cette action est encore verrouillée." };
        }
        if (actionMaterial(build, action) !== id) return { ok: false, message: "Une action ne peut équiper qu’une seule matière." };
      }
    }
    if (!restoring && costOf(build) > budget(this.total)) return { ok: false, message: "Budget commun insuffisant." };
    const charge = this.payLiveBoost(liveBoostPrice(build, this.lineage, this.powers));
    if (charge === null) return { ok: false, message: "Éclats insuffisants pour renforcer les billes en vol." };
    this.build = build;
    this.previewBuild = !restoring && this.devMaterials;
    return { ok: true, charge };
  }

  reorderBuild(build: Build): ConfigurationResult {
    const ids = new Set([...Object.keys(this.build), ...Object.keys(build)]);
    for (const id of ids) {
      const material = Number(id) as Terrain;
      const before = this.build[material] ?? [];
      const after = build[material] ?? [];
      if (String(material) !== id || !Object.hasOwn(materials, material) || !Array.isArray(after) ||
          before.length !== after.length || [...before].sort().join() !== [...after].sort().join()) {
        return { ok: false, message: "Chaque effet reste lié à la matière choisie à sa découverte." };
      }
    }
    this.build = build;
    return { ok: true, charge: 0 };
  }

  private loadDeposits(saved?: number[], rules?: CampaignSnapshot["nuggetRules"]) {
    const remaining = saved?.filter(index => this.material[index] === Material.Rock && this.objective[index] && !this.heartCells.has(index));
    this.deposits = remaining && rules === NUGGET_LAYOUT ? new Set(remaining)
      : placeNuggets(this.seed, this.width, this.height, this.material, this.objective, remaining?.length, this.heartCells);
    this.oreChunks.fill(0);
    for (const index of this.deposits) this.oreChunks[this.chunk(index % this.width, Math.floor(index / this.width))] = 1;
  }

  private inheritedDiscoveries() {
    return (Object.keys(actions) as Action[]).filter(action =>
      actionMaterial(this.build, action) === undefined &&
      (this.legacyActions.includes(action) || (isPower(action) && this.powers[action] !== undefined)));
  }

  private canBindDiscovery() {
    return this.devMaterials || this.touched.some(material => (this.build[material]?.length ?? 0) < 10);
  }

  private nuggetOffers(): NuggetOffer[] {
    if (this.draftCards) return this.draftCards.flatMap(({ id, upgrade }) =>
      Object.hasOwn(actions, id) ? [{ id: id as Action, ...(upgrade ? { upgrade } : {}) }] : []);
    const inherited = this.inheritedDiscoveries();
    const canBind = this.canBindDiscovery();
    if (!this.draftTicket) return canBind ? inherited.slice(0, 3).map(id => ({ id })) : [];
    const legacyVariants: Partial<Record<Action, PowerUpgrade[]>> = {
      laser: ["fan", "range", "force"], arc: ["range", "branches", "tempo", "force"],
    };
    const rolled = nuggetDraft(this.seed, this.nuggetsSpent, action => {
      if (inherited.includes(action)) return true;
      if (actionMaterial(this.build, action) === undefined) return !canBind;
      if (!isPower(action)) return true;
      const current = this.powers[action];
      return legacyVariants[action] ? (current?.upgrades?.length ?? 0) >= 2 : (current?.rank ?? 1) >= MAX_POWER_RANK;
    }, this.legacyDraftVersion !== 3);
    return rolled.slice(0, this.passiveOffer() === undefined ? 3 : 2).map(id => {
      if (!isPower(id) || actionMaterial(this.build, id) === undefined || !legacyVariants[id]) return { id };
      const owned = this.powers[id]?.upgrades ?? [];
      const available = legacyVariants[id].filter(upgrade => !owned.includes(upgrade));
      const upgrade = nuggetSpecialization(this.seed ^ powers.indexOf(id), this.nuggetsSpent, available);
      return upgrade ? { id, upgrade } : { id };
    });
  }

  private passiveCandidates() {
    return (Object.keys(passiveThresholds) as (keyof Lineage)[]).filter(key => {
      const prerequisite = passivePrerequisites[key];
      return (!this.legacyPaidDraft || this.total >= passiveThresholds[key]) && this.lineage[key] < passiveMaxRank(key) &&
        (prerequisite === undefined || this.lineage[prerequisite] > 0);
    });
  }

  private passiveOffer() {
    if (this.draftCards) return this.draftCards.find(card => Object.hasOwn(passiveThresholds, card.id))?.id as keyof Lineage | undefined;
    if (!this.draftTicket) return undefined;
    const candidates = this.passiveCandidates();
    if (!candidates.length) return undefined;
    return candidates[((this.seed ^ this.nuggetsSpent) >>> 0) % candidates.length];
  }

  private draftCandidates(): DraftCard[] {
    const cards: DraftCard[] = this.passiveCandidates().map(id => ({ id, rarity: discoveryRarity(id) }));
    const inherited = this.inheritedDiscoveries();
    const canBind = this.canBindDiscovery();
    for (const id of nuggetPool) {
      if (inherited.includes(id)) continue;
      if (actionMaterial(this.build, id) === undefined) {
        if (canBind) cards.push({ id, rarity: discoveryRarity(id) });
      } else if (isPower(id)) {
        const power = this.powers[id];
        const variants = powerVariants[id];
        if (variants) {
          if ((power?.upgrades?.length ?? 0) >= 2) continue;
          for (const upgrade of Object.keys(variants) as PowerUpgrade[]) {
            if (!power?.upgrades?.includes(upgrade)) cards.push({ id, upgrade, rarity: discoveryRarity(id, upgrade) });
          }
        } else if ((power?.rank ?? 1) < MAX_POWER_RANK) cards.push({ id, rarity: discoveryRarity(id) });
      }
    }
    return cards;
  }

  private draftGate() {
    return {
      price: Math.ceil(8 * 1.18 ** this.nuggetsSpent),
      opened: this.draftTicket,
      complete: !this.draftTicket && !this.draftCandidates().length,
    };
  }

  openDraft(): ConfigurationResult {
    const gate = this.draftGate();
    if (gate.opened || gate.complete) return { ok: false, message: "Tirage indisponible." };
    if (this.nuggets < gate.price) {
      return { ok: false, message: "Il manque des pépites pour ce tirage." };
    }
    this.nuggets -= gate.price;
    this.draftTicket = true;
    const draw = rollDiscoveryCards(this.seed, this.nuggetsSpent, this.draftCandidates(), this.draftDrought);
    this.draftCards = draw.cards;
    this.draftDrought = draw.drought;
    return { ok: true, charge: 0 };
  }

  private finishDraft() {
    if (!this.draftTicket) return;
    this.draftTicket = false;
    this.legacyDraftVersion = undefined;
    this.draftCards = undefined;
    this.legacyPaidDraft = false;
    this.nuggetsSpent++;
  }

  redeemPassive(stat: keyof Lineage): ConfigurationResult {
    if (!Object.hasOwn(passiveThresholds, stat) ||
        (this.draftCards ? !this.draftCards.some(card => card.id === stat) : stat !== this.passiveOffer())) {
      return { ok: false, message: "Cette découverte n’est plus disponible." };
    }
    const result = this.setLineage({ ...this.lineage, [stat]: this.lineage[stat] + 1 }, true, true);
    if (result.ok) this.finishDraft();
    return result;
  }

  redeemNugget(action: Action, material: Terrain, upgrade?: PowerUpgrade): ConfigurationResult {
    if (!this.nuggetOffers().some(offer => offer.id === action && offer.upgrade === upgrade)) {
      return { ok: false, message: "Cette découverte n’est plus disponible." };
    }
    const owner = actionMaterial(this.build, action);
    const chain = this.build[material] ?? [];
    if (!Object.hasOwn(materials, material) || material === Material.Soft ||
        (!this.devMaterials && !this.touched.includes(material) && owner !== material)) {
      return { ok: false, message: "Cette matière doit être touchée par une bille." };
    }
    if (owner !== undefined && owner !== material) return { ok: false, message: "L’effet reste lié à sa matière." };
    if (owner === undefined && chain.length >= 10) return { ok: false, message: "Cette matière a déjà dix effets." };
    const build = owner === undefined ? { ...this.build, [material]: [...chain, action] } : this.build;
    const loadout = { ...this.powers };
    if (isPower(action)) {
      const current = loadout[action];
      const rank = current?.rank ?? 0;
      const legacyRank = !upgrade && (action === "shock" || action === "ricochet" || this.legacyDraftVersion && action === "poison");
      const variants = legacyRank ? undefined : powerVariants[action];
      if (owner !== undefined && variants && (!upgrade || !Object.hasOwn(variants, upgrade) || current?.upgrades?.includes(upgrade))) {
        return { ok: false, message: "Choisis une spécialisation encore disponible." };
      }
      if (upgrade && (owner === undefined || !variants)) return { ok: false, message: "Cette spécialisation n’est pas disponible." };
      const selected = upgrade ? [...(current?.upgrades ?? []), upgrade] : current?.upgrades;
      loadout[action] = {
        rank: selected?.length ? Math.max(rank, 1 + selected.length) : !this.draftTicket ? Math.max(1, rank) : rank + 1,
        equipped: true,
        ...(selected?.length ? { baseRank: current?.baseRank ?? Math.max(1, rank), upgrades: selected } : {}),
      };
    } else if (upgrade) return { ok: false, message: "Cet effet ne possède pas de spécialisation." };
    const charge = this.payLiveBoost(liveBoostPrice(build, this.lineage, loadout), true)!;
    this.build = build;
    this.powers = loadout;
    this.finishDraft();
    if (!this.trials.includes(action)) this.trials.push(action);
    return { ok: true, charge };
  }

  private availableTrial() {
    return this.trials.findIndex(action => actionMaterial(this.build, action) !== undefined);
  }

  advance() {
    if (!this.descentReady()) return false;
    const early = this.destroyed < this.target;
    this.load((Math.imul(this.seed, 1664525) + 1013904223) >>> 0, this.level + 1);
    this.arrivalShot = early;
    return true;
  }

  private descentReady() {
    return this.heart ? this.heart.extracted : this.target > 0 && this.destroyed >= descentThreshold(this.level, this.target);
  }

  setLineage(lineage: Lineage, restoring = false, deferCharge = false): ConfigurationResult {
    for (const key of Object.keys(passiveThresholds) as (keyof Lineage)[]) {
      const rank = lineage[key];
      const limit = Math.max(restoring && key === "diameter" ? 12 : passiveMaxRank(key), this.lineage[key]);
      const prerequisite = passivePrerequisites[key];
      if (!Number.isInteger(rank) || rank < 0 || rank > limit ||
        (!restoring && rank > this.lineage[key] &&
          (this.total < passiveThresholds[key] || prerequisite !== undefined && this.lineage[prerequisite] === 0)) ||
        (!restoring && prerequisite !== undefined && rank > 0 && this.lineage[prerequisite] > 0 && lineage[prerequisite] === 0)) {
        return { ok: false, message: "Ce rang est encore verrouillé." };
      }
    }
    if (!restoring && lineageCost(lineage) > Math.max(pointsFor(this.total), lineageCost(this.lineage))) {
      return { ok: false, message: "Points d’amélioration insuffisants." };
    }
    const charge = this.payLiveBoost(liveBoostPrice(this.build, lineage, this.powers), deferCharge);
    if (charge === null) return { ok: false, message: "Éclats insuffisants pour renforcer les billes en vol." };
    this.lineage = lineage;
    return { ok: true, charge };
  }

  private payLiveBoost(premium: number, deferCharge = false) {
    if (premium <= liveBoostPrice(this.build, this.lineage, this.powers)) return 0;
    let charge = 0;
    for (const ball of this.balls) charge += Math.max(0, premium - ball.paidLiveBoost);
    if (charge > this.currency && !deferCharge) return null;
    const paid = Math.min(this.currency, charge);
    this.currency -= paid;
    this.debt += charge - paid;
    if (charge) for (const ball of this.balls) ball.paidLiveBoost = Math.max(ball.paidLiveBoost, premium);
    return charge;
  }

  setDevMaterials(enabled: boolean) {
    this.devMaterials = enabled;
    if (!enabled && this.previewBuild) {
      this.build = this.authenticBuild();
      this.previewBuild = false;
    }
  }

  setDevSpecialties(choices?: DevSpecialties) {
    this.devSpecialties = choices;
    if (choices) for (const ball of this.balls) this.applyDevSpecialties(ball);
  }

  setGameSettings(settings: GameSettings) {
    this.ballCollisions = settings.ballCollisions;
  }

  private applyDevSpecialties(ball: Ball) {
    if (!this.devSpecialties) return;
    for (const power of powers) {
      const selected = this.devSpecialties[power];
      if (selected?.length) this.applyAction(ball, power, ball.x | 0, ball.y | 0, 1, selected);
    }
  }

  private unlocked(action: Action) {
    return actionUnlocked(action, this.total, this.earned, this.legacyActions);
  }

  private authenticBuild(): Build {
    if (!this.previewBuild) return structuredClone(this.build);
    const build: Build = {};
    for (const id of Object.keys(this.build).map(Number) as Terrain[]) {
      build[id] = this.build[id]!.filter(action => this.unlocked(action));
    }
    return build;
  }

  private touch(material: Terrain) {
    if (!this.touched.includes(material)) this.touched.push(material);
  }

  private earn(action: Action) {
    if (!this.earned.includes(action)) this.earned.push(action);
  }

  private queueAllTiles() {
    for (let id = 0; id < this.revealed.length; id++) this.dirty.add(id);
  }

  setFogDisabled(disabled: boolean) {
    if (disabled === this.debugFog) return;
    this.debugFog = disabled;
    if (disabled) {
      for (const id of this.heartChunks) this.dirty.add(id);
      this.queueAllTiles();
    }
  }

  configuration() {
    return { build: this.build, lineage: this.lineage };
  }

  isMoving() {
    return this.pendingHead < this.pending.length || this.corrosion.size > 0 || this.regrowth.size > 0 ||
      this.balls.some(ball => ball.vx !== 0 || ball.vy !== 0);
  }

  snapshot(): CampaignSnapshot {
    return {
      version: 1, width: this.width, height: this.height, seed: this.seed, level: this.level,
      target: this.target, destroyed: this.destroyed, total: this.total, currency: this.currency,
      shotsFired: this.shotsFired,
      ticks: this.tickCount, nextShot: this.nextShot, phase: this.phase, randomState: this.randomState,
      material: this.material.slice(), temperature: this.temperature.slice(), integrity: this.integrity.slice(),
      objective: this.objective.slice(), fog: this.fog.slice(), revealed: this.revealed.slice(),
      remaining: this.remaining.slice(), pending: this.pending.slice(this.pendingHead),
      balls: structuredClone(this.balls), build: this.authenticBuild(), lineage: { ...this.lineage },
      touched: [...this.touched], earned: [...this.earned], legacyActions: [...this.legacyActions], rockDensity: this.rockDensity.slice(), rockRules: 2, terrainRules: 2, laserRules: 2,
      arrivalShot: this.arrivalShot,
      nuggets: this.nuggets, nuggetsSpent: this.nuggetsSpent, deposits: [...this.deposits], nuggetRules: NUGGET_LAYOUT, trials: [...this.trials],
      draftTicket: this.draftTicket, draftRules: this.legacyDraftVersion ?? 4,
      ...(this.draftCards ? { draftCards: this.draftCards.map(card => ({ ...card })) } : {}), draftDrought: { ...this.draftDrought },
      ...(this.legacyPaidDraft ? { legacyPaidDraft: true } : {}), debt: this.debt,
      powers: structuredClone(this.powers),
      corrosion: [...this.corrosion].map(([index, work]) => [index, { ...work }]),
      regrowth: [...this.regrowth].map(([index, work]) => [index, { ...work }]),
      ...(this.heart ? { heart: { ...this.heart } } : {}),
      ...(this.surface ? { surface: true } : {}),
    };
  }

  restore(save: CampaignSnapshot) {
    const grids = [save.material, save.temperature, save.integrity, save.objective, save.fog];
    if (save.version !== 1 || save.width !== this.width || save.height !== this.height ||
        grids.some(grid => !(grid instanceof Uint8Array) || grid.length !== this.material.length) ||
        (save.rockDensity !== undefined && (!(save.rockDensity instanceof Uint8Array) || save.rockDensity.length !== this.rockDensity.length)) ||
        save.revealed.length !== this.revealed.length || save.remaining.length !== this.remaining.length ||
        !Number.isInteger(save.currency) || save.currency < 0 || save.balls.length > MAX_BALLS ||
        (save.shotsFired !== undefined && (!Number.isSafeInteger(save.shotsFired) || save.shotsFired < 0)) ||
        save.pending.some(id => !Number.isInteger(id) || id < 0 || id >= this.active.length) ||
        (save.heart && (!Number.isInteger(save.heart.index) || save.heart.index < 0 || save.heart.index >= this.material.length))) {
      throw new Error("Sauvegarde incompatible.");
    }
    this.material.set(save.material);
    this.fluidColumnValid.fill(0);
    this.temperature.set(save.temperature);
    this.integrity.set(save.integrity);
    const migratedSteamChunks = new Set<number>();
    for (let index = this.material.indexOf(LEGACY_DRY_GAS); index !== -1; index = this.material.indexOf(LEGACY_DRY_GAS, index + 1)) {
      this.material[index] = Material.Steam;
      this.temperature[index] = Math.max(this.temperature[index]!, materials[Material.Steam].heat);
      migratedSteamChunks.add(this.chunk(index % this.width, Math.floor(index / this.width)));
    }
    if (save.rockDensity) this.rockDensity.set(save.rockDensity);
    else this.rockDensity.fill(0x55);
    if (save.rockRules !== 2) {
      const oldHits = [3, 5, 8, 12] as const;
      const newGrades = [0, 0, 1, 2] as const;
      for (let index = 0; index < this.material.length; index++) {
        if (this.material[index] !== Material.Rock) continue;
        const oldGrade = this.rockGrade(index) as 0 | 1 | 2 | 3;
        const grade = newGrades[oldGrade];
        this.setRockGrade(index, grade);
        const maximum = rockGrades[grade].hits;
        this.integrity[index] = Math.max(1, Math.min(maximum, Math.ceil(this.integrity[index]! * maximum / oldHits[oldGrade])));
      }
    }
    if (save.terrainRules !== 2) for (let index = 0; index < this.material.length; index++) {
      if (this.material[index] !== Material.Soft) continue;
      this.material[index] = Material.Rock;
      this.setRockGrade(index, 1);
      this.integrity[index] = Math.max(1, Math.min(this.integrity[index]!, rockGrades[1].hits));
    }
    this.objective.set(save.objective);
    this.fog.set(save.fog);
    this.revealed.set(save.revealed);
    this.remaining.set(save.remaining);
    this.seed = save.seed;
    this.level = save.level;
    this.surface = this.width >= 512 && this.height >= 512;
    this.target = save.target;
    this.setGroundProfile();
    this.sealGround();
    this.destroyed = save.destroyed;
    this.total = save.total;
    this.heart = save.heart ? { ...save.heart } : undefined;
    let migratingHeart = !save.heart?.shape;
    const previousHeart = this.heart;
    this.assembleHeart();
    if (!previousHeart) this.placeHeart();
    else if (!previousHeart.extracted) {
      const previousMaximum = previousHeart.maxHits ?? 18;
      const hits = Math.max(1, Math.min(HEART_HITS, Math.ceil(this.integrity[previousHeart.index]! * HEART_HITS / previousMaximum)));
      previousHeart.maxHits = HEART_HITS;
      this.integrity[previousHeart.index] = hits;
      const distance = this.heartDistance(this.width / 2, this.height / 2);
      if (hits === HEART_HITS && distance < minimumHeartDistance(this.width, this.height) &&
          [...this.heartCells.keys()].every(index => this.fog[index]! < 70)) {
        this.heart = undefined;
        this.placeHeart();
        if (this.heart) {
          this.integrity[previousHeart.index] = rockGrades[2]!.hits;
          migratingHeart = true;
        } else this.heart = previousHeart;
      }
      if (this.heart === previousHeart && !save.heart?.shape) this.assembleHeart(hits);
    }
    this.currency = save.currency;
    this.shotsFired = save.shotsFired ?? 0;
    this.tickCount = save.ticks;
    this.nextShot = save.nextShot;
    this.phase = save.phase;
    this.randomState = save.randomState;
    this.balls = [];
    this.children = [];
    this.build = structuredClone(startingBuild);
    this.lineage = { ...initialLineage };
    this.touched = [...new Set((save.touched ?? []).map(id => migrateMaterial(id) as Terrain))];
    this.earned = [...(save.earned ?? [])];
    this.arrivalShot = save.arrivalShot === true;
    this.nuggets = save.nuggets ?? 0;
    this.nuggetsSpent = save.nuggetsSpent ?? 0;
    this.draftTicket = save.draftTicket === true;
    this.draftCards = this.draftTicket ? save.draftCards?.map(card => ({ ...card })) : undefined;
    this.draftDrought = { ...save.draftDrought };
    this.legacyDraftVersion = this.draftTicket && !this.draftCards ? save.draftRules === 3 ? 3 : 2 : undefined;
    this.legacyPaidDraft = this.draftTicket && (save.draftRules === undefined || save.legacyPaidDraft === true);
    this.debt = save.debt ?? 0;
    this.trials = [...(save.trials ?? [])];
    this.corrosion = new Map((save.corrosion ?? []).map(([index, work]) => [index, { ...work }]));
    this.regrowth = new Map((save.regrowth ?? []).map(([index, work]) =>
      [index, typeof work === "number" ? { at: work, kind: Material.Adhesive } : { ...work }]));
    if (migratingHeart && this.heart && !this.heart.extracted) {
      for (const index of this.regrowth.keys()) {
        if (this.heartDistance(index % this.width, Math.floor(index / this.width)) <= HEART_CAVITY_RADIUS) this.regrowth.delete(index);
      }
    }
    this.reactionFlashes.length = 0;
    this.loadDeposits(save.deposits, save.nuggetRules);
    this.legacyActions = [...new Set([...(save.legacyActions ?? []), ...(save.fieldActions ?? [])])];
    this.powers = {};
    for (const power of powers) {
      const saved = save.powers?.[power];
      const equipped = Object.values(save.build).some(chain => chain.includes(power));
      if (saved && Number.isInteger(saved.rank) && saved.rank >= 1 && saved.rank <= MAX_POWER_RANK) {
        const variants = powerVariants[power];
        const selected = variants && saved.upgrades ?
          [...new Set(saved.upgrades)].filter(upgrade => Object.hasOwn(variants, upgrade)).slice(0, 2) : [];
        const baseRank = saved.baseRank && Number.isInteger(saved.baseRank) ? Math.min(saved.rank, Math.max(1, saved.baseRank)) :
          Math.max(1, saved.rank - selected.length);
        this.powers[power] = { rank: saved.rank, equipped, ...(selected.length ? { baseRank, upgrades: selected } : {}) };
      } else if (equipped || this.legacyActions.includes(power) ||
        (!save.powers && power === "ricochet" && save.total >= 1400 && this.earned.includes(power))) {
        this.powers[power] = { rank: 1, equipped };
      }
    }
    this.legacyActions = this.legacyActions.filter(action => !isPower(action));
    const migratedBuild: Build = {};
    for (const id of Object.keys(save.build).map(Number) as (Terrain | typeof LEGACY_DRY_GAS)[]) {
      const chain = save.build[id]!.filter((action): action is Action => action !== "grow" && actionMaterial(migratedBuild, action) === undefined);
      const destination = migrateMaterial(id) as Terrain;
      if (save.touched === undefined && chain.length) this.touch(destination);
      if (save.legacyActions === undefined) for (const action of chain) if (!this.unlocked(action)) this.legacyActions.push(action);
      migratedBuild[destination] = [...(migratedBuild[destination] ?? []), ...chain].slice(0, 10);
    }
    this.setBuild(migratedBuild, true);
    this.flow.length = 0;
    this.setLineage({ ...initialLineage, ...save.lineage }, true);
    const paidLiveBoost = liveBoostPrice(this.build, this.lineage, this.powers);
    this.balls = structuredClone(save.balls).map(({ vortexUntil, ...ball }) => {
      const length = Math.hypot(ball.vx, ball.vy) || 1;
      return {
        ...ball, launchX: ball.launchX ?? ball.vx / length, launchY: ball.launchY ?? ball.vy / length,
        ...(!ball.laserActive && (ball.laserUntil ?? 0) > save.ticks ? { laserActive: true } : {}),
        ...((vortexUntil ?? 0) > 0 ? { vortexActive: true } : {}),
        elements: (ball.elements & (BallEffect.Fire | BallEffect.Frost)) === (BallEffect.Fire | BallEffect.Frost)
          ? ball.elements & ~(ball.heat > 80 ? BallEffect.Frost : BallEffect.Fire) : ball.elements,
        medium: migrateMaterial(ball.medium),
        gravity: ball.gravity ?? false, paidLiveBoost: save.terrainRules === 2 && save.powers ? ball.paidLiveBoost ?? paidLiveBoost
          : Math.max(ball.paidLiveBoost ?? 0, paidLiveBoost),
      };
    });
    this.vortexCursor = this.balls.some(ball => ball.vortexActive) ? 0 : -1;
    if (this.surface) for (const ball of this.balls) {
      if (ball.y >= this.groundClearance(ball.x, ball.r)) continue;
      const x = Math.floor(ball.x);
      let y = Math.ceil(this.groundClearance(ball.x, ball.r));
      while (y < this.height && isSolid(this.material[y * this.width + x]!)) y++;
      ball.x = y < this.height ? x + .5 : this.width / 2;
      ball.y = y < this.height ? y + .5 : this.height / 2;
      ball.vy = Math.abs(ball.vy);
      ball.medium = this.material[Math.floor(ball.y) * this.width + Math.floor(ball.x)]!;
    }
    if (migratingHeart && this.heartCells.size) {
      for (const ball of this.balls) {
        const index = Math.floor(ball.y) * this.width + Math.floor(ball.x);
        if (!this.heartCells.has(index)) continue;
        const cx = this.heart!.index % this.width;
        const cy = Math.floor(this.heart!.index / this.width);
        let nearest = Infinity;
        let safeX = ball.x;
        let safeY = ball.y;
        for (let y = cy - HEART_CAVITY_RADIUS; y <= cy + HEART_CAVITY_RADIUS; y++) {
          for (let x = cx - HEART_CAVITY_RADIUS; x <= cx + HEART_CAVITY_RADIUS; x++) {
            if (x < 0 || y < 0 || x >= this.width || y >= this.height || this.material[y * this.width + x] !== Material.Air) continue;
            const distance = (x + .5 - ball.x) ** 2 + (y + .5 - ball.y) ** 2;
            if (distance >= nearest) continue;
            nearest = distance;
            safeX = x + .5;
            safeY = y + .5;
          }
        }
        ball.x = safeX;
        ball.y = safeY;
        ball.medium = Material.Air;
      }
    }
    if (save.laserRules !== 2) for (const ball of this.balls) {
      if (ball.laserActive) this.traceLaser(ball, ball.laserRank ?? 1, false);
    }
    this.pending.length = this.pendingHead = this.impactCount = 0;
    this.active.fill(0);
    this.stamped.fill(0);
    this.dirty.clear();
    if (this.surface) this.exposeSurface(SURFACE_HEIGHT + 8);
    for (const id of save.pending) this.wake(id);
    for (const id of migratedSteamChunks) this.wake(id);
    for (let id = 0; id < this.revealed.length; id++) if (this.revealed[id] || this.debugFog) this.dirty.add(id);
  }

  locate() {
    let best = -1;
    let min = Infinity;
    for (let id = 0; id < this.remaining.length; id++) {
      if (!this.remaining[id]) continue;
      const x = (id % this.columns) * TILE + TILE / 2;
      const y = Math.floor(id / this.columns) * TILE + TILE / 2;
      const rank = Math.hypot(x - this.width / 2, y - this.height / 2);
      if (rank < min) { min = rank; best = id; }
    }
    if (best < 0) return null;
    const left = (best % this.columns) * TILE;
    const top = Math.floor(best / this.columns) * TILE;
    for (let y = top; y < top + TILE; y++) {
      for (let x = left; x < left + TILE; x++) {
        if (this.objective[y * this.width + x]) return { x, y };
      }
    }
    return null;
  }

  inspect(x: number, y: number): PixelInspection {
    x = Math.floor(x);
    y = Math.floor(y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= this.width || y >= this.height ||
      (!this.debugFog && this.fog[y * this.width + x]! < 70)) return { material: null, hits: 0, maxHits: 0, available: false };
    const index = y * this.width + x;
    const material = this.material[index]! as Material;
    const heart = this.heartCells.has(index);
    const sealed = this.surface && y === this.ground[x];
    const rockGrade = material === Material.Rock ? this.rockGrade(index) : undefined;
    const coating = material !== Material.Adhesive ? undefined : this.temperature[index]! <= FROZEN_ADHESIVE_HEAT
      ? "frozen" : this.wetAdhesive(index) ? "wet" : undefined;
    return {
      material: material === Material.Air ? null : material, hits: this.integrity[heart ? this.heart!.index : index]!,
      ...(material === Material.Air ? {} : { temperature: this.temperature[index]! }),
      maxHits: heart ? HEART_HITS : rockGrade !== undefined ? rockGrades[rockGrade]!.hits : material === Material.Air ? 0 : materials[material].hits,
      ...(heart ? { heart: true } : {}),
      ...(sealed ? { sealed: true } : {}),
      ...(rockGrade === undefined ? {} : { rockGrade }),
      ...(coating === undefined ? {} : { coating }),
      ...(material === Material.Rock && this.deposits.has(index) ? { nugget: true } : {}),
      available: this.fog[index]! >= 70 && !isSolid(material) &&
        (!this.surface || y >= this.ground[x]! + 1),
    };
  }

  private discoverStartingCave(cx: number, cy: number, chamber: number) {
    const queue = [cy * this.width + cx];
    const frontier: number[] = [];
    this.fog[queue[0]!] = 255;
    for (let i = 0; i < queue.length; i++) {
      const index = queue[i]!;
      const x = index % this.width;
      const y = Math.floor(index / this.width);
      const id = this.chunk(x, y);
      this.revealed[id] = 1;
      this.dirty.add(id);
      let edge = false;
      for (const neighbor of [index - 1, index + 1, index - this.width, index + this.width]) {
        const nx = neighbor % this.width;
        const ny = Math.floor(neighbor / this.width);
        if (Math.abs(nx - cx) > chamber / 0.84 + 35 || Math.abs(ny - cy) > chamber + 35 ||
            nx < 0 || nx >= this.width || ny < 0 || ny >= this.height || isSolid(this.material[neighbor]!)) {
          edge = true;
        } else if (this.fog[neighbor] === 0) {
          this.fog[neighbor] = 255;
          queue.push(neighbor);
        }
      }
      if (edge) frontier.push(index);
    }
    for (const index of frontier) this.reveal(index % this.width, Math.floor(index / this.width));
  }

  private reveal(x: number, y: number) {
    const left = Math.max(0, x - FOG_RADIUS);
    const top = Math.max(0, y - FOG_RADIUS);
    const right = Math.min(this.width - 1, x + FOG_RADIUS);
    const bottom = Math.min(this.height - 1, y + FOG_RADIUS);
    let changed = false;
    for (const { dx, dy, light } of fogBrush) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx < left || tx > right || ty < top || ty > bottom) continue;
      const index = ty * this.width + tx;
      if (light <= this.fog[index]!) continue;
      this.fog[index] = light;
      changed = true;
    }
    if (!changed) return;
    for (let row = top >>> 6; row <= bottom >>> 6; row++) for (let col = left >>> 6; col <= right >>> 6; col++) {
      const id = row * this.columns + col;
      this.revealed[id] = 1;
      this.dirty.add(id);
    }
  }

  private visit(x: number, y: number) {
    const index = y * this.width + x;
    const material = this.material[index]!;
    if (this.fog[index]! < 255 && (!isSolid(material) || material === Material.Adhesive)) this.reveal(x, y);
  }

  private wake(id: number) {
    if (!this.active[id]) {
      this.active[id] = 1;
      this.pending.push(id);
    }
  }

  private disturb(x: number, y: number) {
    const column = (y >>> 5) * this.width + x;
    if (this.fluidColumnValid[column]) {
      const current = this.material[y * this.width + x]!;
      const bit = 1 << (y & 31);
      this.airBlocks[column] = current === Material.Air ? this.airBlocks[column]! & ~bit : this.airBlocks[column]! | bit;
      this.liquidBlocks[column] = canFlowThrough(Material.Water, current) ?
        this.liquidBlocks[column]! & ~bit : this.liquidBlocks[column]! | bit;
    }
    const id = this.chunk(x, y);
    this.wake(id);
    if (this.revealed[id] || this.debugFog) this.dirty.add(id);
    if ((x & 63) === 0 && x > 0) this.wake(id - 1);
    if ((x & 63) === 63 && x + 1 < this.width) this.wake(id + 1);
    if ((y & 63) === 0 && y > 0) this.wake(id - this.columns);
    if ((y & 63) === 63 && y + 1 < this.height) this.wake(id + this.columns);
  }

  private write(x: number, y: number, material: Material, heat: number, showTransition = true) {
    if (this.surface && y === this.ground[x]) return;
    const index = y * this.width + x;
    const previous = this.material[index]!;
    if (this.material[index] === Material.Water && material === Material.Steam &&
        (y === this.height - 1 || isSolid(this.material[index + this.width]!))) {
      this.recordImpact(x + 0.5, y + 0.5, Material.Steam);
    }
    if (isSolid(this.material[index]!) && !isSolid(material) && this.fog[index]! < 255) this.reveal(x, y);
    const removed = this.objective[index] && !isSolid(material);
    if (removed) {
      this.objective[index] = 0;
      const id = this.chunk(x, y);
      this.remaining[id] = this.remaining[id]! - 1;
      this.destroyed++;
      this.total++;
      if (this.debt > 0) this.debt--;
      else this.currency++;
      if (this.deposits.delete(index)) {
        this.nuggets++;
        this.recordImpact(x + .5, y + .5, NUGGET_IMPACT);
      }
    }
    const heartRepair = isSolid(previous) && !isSolid(material) && this.queueHeartRegrowth(index, x, y);
    if (!heartRepair && this.level >= 1 && isSolid(previous) && !isSolid(material) &&
        this.regrowth.size < MAX_REGROWTH && !this.regrowth.has(index) && !this.heartCells.has(index)) {
      if (previous === Material.Adhesive && material === Material.Air && this.temperature[index]! > FROZEN_ADHESIVE_HEAT) {
        this.scheduleRegrowth(index, Material.Adhesive, 150);
      } else if (previous === Material.Rock && material === Material.Air && this.rockGrade(index) > 0 &&
          ((x * 33 ^ y * 19) & 3) === 0) this.scheduleRegrowth(index, Material.Rock, 220);
      else if (previous === Material.Ice && material === Material.Water) this.scheduleRegrowth(index, Material.Ice, 180);
    }
    if (showTransition && previous === Material.Ice && material === Material.Water) this.flash(ReactionFlash.Melt, x + .5, y + .5, x + .5, y + .5);
    if (showTransition && previous === Material.Water && material === Material.Ice) this.flash(ReactionFlash.Freeze, x + .5, y + .5, x + .5, y + .5);
    this.material[index] = material;
    this.integrity[index] = material === Material.Air ? 0 : materials[material].hits;
    if (material === Material.Rock) this.setRockGrade(index, STANDARD_ROCK);
    this.temperature[index] = Math.max(0, Math.min(255, Math.round(heat)));
    this.disturb(x, y);
  }

  private switchPhase(m: Material, heat: number, coldContact = false) {
    if (m === Material.Ice && heat >= heatThresholds.meltIce) return Material.Water;
    if (m === Material.Water && heat >= heatThresholds.boilWater) return Material.Steam;
    if (m === Material.Water && heat <= heatThresholds.freezeWater) return Material.Ice;
    if (m === Material.Lava && heat < heatThresholds.hardenLava) return Material.Rock;
    if (m === Material.Steam && coldContact && heat < heatThresholds.condenseSteam) return Material.Water;
    return m;
  }

  private neighbors(index: number) {
    const x = index % this.width;
    return [x > 0 ? index - 1 : -1, x < this.width - 1 ? index + 1 : -1, index - this.width, index + this.width];
  }

  private hasRegrowthRoot(index: number, kind: Regrowth["kind"]) {
    let roots = 0;
    for (const neighbor of this.neighbors(index)) {
      if (this.material[neighbor] !== kind) continue;
      const heat = this.temperature[neighbor]!;
      if (kind === Material.Adhesive && heat > FROZEN_ADHESIVE_HEAT ||
          kind === Material.Ice && heat <= 24) return true;
      if (kind === Material.Rock && this.rockGrade(neighbor) > 0 && heat >= ROCK_STRESS_COLD && heat < ROCK_STRESS_HOT) roots++;
    }
    return roots >= 2;
  }

  private scheduleRegrowth(index: number, kind: Regrowth["kind"], delay: number) {
    if (!this.hasRegrowthRoot(index, kind)) return;
    this.regrowth.set(index, { kind, at: this.tickCount + delay });
    const x = index % this.width;
    const y = Math.floor(index / this.width);
    this.flash(ReactionFlash.Regrowth, x + .5, y + .5, x + .5, y + .5);
  }

  private flash(kind: ReactionFlash, x: number, y: number, endX: number, endY: number) {
    if (this.reactionFlashes.length < MAX_REACTION_FLASHES * 5) this.reactionFlashes.push(kind, x, y, endX, endY);
  }

  private heartDistance(x: number, y: number) {
    const index = this.heart!.index;
    return Math.hypot((index % this.width) - x, Math.floor(index / this.width) - y);
  }

  private heartInfluence(x: number, y: number) {
    const index = this.heart!.index;
    const dx = x - index % this.width;
    const dy = y - Math.floor(index / this.width);
    const distanceSquared = dx * dx + dy * dy;
    if (distanceSquared > HEART_REBUILD_MAX_RADIUS ** 2) return Infinity;
    return Math.sqrt(distanceSquared) / heartRebuildRadius(Math.atan2(dy, dx), this.seed);
  }

  private queueHeartRegrowth(index: number, x: number, y: number) {
    const heart = this.heart;
    if (!heart || heart.extracted || this.regrowth.size >= MAX_HEART_REGROWTH ||
        (this.surface && y <= this.ground[x]!) ||
        (x - this.width / 2) ** 2 + (y - this.height / 2) ** 2 <= (START_CAVITY_RADIUS + 1) ** 2) return false;
    const dx = x - heart.index % this.width;
    const dy = y - Math.floor(heart.index / this.width);
    if (dx * dx + dy * dy <= HEART_CAVITY_RADIUS ** 2) return false;
    const reach = this.heartInfluence(x, y);
    if (reach > 1) return false;
    if (this.regrowth.get(index)?.heart) return true;
    const tide = Math.sin(x * .18 + this.seed % 31) * Math.cos(y * .14);
    this.regrowth.set(index, { kind: Material.Rock, heart: true, at: this.tickCount + HEART_REBUILD_MIN_TICKS + Math.floor(reach * 16 + (tide + 1) * 2) });
    return true;
  }

  private surveyHeartGround() {
    const heart = this.heart;
    const limit = MAX_HEART_REGROWTH / 2;
    if (!heart || heart.extracted || this.regrowth.size >= limit) return;
    const cx = heart.index % this.width;
    const cy = Math.floor(heart.index / this.width);
    const left = Math.max(0, cx - HEART_REBUILD_MAX_RADIUS);
    const top = Math.max(0, cy - HEART_REBUILD_MAX_RADIUS);
    const span = Math.min(this.width - 1, cx + HEART_REBUILD_MAX_RADIUS) - left + 1;
    const area = span * (Math.min(this.height - 1, cy + HEART_REBUILD_MAX_RADIUS) - top + 1);
    // An odd stride visits every slot once in a power-of-two domain.
    // Spread growth across the zone instead of revealing a moving scan line.
    const mask = 2 ** Math.ceil(Math.log2(area)) - 1;
    let cursor = (heart.sweep ?? 0) & mask;
    for (let n = 0; n < HEART_SWEEP_PER_STEP && this.regrowth.size < limit; n++) {
      cursor = (cursor + 0x9e3779b1) & mask;
      if (cursor >= area) continue;
      const x = left + cursor % span;
      const y = top + Math.floor(cursor / span);
      const index = y * this.width + x;
      if (!isSolid(this.material[index]!) && !this.regrowth.get(index)?.heart) this.queueHeartRegrowth(index, x, y);
    }
    heart.sweep = cursor;
  }

  private heartRegrowthMaterial(x: number, y: number, was: Material, reach: number) {
    if (was === Material.Water) return Material.Ice;
    if (was === Material.Lava || reach <= .34) return Material.Rock;
    const phase = this.seed % 61;
    const bands = Math.sin(x * .11 + Math.sin(y * .07) + phase) * Math.cos(y * .14 + Math.cos(x * .09) - phase);
    if (bands > .62) return Material.Ice;
    if (bands < -.68) return Material.Adhesive;
    if (Math.abs(bands) < .24 && Math.sin(x * .19 + y * .21 + phase) > .78) return Material.Elastic;
    return Material.Rock;
  }

  private advanceRegrowth() {
    this.surveyHeartGround();
    let attempts = 16;
    let heartAttempts = HEART_REBUILD_PER_STEP;
    let nearbyBalls: Ball[] | undefined;
    for (const [index, work] of this.regrowth) {
      if (work.heart && (!this.heart || this.heart.extracted)) {
        this.regrowth.delete(index);
        continue;
      }
      if (work.at > this.tickCount) continue;
      if (heartAttempts <= 0 && attempts <= 0) break;
      if (work.heart ? heartAttempts <= 0 : attempts <= 0) continue;
      if (work.heart) heartAttempts--;
      else attempts--;
      const x = index % this.width;
      const y = Math.floor(index / this.width);
      const was = this.material[index]!;
      const suitable = work.heart ? !isSolid(was) :
        work.kind === Material.Ice ? was === Material.Water && this.temperature[index]! <= 35 : was === Material.Air;
      if (suitable) {
        const rooted = work.heart ? this.neighbors(index).some(neighbor => isSolid(this.material[neighbor]!))
          : this.hasRegrowthRoot(index, work.kind);
        if (!rooted) {
          if (!work.heart) { this.regrowth.delete(index); continue; }
          if ((work.retries ?? 0) < 3) {
            work.retries = (work.retries ?? 0) + 1;
            work.at = this.tickCount + 7;
            continue;
          }
        }
        const balls = work.heart ? nearbyBalls ??= this.balls.filter(ball => this.heartDistance(ball.x, ball.y) <= HEART_REBUILD_MAX_RADIUS + ball.r + 2) : this.balls;
        if (balls.some(ball => Math.abs(ball.x - x - .5) < ball.r + .5 && Math.abs(ball.y - y - .5) < ball.r + .5)) {
          work.at = this.tickCount + (work.heart ? 4 : 12);
          continue;
        }
        const reach = work.heart ? this.heartInfluence(x, y) : Infinity;
        const kind = work.heart ? this.heartRegrowthMaterial(x, y, was, reach) : work.kind;
        this.write(x, y, kind, materials[kind].heat, false);
        if (work.heart && kind === Material.Rock) {
          const grade = reach <= .74 ? 2 : 1;
          this.setRockGrade(index, grade);
          this.integrity[index] = rockGrades[grade]!.hits;
        }
        this.flash(ReactionFlash.Regrowth, x + .5, y + .5, x + .5, y + .5);
      }
      this.regrowth.delete(index);
    }
  }

  private infect(x: number, y: number, hops = 2, upgrades: readonly PowerUpgrade[] = []) {
    const index = y * this.width + x;
    const targets = isSolid(this.material[index]!) ? [index] : this.neighbors(index);
    const damage = upgrades.includes("scour") ? 2 : 1;
    const delay = upgrades.includes("tempo") ? 6 : 12;
    const spread = Math.max(0, Math.min(4, hops + (upgrades.includes("seep") ? 2 : 0) - (damage - 1)));
    for (const target of targets) this.scheduleCorrosion(target, spread, damage, delay, index);
  }

  private scheduleCorrosion(index: number, hops: number, damage = 1, delay = 12, from = index) {
    if (this.corrosion.size >= MAX_CORROSION || this.corrosion.has(index) || !isSolid(this.material[index]!)) return;
    if (this.surface && Math.floor(index / this.width) === this.ground[index % this.width]) return;
    this.corrosion.set(index, { at: this.tickCount + delay, hops, damage, delay, from });
  }

  private advanceCorrosion() {
    let remaining = 20;
    for (const [index, work] of this.corrosion) {
      if (!remaining) break;
      if (work.at > this.tickCount) continue;
      this.corrosion.delete(index);
      if (!isSolid(this.material[index]!)) continue;
      const x = index % this.width;
      const y = Math.floor(index / this.width);
      this.chip(x, y, 0, work.damage ?? 1, false);
      const source = work.from ?? index;
      this.flash(ReactionFlash.Poison, source % this.width + .5, Math.floor(source / this.width) + .5, x + .5, y + .5);
      if (work.hops) for (const neighbor of this.neighbors(index)) {
        if (neighbor !== source) this.scheduleCorrosion(neighbor, work.hops - 1, work.damage, work.delay, index);
      }
      remaining--;
    }
  }

  private zap(ball: Ball, x: number, y: number, medium: Material, rank: number) {
    const targets = new Set<number>();
    const profile = arcProfile(rank, ball.arcUpgrades);
    if (medium === Material.Water && ball.arcUpgrades?.includes("relay")) profile.targets += 2;
    let freezeAt: number | undefined;
    if (medium === Material.Water) {
      for (const index of this.connectedFluid(x, y, Material.Water, WATER_SHOCK_CELLS + (profile.range - WATER_SHOCK_RANGE) * 7, profile.range)) {
        if (freezeAt === undefined && (ball.elements & BallEffect.Frost) && index !== y * this.width + x) freezeAt = index;
        for (const edge of this.neighbors(index)) if (isSolid(this.material[edge]!)) targets.add(edge);
        if (targets.size >= profile.targets) break;
      }
    } else {
      const rangeSquared = profile.range ** 2;
      for (const ray of ARC_RAYS) {
        for (const cell of ray) {
          if (cell.distanceSquared > rangeSquared) break;
          const tx = x + cell.x;
          const ty = y + cell.y;
          if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) break;
          const index = ty * this.width + tx;
          if (!isSolid(this.material[index]!)) continue;
          targets.add(index);
          break;
        }
      }
    }
    const nearby = [...targets].sort((a, b) => Math.hypot(a % this.width - ball.x + .5, Math.floor(a / this.width) - ball.y + .5) -
      Math.hypot(b % this.width - ball.x + .5, Math.floor(b / this.width) - ball.y + .5));
    for (const [order, index] of nearby.slice(0, profile.targets).entries()) {
      const tx = index % this.width;
      const ty = Math.floor(index / this.width);
      const power = order === 0 ? profile.primaryDamage : 1;
      this.chip(tx, ty, 0, power, false);
      this.flash(power === 4 ? ReactionFlash.ArcSurge : ReactionFlash.Arc, ball.x, ball.y, tx + .5, ty + .5);
    }
    const first = nearby[0];
    if (first !== undefined && (ball.poisonUntil ?? 0) > this.tickCount) {
      this.scheduleCorrosion(first, Math.min(1, ball.poisonRank ?? 1));
    }
    if (freezeAt !== undefined) this.write(freezeAt % this.width, Math.floor(freezeAt / this.width), Material.Ice, 5);
    return profile.interval;
  }

  private updateLaser(ball: Ball) {
    const damages = (ball.laserNext ?? 0) <= this.tickCount && this.pulseSlots > 0;
    if (this.traceLaser(ball, ball.laserRank ?? 1, damages) && damages) {
      this.pulseSlots--;
      ball.laserNext = this.tickCount + LASER_DAMAGE_INTERVAL;
    }
  }

  private pullFluids(ball: Ball, cx: number, cy: number) {
    const upgrades = ball.vortexUpgrades ?? [];
    const radius = VORTEX_RANGE + (upgrades.includes("range") ? VORTEX_RANGE_BONUS : 0);
    let water = upgrades.includes("tide") ? 5 : 2;
    let steam = upgrades.includes("eddy") ? 6 : 3;
    const phase = this.phase % 65535 + 1;
    for (let y = Math.max(0, cy - radius); y <= Math.min(this.height - 1, cy + radius); y++) {
      for (let x = Math.max(0, cx - radius); x <= Math.min(this.width - 1, cx + radius); x++) {
        if (!water && !steam) break;
        const dx = cx - x;
        const dy = cy - y;
        const distance = dx * dx + dy * dy;
        if (distance <= 1 || distance > radius * radius) continue;
        const source = y * this.width + x;
        const material = this.material[source];
        if (!(material === Material.Water ? water : material === Material.Steam ? steam : 0) || this.stamped[source] === phase) continue;
        const horizontal = Math.abs(dx) >= Math.abs(dy);
        const tx = x + (horizontal ? Math.sign(dx) : 0);
        const ty = y + (horizontal ? 0 : Math.sign(dy));
        const target = ty * this.width + tx;
        if (this.material[target] !== Material.Air || this.stamped[target] === phase) continue;
        if (this.flow.length < MAX_FLOW_ROUTES * 5 && (this.debugFog || this.fog[source]! > 0 || this.fog[target]! > 0)) {
          this.flow.push(x, y, tx, ty, material!);
        }
        this.material[target] = material!;
        this.temperature[target] = this.temperature[source]!;
        this.material[source] = Material.Air;
        this.temperature[source] = 30;
        this.stamped[target] = this.stamped[source] = phase;
        this.disturb(x, y);
        this.disturb(tx, ty);
        if (material === Material.Water) water--;
        else steam--;
      }
    }
  }

  private advanceVortices() {
    const count = this.balls.length;
    if (this.vortexCursor < 0 || !count) return;
    let cursor = this.vortexCursor % count;
    let pulses = 18;
    for (let scanned = 0; scanned < count && pulses > 0; scanned++) {
      const ball = this.balls[cursor]!;
      if (++cursor === count) cursor = 0;
      if (!ball.vortexActive || (ball.vortexNext ?? 0) > this.tickCount) continue;
      this.pullFluids(ball, Math.floor(ball.x), Math.floor(ball.y));
      ball.vortexNext = this.tickCount + 10;
      pulses--;
    }
    this.vortexCursor = cursor;
  }

  private traceLaser(ball: Ball, rank: number, damage: boolean) {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed === 0) return;
    const charged = (ball.arcUntil ?? 0) > this.tickCount;
    const upgrades = ball.laserUpgrades ?? [];
    const orbit = upgrades.includes("orbit");
    const focus = upgrades.includes("focus");
    const direction = orbit ? turn(ball.launchX, ball.launchY, (this.tickCount - (ball.laserPhaseStart ?? 0)) * .095)
      : { vx: ball.vx / speed, vy: ball.vy / speed };
    const { vx: dx, vy: dy } = direction;
    const power = upgrades.includes("force") ? 2 : 1;
    const limit = focus ? 1 : 2 + rank + (charged ? 2 : 0) + (power - 1) * 2;
    const reach = 9 + rank * 4 + (charged ? 4 : 0) + (upgrades.includes("range") ? 6 : 0) + (focus ? 8 : 0) - (orbit ? 4 : 0);
    const ray = this.traceLaserRay(ball.x, ball.y, dx, dy, reach, limit, damage ? power : 0, "split");
    const beamX = ball.x + dx * ray.distance;
    const beamY = ball.y + dy * ray.distance;
    if (ray.distance > 0) {
      ball.beamX = beamX;
      ball.beamY = beamY;
    } else {
      delete ball.beamX;
      delete ball.beamY;
    }
    if (upgrades.includes("fan")) {
      const sideBeams: number[] = [];
      for (const angle of [-2 * Math.PI / 3, 2 * Math.PI / 3]) {
        const side = turn(dx, dy, angle);
        const flank = this.traceLaserRay(ball.x, ball.y, side.vx, side.vy, reach,
          Math.ceil(limit * .5), damage ? 1 : 0, "split");
        if (flank.distance <= 0) continue;
        const x = ball.x + side.vx * flank.distance;
        const y = ball.y + side.vy * flank.distance;
        sideBeams.push(ball.x, ball.y, x, y, .57);
        if (flank.face) {
          const rx = flank.face & 1 ? -side.vx : side.vx;
          const ry = flank.face & 2 ? -side.vy : side.vy;
          const left = reach - flank.distance;
          for (const [dx, dy, fraction] of [[side.vx, side.vy, .58], [rx, ry, .42]] as const) {
            const branch = this.traceLaserRay(x + dx * 1e-5, y + dy * 1e-5, dx, dy, left * fraction, 1,
              damage ? 1 : 0, "heat", fraction === .42);
            if (branch.distance > 0) sideBeams.push(x, y, x + dx * branch.distance, y + dy * branch.distance, .57 * fraction);
          }
        }
      }
      ball.sideBeams = sideBeams;
    } else delete ball.sideBeams;
    delete ball.transmittedX;
    delete ball.transmittedY;
    delete ball.reflectedX;
    delete ball.reflectedY;
    if (!ray.face) return ray.distance > 0 || Boolean(ball.sideBeams?.length);

    const remaining = reach - ray.distance;
    const transmittedLimit = Math.ceil((limit - ray.hits) * .5);
    const epsilon = 1e-5;
    if (transmittedLimit > 0) {
      const forward = this.traceLaserRay(beamX + dx * epsilon, beamY + dy * epsilon,
        dx, dy, remaining * .58, transmittedLimit, damage ? 1 : 0, "heat");
      if (forward.distance > 0) {
        ball.transmittedX = beamX + dx * (forward.distance + epsilon);
        ball.transmittedY = beamY + dy * (forward.distance + epsilon);
      }
    }
    const rx = ray.face & 1 ? -dx : dx;
    const ry = ray.face & 2 ? -dy : dy;
    const reflected = this.traceLaserRay(beamX + rx * epsilon, beamY + ry * epsilon,
      rx, ry, remaining * .42, Math.max(1, Math.floor(limit / 3)), damage ? 1 : 0, "heat", true);
    if (reflected.distance > 0) {
      ball.reflectedX = beamX + rx * (reflected.distance + epsilon);
      ball.reflectedY = beamY + ry * (reflected.distance + epsilon);
    }
    return true;
  }

  private traceLaserRay(fromX: number, fromY: number, dx: number, dy: number,
    reach: number, limit: number, power: number, iceMode: "split" | "heat", reflection = false) {
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    let x = Math.floor(fromX);
    let y = Math.floor(fromY);
    const stepX = sx ? Math.abs(1 / dx) : Infinity;
    const stepY = sy ? Math.abs(1 / dy) : Infinity;
    let crossX = sx ? (x + Number(sx > 0) - fromX) / dx : Infinity;
    let crossY = sy ? (y + Number(sy > 0) - fromY) / dy : Infinity;
    let hits = 0;
    let last = 0;
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return { distance: 0, hits, face: 0 };
    if (this.material[y * this.width + x] === Material.Water) {
      if (power) this.write(x, y, Material.Steam, LASER_STEAM_HEAT);
      last = Math.min(reach, crossX, crossY);
    }
    for (let distance = Math.min(crossX, crossY); distance < reach; distance = Math.min(crossX, crossY)) {
      const crossesX = crossX <= distance + 1e-8;
      const crossesY = crossY <= distance + 1e-8;
      if (crossesX) { x += sx; crossX += stepX; }
      if (crossesY) { y += sy; crossY += stepY; }
      if (x < 0 || x >= this.width || y < 0 || y >= this.height) return { distance: reflection ? distance : last, hits, face: 0 };
      const index = y * this.width + x;
      const material = this.material[index]!;
      if (power && material === Material.Water) this.write(x, y, Material.Steam, LASER_STEAM_HEAT);
      if (material === Material.Water || isSolid(material)) last = Math.min(reach, crossX, crossY);
      if (!isSolid(material)) continue;
      if (this.heartCells.has(index)) {
        if (power) this.damageHeart(1);
        return { distance: Math.min(last, distance + .35), hits: hits + 1, face: 0 };
      }
      if (material === Material.Adhesive && !this.corrosion.has(index)) {
        if (power) this.chip(x, y, 0, 1, false);
        return { distance: Math.min(last, distance + .35), hits: hits + 1, face: 0 };
      }
      if (power && material === Material.Ice) {
        const heat = this.temperature[index]! + (iceMode === "split" ? 27 : 46) * power;
        if (heat >= heatThresholds.meltIce) {
          this.write(x, y, Material.Water, heat, false);
        } else {
          this.temperature[index] = heat;
          this.disturb(x, y);
          this.chip(x, y, 0, power, false);
        }
      } else if (power) this.chip(x, y, 0, power, false);
      hits++;
      if (iceMode === "split" && material === Material.Ice) return { distance, hits, face: Number(crossesX) | (Number(crossesY) << 1) };
      if (hits === limit) return { distance: Math.min(reach, crossX, crossY), hits, face: 0 };
    }
    return { distance: reflection ? reach : last, hits, face: 0 };
  }

  private wetAdhesive(index: number) {
    const x = index % this.width;
    return x > 0 && this.material[index - 1] === Material.Water ||
      x < this.width - 1 && this.material[index + 1] === Material.Water ||
      this.material[index - this.width] === Material.Water || this.material[index + this.width] === Material.Water;
  }

  private connectedFluid(x: number, y: number, material: Material, limit: number, range: number) {
    const origin = y * this.width + x;
    const cells = [origin];
    const seen = new Set(cells);
    for (let i = 0; i < cells.length && cells.length < limit; i++) {
      for (const index of this.neighbors(cells[i]!)) {
        if (this.material[index] !== material || seen.has(index) ||
            Math.abs(index % this.width - x) + Math.abs(Math.floor(index / this.width) - y) > range) continue;
        cells.push(index);
        seen.add(index);
        if (cells.length === limit) break;
      }
    }
    return cells;
  }

  private waterShock(ball: Ball, x: number, y: number) {
    const edges = new Set<number>();
    const extended = ball.shockUpgrades?.includes("ripple");
    for (const index of this.connectedFluid(x, y, Material.Water, WATER_SHOCK_CELLS + (extended ? 16 : 0), WATER_SHOCK_RANGE + (extended ? 2 : 0))) {
      for (const edge of this.neighbors(index)) if (isSolid(this.material[edge]!)) edges.add(edge);
    }
    for (const edge of [...edges].slice(0, extended ? 12 : 8)) this.chip(edge % this.width, Math.floor(edge / this.width), 0, 1, false);
    if (edges.size) {
      let nearest = Infinity;
      let farthest = 0;
      for (const edge of edges) {
        const radius = Math.hypot(edge % this.width - x, Math.floor(edge / this.width) - y);
        nearest = Math.min(nearest, radius);
        farthest = Math.max(farthest, radius);
      }
      if (nearest !== Infinity) this.flash(ReactionFlash.WaterShock, x + .5, y + .5, nearest, farthest);
    }
    ball.shock = false;
    this.recordImpact(x + 0.5, y + 0.5, Material.Water);
  }

  private lateralOutlet(material: Material, x: number, y: number, nextY: number, direction: number) {
    const row = y * this.width;
    const nextRow = nextY * this.width;
    let leftOpen = true;
    let rightOpen = true;
    for (let distance = 1; distance <= FLOW_OUTLET_RANGE && (leftOpen || rightOpen); distance++) {
      const left = x - distance;
      const right = x + distance;
      leftOpen = leftOpen && left >= 0 && this.material[row + left] === Material.Air;
      rightOpen = rightOpen && right < this.width && this.material[row + right] === Material.Air;
      const leftOutlet = leftOpen && canFlowThrough(material, this.material[nextRow + left]!);
      const rightOutlet = rightOpen && canFlowThrough(material, this.material[nextRow + right]!);
      if (leftOutlet || rightOutlet) {
        const stride = Math.min(distance, material === Material.Water ? 3 : 2);
        return x + (rightOutlet && (!leftOutlet || direction > 0) ? stride : -stride);
      }
    }
    return x;
  }

  private waterLevelOutlet(x: number, y: number, direction: number) {
    const row = y * this.width;
    const below = row + this.width;
    if (y > 0 && this.material[row - this.width + x] === Material.Water) return x;
    let leftOpen = true;
    let rightOpen = true;
    for (let distance = 1; distance <= WATER_LEVEL_RANGE && (leftOpen || rightOpen); distance++) {
      const left = x - distance;
      const right = x + distance;
      const leftCell: number | undefined = leftOpen && left >= 0 ? this.material[row + left] : undefined;
      const rightCell: number | undefined = rightOpen && right < this.width ? this.material[row + right] : undefined;
      leftOpen = leftCell === Material.Water || leftCell === Material.Air && this.material[below + left] === Material.Water;
      rightOpen = rightCell === Material.Water || rightCell === Material.Air && this.material[below + right] === Material.Water;
      const leftDrop = leftCell === Material.Air && this.material[below + left] === Material.Air;
      const rightDrop = rightCell === Material.Air && this.material[below + right] === Material.Air;
      if (leftDrop || rightDrop) return rightDrop && (!leftDrop || direction > 0) ? right : left;
    }
    return x;
  }

  private verticalClearance(x: number, y: number, up: boolean) {
    const first = y + (up ? -1 : 1);
    if (first < 0 || first >= this.height) return 0;
    const firstGroup = first >>> 5;
    const direction = up ? -1 : 1;
    for (let group = firstGroup; group >= 0 && group < this.height / 32; group += direction) {
      const chunk = group * this.width + x;
      if (!this.fluidColumnValid[chunk]) {
        let air = 0;
        let liquid = 0;
        for (let bit = 0; bit < 32; bit++) {
          const current = this.material[(group * 32 + bit) * this.width + x]!;
          if (current !== Material.Air) air |= 1 << bit;
          if (!canFlowThrough(Material.Water, current)) liquid |= 1 << bit;
        }
        this.airBlocks[chunk] = air;
        this.liquidBlocks[chunk] = liquid;
        this.fluidColumnValid[chunk] = 1;
      }
      let word = (up ? this.airBlocks : this.liquidBlocks)[chunk]!;
      if (group === firstGroup) word &= up ? 0xffff_ffff >>> (31 - (first & 31)) : 0xffff_ffff << (first & 31);
      if (word) {
        const bit = up ? 31 - Math.clz32(word) : 31 - Math.clz32(word & -word);
        return Math.abs(y - (group * 32 + bit)) - 1;
      }
    }
    return up ? y : this.height - 1 - y;
  }

  private matterStep(zoneBudget = DEFAULT_MATTER_BUDGET) {
    this.phase++;
    if (this.phase > 65535) { this.stamped.fill(0); this.phase = 1; }
    const backlog = this.pending.length - this.pendingHead;
    const count = Math.min(backlog, zoneBudget, 35 + (backlog >>> 2));
    const cadence = Math.max(1, Math.min(2, backlog / Math.max(1, count)));
    const waterTravel = 1 - .85 ** cadence;
    const steamTravel = 1 - .872 ** cadence;
    const lavaTravel = 1 - .9 ** cadence;
    const w = this.width;
    const h = this.height;
    const heat = this.temperature;
    const types = this.material;
    let ventSlots = 16;
    for (let n = 0; n < count; n++) {
      const id = this.pending[this.pendingHead++]!;
      this.active[id] = 0;
      const left = (id % this.columns) * TILE;
      const top = Math.floor(id / this.columns) * TILE;
      for (let y = top + TILE - 1; y >= top; y--) {
        for (let k = 0; k < TILE; k++) {
          const x = left + (this.phase & 1 ? k : TILE - k - 1);
          const idx = y * w + x;
          const m = types[idx]! as Material;
          if (m === Material.Air || this.surface && y === this.ground[x]) continue;
          if (m === Material.Steam && y === 0 && this.surface) {
            this.write(x, y, Material.Air, 30, false);
            continue;
          }
          if (m === Material.Steam && this.surface && y === this.ground[x]! + 1) {
            const outlet = (y - 2) * w + x;
            if (ventSlots > 0 && this.tickCount >= this.ventReady[x]! && types[outlet] === Material.Air) {
              ventSlots--;
              this.ventReady[x] = this.tickCount + SURFACE_VENT_INTERVAL;
              this.write(x, y - 2, Material.Steam, heat[idx]!, false);
              this.stamped[outlet] = this.phase;
              this.write(x, y, Material.Air, 30, false);
              continue;
            }
            this.wake(id);
          }
          const fluid = !isSolid(m);
          if (this.stamped[idx] === this.phase) {
            if (fluid) this.wake(id);
            continue;
          }
          const t = heat[idx]!;
          if (fluid || t > 48 || m === Material.Ice) {
            const dx = this.phase & 1 ? 1 : -1;
            const dy = (this.phase & 2) === 0 ? 1 : -1;
            const nx = (this.phase & 4) === 0 ? x + dx : x;
            const ny = nx === x ? y + dy : y;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              const next = ny * w + nx;
              const other = types[next]! as Material;
              if (m === Material.Lava && other === Material.Water || m === Material.Water && other === Material.Lava) {
                const lavaHere = m === Material.Lava;
                const cooled = (lavaHere ? t : heat[next]!) - heatThresholds.quenchLava;
                this.write(lavaHere ? nx : x, lavaHere ? ny : y, Material.Steam, 145);
                const lx = lavaHere ? x : nx;
                const ly = lavaHere ? y : ny;
                if (cooled <= heatThresholds.hardenLava) this.write(lx, ly, Material.Rock, cooled);
                else heat[lavaHere ? idx : next] = cooled;
                continue;
              }
              const diff = t - heat[next]!;
              if (other !== Material.Air && Math.abs(diff) >= 8) {
                const transfer = Math.trunc(diff * (fluid || !isSolid(other) ? 0.19 : 0.09));
                const ownTemp = t - transfer;
                const otherTemp = heat[next]! + transfer;
                const ownPhase = this.switchPhase(m, ownTemp, other === Material.Ice);
                const otherPhase = this.switchPhase(other, otherTemp, m === Material.Ice);
                if (ownPhase !== m) this.write(x, y, ownPhase, ownTemp);
                else heat[idx] = ownTemp;
                if (otherPhase !== other) this.write(nx, ny, otherPhase, otherTemp);
                else heat[next] = otherTemp;
                if (transfer !== 0) this.wake(id);
                if (ownPhase !== m) continue;
              }
            }
          }
          if (!fluid) continue;
          const up = m === Material.Steam;
          const ny = y + (up ? -1 : 1);
          if (ny < 0 || ny >= h) continue;
          const dx = ((x + this.phase) & 1) === 0 ? -1 : 1;
          let tx = x;
          let ty = ny;
          let levelsSurface = false;
          const vertical = up ? -1 : 1;
          if (canFlowThrough(m, types[ty * w + tx]!)) {
            const clearance = this.verticalClearance(x, y, up);
            const fraction = m === Material.Water ? waterTravel : up ? steamTravel : lavaTravel;
            ty = y + vertical * Math.max(1, Math.round(clearance * fraction));
          } else {
            tx = x + dx;
            if (tx < 0 || tx >= w || !canFlowThrough(m, types[ty * w + tx]!)) tx = x - dx;
            if (tx < 0 || tx >= w || !canFlowThrough(m, types[ty * w + tx]!)) {
              tx = this.lateralOutlet(m, x, y, ny, dx);
              if (tx !== x) ty = y;
              else if (m === Material.Water) {
                tx = this.waterLevelOutlet(x, y, dx);
                levelsSurface = tx !== x;
                if (!levelsSurface) continue;
              } else continue;
            }
          }
          if (m === Material.Lava && (this.phase & 1) === 0) {
            this.wake(id);
            continue;
          }
          if (this.surface && (y > this.ground[x]!) !== (ty > this.ground[tx]!)) continue;
          const next = ty * w + tx;
          const displaced = types[next]!;
          const displacedHeat = heat[next]!;
          const routeValues = displaced === Material.Air ? 5 : 10;
          const view = this.flowView;
          const visibleRoute = !view || (Math.max(x, tx) >= view.left && Math.min(x, tx) <= view.right &&
            Math.max(y, ty) >= view.top && Math.min(y, ty) <= view.bottom);
          if (visibleRoute && !levelsSurface && this.flow.length + routeValues <= MAX_FLOW_ROUTES * 5 &&
              (this.debugFog || this.fog[idx]! > 0 || this.fog[next]! > 0)) {
            this.flow.push(x, y, tx, ty, m);
            if (displaced !== Material.Air) this.flow.push(tx, ty, x, y, displaced);
          }
          types[next] = m;
          heat[next] = heat[idx]!;
          types[idx] = displaced;
          heat[idx] = displaced === Material.Air ? 30 : displacedHeat;
          this.stamped[idx] = this.phase;
          this.stamped[next] = this.phase;
          this.disturb(x, y);
          this.disturb(tx, ty);
        }
      }
    }
    if (this.pendingHead >= 1024 || this.pendingHead === this.pending.length) {
      this.pending.splice(0, this.pendingHead);
      this.pendingHead = 0;
    }
  }

  private thermalContact(ball: Ball, x: number, y: number, material: Material) {
    const id = y * this.width + x;
    if (ball.elements & BallEffect.Fire) {
      if (material === Material.Steam) {
        const old = this.temperature[id]!;
        if (old < STEAM_HEAT_CAP) {
          this.temperature[id] = Math.min(STEAM_HEAT_CAP, old + STEAM_HEAT_GAIN + this.lineage.conduction * 2);
          this.disturb(x, y);
        }
        return;
      }
      if (material === Material.Water) {
        this.write(x, y, Material.Steam, 145);
        ball.elements &= ~BallEffect.Fire;
        ball.heat = 45;
        return;
      }
      if (material === Material.Ice) { this.write(x, y, Material.Water, 50); return; }
    }
    if (ball.elements & BallEffect.Frost) {
      if (material === Material.Water) { this.write(x, y, Material.Ice, 5); return; }
      if (material === Material.Lava) { this.write(x, y, Material.Rock, 140); return; }
      if (material === Material.Adhesive && ball.heat < FROZEN_ADHESIVE_HEAT) {
        this.temperature[id] = 4;
        this.disturb(x, y);
        return;
      }
    }
    if (material === Material.Lava && !(ball.elements & BallEffect.Fire)) {
      this.applyAction(ball, "ignite");
      this.earn("ignite");
      this.recordImpact(x + 0.5, y + 0.5, Material.Lava);
      return;
    }
    const initial = this.temperature[id]!;
    if (material === Material.Rock && this.rockGrade(id) > STANDARD_ROCK && ball.elements & (BallEffect.Fire | BallEffect.Frost)) {
      const hot = (ball.elements & BallEffect.Fire) !== 0;
      this.temperature[id] = hot ? 118 : 5;
      this.disturb(x, y);
      if (hot ? initial <= ROCK_STRESS_COLD : initial >= ROCK_STRESS_HOT) {
        this.chip(x, y, 0, 2, false);
        this.recordImpact(x + 0.5, y + 0.5, Material.Rock);
      }
      return;
    }
    const baseCapacity = Math.max(0.24, ball.r * ball.r / 2.4);
    const capacity = baseCapacity * (1 + this.lineage.thermalMass * .5);
    const contact = 0.42 + this.lineage.conduction * .075;
    const transfer = (ball.heat - initial) * Math.min(.95, contact * Math.min(1.7, baseCapacity));
    const temperature = initial + transfer;
    const coldContact = ball.heat <= heatThresholds.freezeWater;
    ball.heat = Math.max(0, Math.min(255, ball.heat - transfer / capacity));
    if (material === Material.Ice && ball.heat <= heatThresholds.coolBall) this.earn("freeze");
    const next = this.switchPhase(material, temperature, coldContact);
    if (next !== material) this.write(x, y, next, temperature);
    else if (Math.abs(transfer) > 1) {
      this.temperature[id] = Math.round(temperature);
      if (material === Material.Adhesive) this.disturb(x, y);
      else this.wake(this.chunk(x, y));
    }
  }

  private chip(x: number, y: number, radius: number, power: number, perforate: boolean, centerPower = power) {
    const rr = radius * radius;
    let heartDamage = 0;
    for (let iy = Math.max(0, y - radius); iy <= Math.min(y + radius, this.height - 1); iy++) {
      for (let ix = Math.max(0, x - radius); ix <= Math.min(x + radius, this.width - 1); ix++) {
        const dx = ix - x;
        const dy = iy - y;
        const index = iy * this.width + ix;
        const material = this.material[index]!;
        if (dx * dx + dy * dy > rr || !isSolid(material) || this.surface && iy === this.ground[ix]) continue;
        const damage = dx === 0 && dy === 0 ? centerPower : power;
        if (this.heartCells.has(index)) {
          heartDamage = Math.max(heartDamage, damage);
          continue;
        }
        const brittle = material === Material.Adhesive && this.temperature[index]! <= FROZEN_ADHESIVE_HEAT;
        if (this.integrity[index]! <= damage || (material === Material.Adhesive && (dx === 0 && dy === 0 && perforate || brittle && damage >= 3))) this.write(ix, iy, Material.Air, 30);
        else {
          this.integrity[index] = this.integrity[index]! - damage;
          const id = this.chunk(ix, iy);
          if (this.revealed[id] || this.debugFog) this.dirty.add(id);
        }
      }
    }
    if (heartDamage) this.damageHeart(heartDamage);
  }

  private damageHeart(power: number) {
    const heart = this.heart!;
    const left = this.integrity[heart.index]! - power;
    if (left > 0) {
      this.integrity[heart.index] = left;
      return;
    }
    heart.extracted = true;
    for (const index of this.heartCells.keys()) this.write(index % this.width, Math.floor(index / this.width), Material.Air, 30, false);
    this.heartCells.clear();
    this.heartChunks.clear();
    this.nuggets += HEART_REWARD;
    this.recordImpact(heart.index % this.width + .5, Math.floor(heart.index / this.width) + .5, HEART_IMPACT);
  }

  private applyActions(ball: Ball, material: Terrain, x = ball.x | 0, y = ball.y | 0) {
    const chain = this.build[material];
    if (chain === undefined) return;
    let group = [ball];
    let spread = 0.24;
    for (const action of chain) {
      if (action === "split") {
        const eligible = group.filter(parent => parent.r / Math.SQRT2 >= MIN_RADIUS);
        // Check the whole stage before changing any of its branches.
        if (this.balls.length + this.children.length + eligible.length > MAX_BALLS) continue;
        const offspring: Ball[] = [];
        for (const parent of eligible) {
          parent.r /= Math.SQRT2;
          parent.splitFlash = 16;
          const child = { ...parent, ...turn(parent.vx, parent.vy, spread) };
          Object.assign(parent, turn(parent.vx, parent.vy, -spread));
          this.children.push(child);
          offspring.push(child);
        }
        if (offspring.length) {
          group = group.concat(offspring);
          spread *= 0.5;
        }
        continue;
      }
      const power = isPower(action) ? this.powers[action] : undefined;
      const dev = isPower(action) ? this.devSpecialties?.[action] : undefined;
      for (const member of group) this.applyAction(member, action, x, y, power?.baseRank ?? power?.rank, dev ?? power?.upgrades);
    }
  }

  private applyAction(ball: Ball, action: Exclude<Action, "split">, x = ball.x | 0, y = ball.y | 0,
    rank = 1, upgrades?: PowerUpgrade[]) {
    switch (action) {
      case "ignite": ball.elements = ball.elements & ~BallEffect.Frost | BallEffect.Fire; ball.heat = 238; break;
      case "freeze": ball.elements = ball.elements & ~BallEffect.Fire | BallEffect.Frost; ball.heat = 5; break;
      case "shock":
        ball.shock = true;
        ball.shockRank = rank;
        if (upgrades) ball.shockUpgrades = upgrades;
        break;
      case "ricochet":
        ball.ricochet = FULL_BOUNCES + (rank - 1) * 2 + (upgrades?.includes("reserve") ? 3 : 0);
        if (upgrades) ball.ricochetUpgrades = upgrades;
        break;
      case "accelerate": {
        const speed = Math.hypot(ball.vx, ball.vy);
        const cap = Math.min(MAX_SPEED, launchSpeed(this.lineage.speed) * ACCELERATION_LIMIT);
        if (speed === 0 || speed >= cap) break;
        const gain = Math.min(1.32, cap / speed);
        ball.vx *= gain; ball.vy *= gain;
        ball.boostFlash = 27;
        break;
      }
      case "magnet": ball.magnet = MAGNET_TICKS; break;
      case "pierce": ball.pierce = ADHESIVE_PIERCE_BASE; break;
      case "gravity": ball.gravity = true; break;
      case "poison":
        if (upgrades) ball.poisonUpgrades = upgrades;
        ball.poisonUntil = this.tickCount + (upgrades?.includes("reservoir") ? 190 : 95);
        ball.poisonRank = rank;
        this.infect(x, y, rank, upgrades);
        break;
      case "arc":
        ball.arcUntil = this.tickCount + (upgrades?.includes("duration") ? 240 : 120);
        ball.arcRank = rank;
        if (upgrades) ball.arcUpgrades = upgrades;
        ball.arcNext ??= this.tickCount;
        break;
      case "laser":
        ball.laserRank = rank;
        if (upgrades?.includes("orbit") && !ball.laserUpgrades?.includes("orbit")) ball.laserPhaseStart = this.tickCount;
        if (upgrades) ball.laserUpgrades = upgrades;
        if (!ball.laserActive) {
          ball.laserActive = true;
          this.updateLaser(ball);
        }
        break;
      case "vortex":
        ball.vortexActive = true;
        if (this.vortexCursor < 0) this.vortexCursor = 0;
        if (upgrades) ball.vortexUpgrades = upgrades;
        ball.vortexNext ??= this.tickCount;
        break;
    }
  }

  private magnetism() {
    const sources = this.balls.filter(ball => ball.magnet > 0);
    if (!sources.length) return;
    const size = MAGNET_RANGE;
    const columns = Math.ceil(this.width / size) + 2;
    const bins = new Map<number, number[]>();
    this.magnetX.fill(0, 0, this.balls.length);
    this.magnetY.fill(0, 0, this.balls.length);
    this.magnetSpin.fill(0, 0, this.balls.length);
    for (const [index, ball] of this.balls.entries()) {
      const id = Math.floor(ball.y / size) * columns + Math.floor(ball.x / size);
      const group = bins.get(id);
      if (group) group.push(index);
      else bins.set(id, [index]);
    }
    for (const source of sources) {
      const col = Math.floor(source.x / size);
      const row = Math.floor(source.y / size);
      let left = 40;
      for (let oy = -1; oy <= 1 && left > 0; oy++) for (let ox = -1; ox <= 1 && left > 0; ox++) {
        const neighbors = bins.get((row + oy) * columns + col + ox);
        if (!neighbors) continue;
        for (let i = 0; i < neighbors.length && left > 0; i++, left--) {
          const index = neighbors[(i + this.tickCount) % neighbors.length]!;
          const target = this.balls[index]!;
          const dx = source.x - target.x;
          const dy = source.y - target.y;
          const sq = dx * dx + dy * dy;
          if (sq < 36 || sq > size * size) continue;
          const distance = Math.sqrt(sq);
          const ux = dx / distance;
          const uy = dy / distance;
          const approach = (target.vx - source.vx) * ux + (target.vy - source.vy) * uy;
          const across = (target.vx - source.vx) * uy - (target.vy - source.vy) * ux;
          const falloff = 1 - distance / size;
          const effect = Math.max(0, (this.preview ? .023 : .0025) * falloff - Math.max(0, approach) * .008);
          this.magnetX[index] = this.magnetX[index]! + ux * effect;
          this.magnetY[index] = this.magnetY[index]! + uy * effect;
          this.magnetSpin[index] = this.magnetSpin[index]! + Math.max(-1, Math.min(1, across * 4)) * falloff * (this.preview ? .055 : .018);
        }
      }
    }
    for (const [index, ball] of this.balls.entries()) {
      const x = this.magnetX[index]!;
      const y = this.magnetY[index]!;
      const torque = this.magnetSpin[index]!;
      if (torque) ball.spin = Math.max(-.22, Math.min(.22, (ball.spin ?? 0) + torque));
      if (x === 0 && y === 0) continue;
      const combined = Math.max(1, Math.hypot(x, y) / (this.preview ? .032 : .003));
      const speed = Math.hypot(ball.vx, ball.vy);
      const vx = ball.vx + x / combined;
      const vy = ball.vy + y / combined;
      const scale = speed / Math.max(0.001, Math.hypot(vx, vy));
      ball.vx = vx * scale;
      ball.vy = vy * scale;
    }
  }

  launch({ x, y, dx, dy }: Shot) {
    const length = Math.hypot(dx, dy);
    const cost = this.launchPrice();
    if (!Number.isFinite(length) || length < MIN_DRAG || !this.inspect(x, y).available || this.currency < cost ||
      this.tickCount < this.nextShot || this.destroyed >= this.target || this.balls.length >= MAX_BALLS) return false;
    if (this.surface && y <= SURFACE_HEIGHT + 8 && y < this.groundClearance(x, launchRadius(this.lineage.diameter))) return false;
    const velocity = launchSpeed(this.lineage.speed) / length;
    this.spawn(x, y, dx * velocity, dy * velocity);
    this.applyDevSpecialties(this.balls[this.balls.length - 1]!);
    this.currency -= cost;
    if (this.arrivalShot) this.arrivalShot = false;
    else if (cost === 0 && !this.devSpecialties) this.trials.splice(this.availableTrial(), 1);
    this.shotsFired++;
    this.nextShot = this.tickCount + shotRecoveryTicks(this.lineage.cadence);
    return true;
  }

  launchPrice() {
    return this.devSpecialties || this.arrivalShot || this.availableTrial() !== -1 ? 0 : shotCost(this.build, this.lineage, this.shotsFired, this.powers);
  }

  private spawn(x: number, y: number, vx: number, vy: number) {
    const radius = launchRadius(this.lineage.diameter);
    const speed = Math.hypot(vx, vy) || 1;
    this.balls.push({
      x, y, vx, vy, r: radius, heat: 35,
      magnet: 0, pierce: 0, medium: Material.Air, boostFlash: 0, splitFlash: 0,
      elements: 0, shock: false, ricochet: 0, lastAdhesive: -1,
      launchX: vx / speed, launchY: vy / speed, gravity: false, paidLiveBoost: liveBoostPrice(this.build, this.lineage, this.powers),
    });
  }

  private recordImpact(x: number, y: number, material: number) {
    if (this.impactCount >= MAX_IMPACTS && material !== NUGGET_IMPACT) return;
    const offset = (this.impactCount >= MAX_IMPACTS ? MAX_IMPACTS - 1 : this.impactCount++) * 3;
    this.impacts[offset] = x;
    this.impacts[offset + 1] = y;
    this.impacts[offset + 2] = material;
  }

  private reflect(ball: Ball, x: number, y: number, material: Terrain, dx: number, dy: number, travel: number) {
    const previousX = ball.x + dx * ball.r;
    const previousY = ball.y + dy * ball.r;
    const horizontalNeighbor = x - Math.sign(dx);
    const verticalNeighbor = y - Math.sign(dy);
    const openX = dx !== 0 && (horizontalNeighbor < 0 || horizontalNeighbor >= this.width ||
      !isSolid(this.material[y * this.width + horizontalNeighbor]!));
    const openY = dy !== 0 && (verticalNeighbor < 0 || verticalNeighbor >= this.height ||
      !isSolid(this.material[verticalNeighbor * this.width + x]!));
    const enterX = openX ? (x + Number(dx < 0) - previousX) / dx : -Infinity;
    const enterY = openY ? (y + Number(dy < 0) - previousY) / dy : -Infinity;
    const embedded = !openX && !openY;
    const corner = Math.abs(enterX - enterY) < 0.0001;
    const nx = embedded ? -dx : corner ? -Math.sign(dx) * Math.SQRT1_2 : enterX > enterY ? -Math.sign(dx) : 0;
    const ny = embedded ? -dy : corner ? -Math.sign(dy) * Math.SQRT1_2 : enterY >= enterX ? -Math.sign(dy) : 0;
    let distance = 0;
    if (!embedded) {
      if (corner) distance = Math.max(enterX, enterY);
      else if (nx) distance = (x + Number(dx < 0) + nx * ball.r - ball.x) / dx;
      else if (ny) distance = (y + Number(dy < 0) + ny * ball.r - ball.y) / dy;
    }
    const advance = Math.max(0, Math.min(travel, distance));
    ball.x = Math.min(this.width - 0.001, Math.max(0.001, ball.x + dx * advance + nx * 0.002));
    ball.y = Math.min(this.height - 0.001, Math.max(0.001, ball.y + dy * advance + ny * 0.002));
    this.recordImpact(ball.x - nx * ball.r, ball.y - ny * ball.r, material);
    const normal = ball.vx * nx + ball.vy * ny;
    const elastic = material === Material.Elastic;
    const spring = elastic && ball.ricochet > 0 && ball.ricochetUpgrades?.includes("spring");
    const bounce = elastic ? ELASTIC_RESTITUTION + (spring ? .08 : 0) : ball.ricochet > 0 ? 1 : material === Material.Ice ? ICE_RESTITUTION : ROCK_RESTITUTION;
    if (ball.ricochet > 0 && normal < 0 && (!elastic || spring)) {
      const glance = !elastic && ball.ricochetUpgrades?.includes("glance") && this.tickCount >= (ball.glanceReadyAt ?? 0) &&
        -normal < .38 * Math.hypot(ball.vx, ball.vy);
      if (glance) ball.glanceReadyAt = this.tickCount + 12;
      else ball.ricochet--;
    }
    const impulse = Math.max(0, -normal) * (1 + bounce);
    ball.vx += impulse * nx;
    ball.vy += impulse * ny;
    if (impulse && ny > 0) {
      const medium = this.material[(ball.y | 0) * this.width + (ball.x | 0)];
      if (medium === Material.Steam) {
        ball.liftLockedUntil = this.tickCount + 120;
        ball.gasEscape = 0;
      }
    }
    if (ball.spin && impulse) {
      const angle = ball.spin * .27 * Math.min(1, -normal / Math.hypot(ball.vx, ball.vy));
      Object.assign(ball, turn(ball.vx, ball.vy, angle));
      ball.spin *= .72;
    }
    const reflectedSpeed = Math.hypot(ball.vx, ball.vy);
    if (impulse && reflectedSpeed > 0 && reflectedSpeed < 0.16) {
      ball.vx *= 0.16 / reflectedSpeed;
      ball.vy *= 0.16 / reflectedSpeed;
    }
    return !corner;
  }

  populateBenchmark(count: number) {
    this.balls.length = 0;
    const amount = Math.max(0, Math.min(MAX_BALLS, Math.floor(count)));
    for (let i = 0; i < amount; i++) {
      const angle = this.random() * Math.PI * 2;
      const distance = this.random() * (START_CAVITY_RADIUS * 0.50);
      this.spawn(this.width / 2 + Math.cos(angle) * distance, this.height / 2 + Math.sin(angle) * distance,
        Math.cos(angle) * launchSpeed(4), Math.sin(angle) * launchSpeed(4));
      const ball = this.balls[i]!;
      if (i % 7 === 0) { ball.heat = 224; ball.elements |= BallEffect.Fire; }
      if (i % 41 === 0) ball.magnet = 230;
    }
  }

  step(zoneBudget?: number) {
    if (this.destroyed >= this.target && this.target) return;
    const begin = performance.now();
    this.tickCount++;
    this.flow.length = 0;
    this.pulseSlots = 120;
    this.magnetism();
    this.advanceVortices();
    const w = this.width;
    const h = this.height;
    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i]!;
      this.previousX[i] = ball.x;
      this.previousY[i] = ball.y;
    }
    for (const ball of this.balls) {
      if (ball.gravity) {
        const gravity = GRAVITY_ACCELERATION * (this.preview ? 5 : 1);
        ball.vx += ball.launchX * gravity;
        ball.vy += ball.launchY * gravity;
      }
      if (ball.magnet) ball.magnet--;
      if (ball.boostFlash) ball.boostFlash--;
      if (ball.splitFlash) ball.splitFlash--;
      if (ball.spin) {
        ball.rotation = ((ball.rotation ?? 0) + ball.spin) % (2 * Math.PI);
        ball.spin = Math.abs(ball.spin) < .008 ? 0 : ball.spin * .975;
      }
      ball.heat += (35 - ball.heat) * (0.0015 / (1 + this.lineage.thermalMass * .5));
      const bx = Math.max(0, Math.min(w - 1, ball.x | 0));
      const by = Math.max(0, Math.min(h - 1, ball.y | 0));
      this.visit(bx, by);
      const here = this.material[by * w + bx]!;
      const airborne = here === Material.Steam;
      if (by < 8 && airborne && Math.hypot(ball.vx, ball.vy) < .14) {
        ball.vx = ball.launchX * .16;
        ball.vy = .23;
        ball.gasEscape = 0;
        ball.liftLockedUntil = this.tickCount + 120;
      }
      if (ball.gasEscape !== undefined) {
        ball.gasEscape = airborne ? 0 : ball.gasEscape + 1;
        if (ball.gasEscape >= 16) delete ball.gasEscape;
      }
      const arcRank = (ball.arcUntil ?? 0) > this.tickCount ? ball.arcRank ?? 1 : 0;
      if (this.pulseSlots && arcRank && (ball.arcNext ?? 0) <= this.tickCount) {
        this.pulseSlots--;
        ball.arcNext = this.tickCount + this.zap(ball, bx, by, here, arcRank);
      }
      if (airborne && by >= 4 && ball.gasEscape === undefined && (ball.liftLockedUntil ?? 0) <= this.tickCount &&
          !isSolid(this.material[(by - 2) * w + bx]!)) {
        const speed = Math.hypot(ball.vx, ball.vy);
        let mass = 0;
        for (let y = by - 1; y <= Math.min(h - 1, by + 1); y++) for (let x = Math.max(0, bx - 1); x <= Math.min(w - 1, bx + 1); x++) {
          const kind = this.material[y * w + x];
          if (kind === Material.Steam) mass++;
        }
        if (speed > 0 && mass >= 3.5) {
          const lift = Math.min(.035, (mass - 3) * .006) / Math.sqrt(ball.r + .4);
          const liftedY = ball.vy - Math.min(speed, .65) * lift;
          const keepSpeed = speed / Math.hypot(ball.vx, liftedY);
          ball.vx *= keepSpeed;
          ball.vy = liftedY * keepSpeed;
        }
        this.earn("gravity");
      }
      if (here === Material.Water || here === Material.Lava) {
        const speed = Math.hypot(ball.vx, ball.vy);
        const water = here === Material.Water;
        const retained = Math.max(water ? MIN_WATER_SPEED : MIN_LAVA_SPEED, speed * (water ? 0.952 : 0.88));
        if (speed > 0) { ball.vx *= retained / speed; ball.vy *= retained / speed; }
        else {
          ball.vx = ball.launchX * retained;
          ball.vy = ball.launchY * retained;
        }
      }
      const speed = Math.hypot(ball.vx, ball.vy);
      const capped = Math.min(MAX_SPEED, speed);
      const dx = ball.vx / Math.max(0.001, speed);
      const dy = ball.vy / Math.max(0.001, speed);
      ball.vx = dx * capped;
      ball.vy = dy * capped;
      const stickyIndex = here === Material.Adhesive ? by * w + bx : ball.medium === Material.Adhesive ? ball.lastAdhesive : -1;
      const mobility = ball.pierce === 0 && stickyIndex >= 0 && this.temperature[stickyIndex]! > FROZEN_ADHESIVE_HEAT
        ? (this.wetAdhesive(stickyIndex) ? WET_ADHESIVE_MOBILITY : ADHESIVE_MOBILITY) : 1;
      const travel = capped * mobility;
      const steps = Math.max(1, Math.ceil(travel / (ball.r < 1 ? 0.9 : 1.6)));
      const reachX = dx * ball.r;
      const reachY = dy * ball.r;
      for (let i = 0; i < steps; i++) {
        const nx = Math.min(w - 0.01, Math.max(0, ball.x + ball.vx * mobility / steps));
        const ny = Math.min(h - 0.01, Math.max(0, ball.y + ball.vy * mobility / steps));
        if (this.surface && ny - ball.r < SURFACE_HEIGHT + 6 && ny < this.groundClearance(nx, ball.r)) {
          const clearance = this.groundClearance(ball.x, ball.r);
          if (ny < clearance) {
            ball.y = Math.max(ball.y, clearance);
            ball.vy = Math.abs(ball.vy);
          } else ball.vx = -ball.vx;
          break;
        }
        const px = Math.min(w - 1, Math.max(0, (nx + reachX) | 0));
        const py = Math.min(h - 1, Math.max(0, (ny + reachY) | 0));
        const mat = this.material[py * w + px]! as Terrain | Material.Air;
        const index = py * w + px;
        const freezesAdhesive = mat === Material.Adhesive && ball.heat < FROZEN_ADHESIVE_HEAT && (ball.elements & BallEffect.Frost);
        const frozenAdhesive = mat === Material.Adhesive && (this.temperature[index]! <= FROZEN_ADHESIVE_HEAT || freezesAdhesive);
        if (isSolid(mat) && (mat !== Material.Adhesive || frozenAdhesive)) {
          this.touch(mat as Terrain);
          const face = this.reflect(ball, px, py, mat as Terrain, dx, dy, travel / steps);
          if (face || ball.elements || this.hasAreaDamage(ball)) {
            this.thermalContact(ball, px, py, mat);
            this.damage(ball, px, py, capped, false, face);
          }
          this.applyActions(ball, mat as Terrain, px, py);
          this.visit(ball.x | 0, ball.y | 0);
          break;
        }
        if (mat === Material.Adhesive) {
          const previous = ball.lastAdhesive;
          if (previous < 0 || Math.abs(px - previous % w) + Math.abs(py - Math.floor(previous / w)) >= 4) {
            const pierce = ball.pierce > 0;
            this.damage(ball, px, py, capped, pierce, true);
            if (pierce) ball.pierce--;
            ball.lastAdhesive = index;
          }
        } else ball.lastAdhesive = -1;
        if (mat !== Material.Air && mat !== ball.medium) {
          this.touch(mat);
          this.thermalContact(ball, px, py, mat);
          this.applyActions(ball, mat, px, py);
        } else if ((mat === Material.Water || mat === Material.Steam) && ball.elements) {
          this.thermalContact(ball, px, py, mat);
        }
        if (mat === Material.Water && ball.shock && this.material[index] === Material.Water) this.waterShock(ball, px, py);
        ball.medium = mat;
        ball.x = nx;
        ball.y = ny;
        this.visit(nx | 0, ny | 0);
        const wallX = nx === 0 && dx < 0 || nx === w - 0.01 && dx > 0;
        const wallY = ny === 0 && dy < 0 || ny === h - 0.01 && dy > 0;
        if (wallX) ball.vx *= -0.92;
        if (wallY) {
          ball.vy *= -0.92;
          if (ny === 0) {
            ball.liftLockedUntil = this.tickCount + 120;
            if (here === Material.Steam || mat === Material.Steam) {
              ball.vy = Math.max(.19, ball.vy);
              ball.gasEscape = 0;
            }
          }
        }
        if (wallX || wallY) break;
      }
      if (ball.laserActive) this.updateLaser(ball);
    }
    for (const child of this.children) {
      const index = this.balls.length;
      this.balls.push(child);
      this.previousX[index] = child.x;
      this.previousY[index] = child.y;
    }
    this.children.length = 0;
    this.resolveBallCollisions();
    this.matterStep(zoneBudget);
    this.advanceCorrosion();
    this.advanceRegrowth();
    const elapsed = performance.now() - begin;
    this.tickMs += (elapsed - this.tickMs) * 0.1;
  }

  private resolveBallCollisions() {
    const balls = this.balls;
    const count = balls.length;
    if (!this.ballCollisions || count < 2) return;
    let maxRadius = 0;
    let maxDisplacement = 0;
    for (let i = 0; i < count; i++) {
      const ball = balls[i]!;
      if (ball.r > maxRadius) maxRadius = ball.r;
      const displacement = Math.hypot(ball.x - this.previousX[i]!, ball.y - this.previousY[i]!);
      if (displacement > maxDisplacement) maxDisplacement = displacement;
    }
    if (maxRadius <= 0) return;
    const cell = Math.max(1, 2 * maxRadius + 2 * maxDisplacement);
    const columns = Math.max(1, Math.ceil(this.width / cell));
    const bins = new Map<number, number[]>();
    for (let i = 0; i < count; i++) {
      const cx = Math.max(0, Math.min(columns - 1, Math.floor(this.previousX[i]! / cell)));
      const cy = Math.max(0, Math.floor(this.previousY[i]! / cell));
      const key = cy * columns + cx;
      const bin = bins.get(key);
      if (bin) bin.push(i);
      else bins.set(key, [i]);
    }
    let checks = 0;
    collisions: for (let i = 0; i < count; i++) {
      const cx = Math.max(0, Math.min(columns - 1, Math.floor(this.previousX[i]! / cell)));
      const cy = Math.max(0, Math.floor(this.previousY[i]! / cell));
      for (let oy = -1; oy <= 1; oy++) {
        if (cy + oy < 0) continue;
        for (let ox = -1; ox <= 1; ox++) {
          if (cx + ox < 0 || cx + ox >= columns) continue;
          const bin = bins.get((cy + oy) * columns + cx + ox);
          if (!bin) continue;
          for (const j of bin) {
            if (j <= i) continue;
            if (++checks > MAX_BALL_COLLISION_CHECKS) break collisions;
            this.collideBalls(i, j);
          }
        }
      }
    }
  }

  private collideBalls(i: number, j: number) {
    const a = this.balls[i]!;
    const b = this.balls[j]!;
    const radius = a.r + b.r;
    const d0x = this.previousX[j]! - this.previousX[i]!;
    const d0y = this.previousY[j]! - this.previousY[i]!;
    const d1x = b.x - a.x;
    const d1y = b.y - a.y;
    const mx = d1x - d0x;
    const my = d1y - d0y;
    let nx: number;
    let ny: number;
    const startDistanceSquared = d0x * d0x + d0y * d0y;
    if (startDistanceSquared <= radius * radius) {
      const distance = Math.sqrt(startDistanceSquared);
      if (distance > 1e-6) {
        nx = d0x / distance;
        ny = d0y / distance;
      } else {
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const speed = Math.hypot(rvx, rvy);
        if (speed > 1e-6) { nx = rvx / speed; ny = rvy / speed; }
        else { nx = 1; ny = 0; }
      }
    } else {
      const quadratic = mx * mx + my * my;
      if (quadratic <= 1e-12) return;
      const linear = 2 * (d0x * mx + d0y * my);
      const constant = startDistanceSquared - radius * radius;
      const discriminant = linear * linear - 4 * quadratic * constant;
      if (discriminant < 0) return;
      const time = (-linear - Math.sqrt(discriminant)) / (2 * quadratic);
      if (time < 0 || time > 1) return;
      const cx = d0x + mx * time;
      const cy = d0y + my * time;
      const distance = Math.hypot(cx, cy);
      if (distance <= 1e-6) return;
      nx = cx / distance;
      ny = cy / distance;
    }
    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const normalSpeed = rvx * nx + rvy * ny;
    const invMassA = 1 / (a.r * a.r);
    const invMassB = 1 / (b.r * b.r);
    if (normalSpeed < 0) {
      const impulse = -(1 + BALL_RESTITUTION) * normalSpeed / (invMassA + invMassB);
      a.vx -= impulse * nx * invMassA;
      a.vy -= impulse * ny * invMassA;
      b.vx += impulse * nx * invMassB;
      b.vy += impulse * ny * invMassB;
      const speedA = Math.hypot(a.vx, a.vy);
      if (speedA > MAX_SPEED) { a.vx *= MAX_SPEED / speedA; a.vy *= MAX_SPEED / speedA; }
      const speedB = Math.hypot(b.vx, b.vy);
      if (speedB > MAX_SPEED) { b.vx *= MAX_SPEED / speedB; b.vy *= MAX_SPEED / speedB; }
    }
    const endAlongNormal = d1x * nx + d1y * ny;
    const push = radius - endAlongNormal;
    if (push <= 0) return;
    const shareA = invMassA / (invMassA + invMassB);
    const shareB = invMassB / (invMassA + invMassB);
    a.x = Math.max(.001, Math.min(this.width - .001, a.x - nx * push * shareA));
    a.y = Math.max(.001, Math.min(this.height - .001, a.y - ny * push * shareA));
    b.x = Math.max(.001, Math.min(this.width - .001, b.x + nx * push * shareB));
    b.y = Math.max(.001, Math.min(this.height - .001, b.y + ny * push * shareB));
  }

  private hasAreaDamage(ball: Ball) {
    return ball.shock || this.lineage.power > 0;
  }

  private damage(ball: Ball, x: number, y: number, speed: number, pierce: boolean, face: boolean) {
    const area = this.hasAreaDamage(ball);
    if (!face && !area && !pierce) return;
    const shockRank = ball.shockRank ?? 1;
    const ring = ball.shockUpgrades?.includes("ring") ? 1 : 0;
    const breaker = ball.shockUpgrades?.includes("breaker");
    const radius = Math.max(impactRadius(this.lineage.power), ball.shock ? 1 + shockRank + ring - (breaker ? 1 : 0) : 0);
    const target = this.material[y * this.width + x];
    const tear = target === Material.Adhesive ? Math.min(4, Math.floor(speed / .62)) : 0;
    const absorbed = target === Material.Elastic && ball.shock;
    const frozen = target === Material.Adhesive && this.temperature[y * this.width + x]! <= FROZEN_ADHESIVE_HEAT;
    const direct = 1 + tear + Math.floor(this.lineage.power / 4) + (ball.shock ? (absorbed ? 3 : 1) + Number(frozen) + (breaker ? 2 : 0) : 0);
    this.chip(x, y, absorbed ? 0 : radius, 1, pierce, direct);
    if ((ball.poisonUntil ?? 0) > this.tickCount) {
      this.infect(x, y, ball.poisonRank ?? 2, ball.poisonUpgrades);
    }
    if (ball.shock) {
      this.recordImpact(x + .5, y + .5, SHOCK_IMPACT);
      this.flash(ReactionFlash.Blast, x + .5, y + .5, x + .5 + (absorbed ? .85 : radius), y + .5);
    }
    ball.shock = false;
  }

  stats(): Stats {
    const passiveOffer = this.passiveOffer();
    let heart: Stats["heart"];
    if (this.heart?.extracted) heart = "extracted";
    else if (this.heart) {
      heart = "buried";
      for (const index of this.heartCells.keys()) {
        if (this.fog[index]! >= 70) { heart = "revealed"; break; }
      }
    }
    return {
      seed: this.seed, level: this.level, target: this.target, destroyed: this.destroyed,
      total: this.total, currency: this.currency, shotCost: this.launchPrice(), shotsFired: this.shotsFired,
      balls: this.balls.length, active: this.pending.length - this.pendingHead,
      tickMs: this.tickMs, ticks: this.tickCount, touched: [...this.touched], earned: [...this.earned], legacyActions: [...this.legacyActions],
      descentReady: this.descentReady(), arrivalShot: this.arrivalShot,
      ...(heart ? { heart } : {}),
      ...(this.debugFog && this.heart && !this.heart.extracted
        ? { devHeart: { x: this.heart.index % this.width + .5, y: Math.floor(this.heart.index / this.width) + .5, seed: this.seed } } : {}),
      nuggets: this.nuggets, nuggetOffers: this.nuggetOffers(), powers: structuredClone(this.powers),
      draft: this.draftGate(), debt: this.debt,
      ...(passiveOffer === undefined ? {} : { passiveOffer }),
      ...(this.draftCards ? { draftCards: this.draftCards.map(card => ({ ...card })) } : {}),
      trialShot: this.availableTrial() !== -1,
    };
  }

  frame(view?: FieldView) {
    this.flowView = view;
    const count = Math.min(112, this.dirty.size);
    const coords = new Uint16Array(count * 2);
    const tiles = new Uint8Array(count * TILE * TILE * 2);
    let n = 0;
    for (const id of this.dirty) {
      if (n === count) break;
      this.dirty.delete(id);
      const x = (id % this.columns) * TILE;
      const y = Math.floor(id / this.columns) * TILE;
      coords[n * 2] = x;
      coords[n * 2 + 1] = y;
      const ore = this.oreChunks[id] === 1;
      const nucleus = this.heartChunks.has(id);
      let output = n * TILE * TILE * 2;
      for (let row = y; row < y + TILE; row++) {
        const start = row * this.width + x;
        for (let index = start; index < start + TILE; index++) {
          const kind = this.material[index]! as Material;
          let visual = 0;
          if (kind === Material.Rock) {
            const grade = this.rockGrade(index);
            const maximum = rockGrades[grade]!.hits;
            visual = ore && this.deposits.has(index) ? 12 + grade
              : grade * 4 + Math.max(0, Math.min(3, Math.ceil(3 * (maximum - this.integrity[index]!) / maximum)));
          } else if (kind !== Material.Air) {
            visual = Math.max(0, materials[kind].hits - this.integrity[index]!);
            if (kind === Material.Adhesive) {
              const finish = this.temperature[index]! <= FROZEN_ADHESIVE_HEAT ? 12 : this.wetAdhesive(index) ? 8 : 0;
              if (finish) visual = finish + Math.min(3, visual);
            }
          }
          const glyph = nucleus && kind === Material.Rock ? this.heartCells.get(index) : undefined;
          tiles[output++] = glyph ? HEART_TILE + glyph * 16 : kind + 1 + visual * 16;
          tiles[output++] = this.fog[index]!;
        }
      }
      n++;
    }
    const balls = new Float32Array(this.balls.length * BALL_FRAME_STRIDE);
    const beams: number[] = [];
    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i]!;
      const inWater = this.material[Math.floor(ball.y) * this.width + Math.floor(ball.x)] === Material.Water;
      const offset = i * BALL_FRAME_STRIDE;
      const vortex = ball.vortexActive;
      balls[offset] = ball.x;
      balls[offset + 1] = ball.y;
      balls[offset + 2] = ball.r;
      balls[offset + 3] = ball.elements | (ball.shock ? BallEffect.Shock : 0) |
        (ball.ricochet > 0 ? BallEffect.Ricochet : 0) |
        (ball.magnet > 0 ? BallEffect.Magnet : 0) | (ball.pierce > 0 ? BallEffect.Pierce : 0) |
        (ball.boostFlash > 0 ? BallEffect.Boost : 0) | (ball.splitFlash > 0 ? BallEffect.Split : 0) |
        (inWater ? BallEffect.Water : 0) | (ball.gravity ? BallEffect.Gravity : 0) |
        ((ball.poisonUntil ?? 0) > this.tickCount ? BallEffect.Poison : 0) |
        ((ball.arcUntil ?? 0) > this.tickCount ? BallEffect.Arc : 0) |
        (vortex ? BallEffect.Vortex | (ball.vortexUpgrades?.includes("range") ? BallEffect.VortexWide : 0) : 0) |
        (ball.spin ? BallEffect.Spin : 0) |
        (ball.laserActive && (ball.beamX !== undefined || ball.sideBeams?.length) ? BallEffect.Laser : 0);
      if (ball.laserActive && ball.beamX !== undefined && ball.beamY !== undefined) {
        beams.push(ball.x, ball.y, ball.beamX, ball.beamY, 1);
        if (ball.transmittedX !== undefined && ball.transmittedY !== undefined) {
          beams.push(ball.beamX, ball.beamY, ball.transmittedX, ball.transmittedY, .58);
        }
        if (ball.reflectedX !== undefined && ball.reflectedY !== undefined) {
          beams.push(ball.beamX, ball.beamY, ball.reflectedX, ball.reflectedY, .42);
        }
      }
      if (ball.laserActive && ball.sideBeams) beams.push(...ball.sideBeams);
      balls[offset + 4] = ball.vx;
      balls[offset + 5] = ball.vy;
      balls[offset + 6] = ball.rotation ?? 0;
    }
    const impacts = this.impacts.slice(0, this.impactCount * 3);
    this.impactCount = 0;
    const reactions = Float32Array.from(this.reactionFlashes);
    this.reactionFlashes.length = 0;
    const flow: number[] = [];
    for (let i = 0; i < this.flow.length; i += 5) {
      const x = this.flow[i]!, y = this.flow[i + 1]!, tx = this.flow[i + 2]!, ty = this.flow[i + 3]!;
      if (!this.dirty.has(this.chunk(x, y)) && !this.dirty.has(this.chunk(tx, ty)) &&
          this.material[ty * this.width + tx] === this.flow[i + 4]) flow.push(x, y, tx, ty, this.flow[i + 4]!);
    }
    return { coords, tiles, balls, impacts, flow: Float32Array.from(flow), reactions, beams: Float32Array.from(beams) };
  }
}
