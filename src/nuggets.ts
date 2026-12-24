import { Material, TILE, nuggetPool, nuggetPowers } from "./rules.js";
import type { Action, PowerUpgrade } from "./rules.js";

function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function placeNuggets(seed: number, width: number, height: number, material: Uint8Array, objective: Uint8Array, remaining?: number) {
  const found = new Set<number>();
  const random = randomSource(seed ^ 0x342c3b9b);
  const place = (x: number, y: number) => {
    const index = y * width + x;
    if (material[index] !== Material.Rock || !objective[index] || found.has(index)) return false;
    found.add(index);
    return true;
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
  return found;
}

export function nuggetDraft(seed: number, discoveries: number, unlocked: (action: Action) => boolean): Action[] {
  const random = randomSource(seed ^ Math.imul(discoveries + 1, 0x9e3779b9));
  const remaining = nuggetPool.filter(action => !unlocked(action));
  const special = remaining.filter(action => (nuggetPowers as readonly Action[]).includes(action));
  const draw: Action[] = [];
  if (special.length) draw.push(special[Math.floor(random() * special.length)]!);
  const choices = remaining.filter(action => !draw.includes(action));
  while (draw.length < 3 && choices.length) draw.push(choices.splice(Math.floor(random() * choices.length), 1)[0]!);
  return draw;
}

export function nuggetSpecialization(seed: number, discoveries: number, available: readonly PowerUpgrade[]) {
  const random = randomSource(seed ^ Math.imul(discoveries + 1, 0x7f4a7c15));
  return available[Math.floor(random() * available.length)];
}
