import { Material, TILE, isRareDiscovery, nuggetPool, nuggetPowers } from "./rules.js";
import type { Action, DraftCard, PowerUpgrade, Rarity } from "./rules.js";

function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export const NUGGET_LAYOUT = 3;
const rareActions = nuggetPool.filter(isRareDiscovery);
const rarityRules = {
  common: { weight: 72, dryLimit: 4 },
  rare: { weight: 23, dryLimit: 5 },
  legendary: { weight: 5, dryLimit: 10 },
} satisfies Record<Rarity, { weight: number; dryLimit: number }>;
const tiers = Object.keys(rarityRules) as Rarity[];
export type DraftDrought = Partial<Record<Rarity, number>>;

export function discoveryRarity(id: DraftCard["id"], upgrade?: PowerUpgrade): Rarity {
  if (id === "laser" || id === "vortex" || id === "conduction" || upgrade === "relay" || upgrade === "scour") return "legendary";
  if (upgrade || isRareDiscovery(id) || id === "split" || id === "thermalMass") return "rare";
  return "common";
}

export function rollDiscoveryCards(seed: number, draft: number, candidates: DraftCard[], drought: DraftDrought) {
  const key = seed ^ Math.imul(draft + 1, 0x9e3779b9);
  const random = randomSource(Math.imul(key ^ key >>> 16, 0x85ebca6b));
  const remaining = [...candidates];
  const cards: DraftCard[] = [];
  const priority = tiers.filter(tier => (drought[tier] ?? 0) >= rarityRules[tier].dryLimit)
    .sort((a, b) => (drought[b] ?? 0) / rarityRules[b].dryLimit - (drought[a] ?? 0) / rarityRules[a].dryLimit);
  while (cards.length < 3 && remaining.length) {
    const available = tiers.filter(tier => remaining.some(card => card.rarity === tier));
    const guaranteed = priority.find(tier => available.includes(tier) && !cards.some(card => card.rarity === tier));
    let roll = guaranteed ? 0 : random() * available.reduce((sum, tier) => sum + rarityRules[tier].weight, 0);
    const tier = guaranteed ?? available.find(tier => (roll -= rarityRules[tier].weight) < 0);
    const pool = remaining.filter(card => card.rarity === tier);
    const ids = [...new Set(pool.map(card => card.id))];
    const id = ids[Math.floor(random() * ids.length)]!;
    const variants = pool.filter(card => card.id === id);
    const card = variants.length === 1 ? variants[0]! : variants[Math.floor(random() * variants.length)]!;
    cards.push(card);
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (remaining[i]!.id === card.id) remaining.splice(i, 1);
    }
  }
  const next = { ...drought };
  for (const tier of tiers) {
    if (cards.some(card => card.rarity === tier)) next[tier] = 0;
    else if (candidates.some(card => card.rarity === tier)) next[tier] = (drought[tier] ?? 0) + 1;
  }
  return { cards, drought: next };
}

export function placeNuggets(seed: number, width: number, height: number, material: Uint8Array, objective: Uint8Array, remaining?: number, excluded?: ReadonlyMap<number, number>) {
  const found = new Set<number>();
  const random = randomSource(seed ^ 0x342c3b9b);
  const place = (x: number, y: number) => {
    const index = y * width + x;
    if (material[index] !== Material.Rock || !objective[index] || excluded?.has(index)) return;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
        if (found.has(ny * width + nx)) return;
      }
    }
    found.add(index);
  };
  if (width < TILE * 4 || height < TILE * 4) return found;
  if (remaining === undefined) {
    const cx = width / 2;
    const cy = height / 2;
    for (let attempt = 0; attempt < 160 && found.size < 30; attempt++) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(30 + random() * 1414);
      place(Math.round(cx + Math.cos(angle) * distance), Math.round(cy + Math.sin(angle) * distance));
    }
  }
  const target = remaining ?? found.size + Math.round(width * height / 1080);
  for (let attempt = 0; attempt < target * 20 && found.size < target; attempt++) {
    place(Math.floor(random() * width), Math.floor(random() * height));
  }
  if (found.size < target) {
    const area = width * height;
    let index = Math.floor(random() * area);
    for (let scanned = 0; scanned < area && found.size < target; scanned++) {
      place(index % width, Math.floor(index / width));
      if (++index === area) index = 0;
    }
  }
  return found;
}

export function nuggetDraft(seed: number, discoveries: number, unlocked: (action: Action) => boolean, legacy = false): Action[] {
  const key = seed ^ Math.imul(discoveries + 1, 0x9e3779b9);
  const remaining = nuggetPool.filter(action => action !== "vortex" && !unlocked(action));
  const draw: Action[] = [];
  const random = randomSource(legacy ? key : Math.imul(key ^ key >>> 16, 0x85ebca6b));
  let choices: Action[];
  if (legacy) {
    const special = remaining.filter(action => (nuggetPowers as readonly Action[]).includes(action));
    if (special.length) draw.push(special[Math.floor(random() * special.length)]!);
    choices = remaining.filter(action => !draw.includes(action));
  } else {
    choices = remaining.filter(action => !isRareDiscovery(action));
    if (random() < .38 || !choices.length) {
      const pool = choices.length ? rareActions : rareActions.filter(action => remaining.includes(action));
      const weights = pool.map(action => action === "laser" ? .6 : 1);
      let roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
      const rare = pool[weights.findIndex(weight => (roll -= weight) < 0)];
      if (rare && remaining.includes(rare)) draw.push(rare);
    }
  }
  while (draw.length < 3 && choices.length) draw.push(choices.splice(Math.floor(random() * choices.length), 1)[0]!);
  return draw;
}

export function nuggetSpecialization(seed: number, discoveries: number, available: readonly PowerUpgrade[]) {
  const random = randomSource(seed ^ Math.imul(discoveries + 1, 0x7f4a7c15));
  return available[Math.floor(random() * available.length)];
}
