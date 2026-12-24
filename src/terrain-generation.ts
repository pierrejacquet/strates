import { Material } from "./rules.js";
import type { layerProfile } from "./rules.js";

type BiomeProfile = ReturnType<typeof layerProfile>;

export function generateBiomePatches(width: number, height: number, profile: BiomeProfile, random: () => number) {
  const patches = new Uint8Array(width * height);
  const deposits = [
    { material: Material.Adhesive, share: profile.adhesive, length: 28, breadth: 16 },
    { material: Material.Ice, share: profile.ice, length: 20, breadth: 13 },
    { material: Material.Elastic, share: profile.elastic, length: 15, breadth: 11 },
    { material: Material.Lava, share: .005, length: 13, breadth: 8 },
    { material: Material.Air, share: profile.cavity, length: 19, breadth: 9 },
  ];

  for (const { material, share, length, breadth } of deposits) {
    const count = Math.max(1, Math.round(width * height * share / (1.55 * Math.PI * length * breadth)));
    let anchorX = random() * width;
    let anchorY = random() * height;
    for (let deposit = 0; deposit < count; deposit++) {
      if (random() > .31) {
        anchorX = random() * width;
        anchorY = random() * height;
      } else {
        anchorX = Math.min(width - 1, Math.max(0, anchorX + (random() - .5) * 168));
        anchorY = Math.min(height - 1, Math.max(0, anchorY + (random() - .5) * 168));
      }
      const direction = random() * Math.PI * 2;
      const forwardX = Math.cos(direction);
      const forwardY = Math.sin(direction);
      const scale = .56 + random() ** 1.5 * 1.04;
      for (let branch = -1; branch <= 1; branch++) {
        const distance = branch * length * scale * (.53 + random() * .28);
        const kink = (random() - .5) * breadth * scale;
        const cx = anchorX + forwardX * distance - forwardY * kink;
        const cy = anchorY + forwardY * distance + forwardX * kink;
        const turn = direction + (random() - .5) * .92;
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const a = length * scale * (branch === 0 ? .9 : .53 + random() * .28);
        const b = breadth * scale * (.57 + random() * .52);
        const boundX = Math.hypot(a * cos, b * sin) * 1.12;
        const boundY = Math.hypot(a * sin, b * cos) * 1.12;
        const phase = random() * Math.PI * 2;
        const left = Math.max(0, Math.floor(cx - boundX));
        const right = Math.min(width - 1, Math.ceil(cx + boundX));
        const roof = Math.max(0, Math.floor(cy - boundY));
        const floor = Math.min(height - 1, Math.ceil(cy + boundY));
        for (let y = roof; y <= floor; y++) {
          const vertical = y - cy;
          const bend = Math.sin(vertical * .35 + phase) * .1;
          for (let x = left; x <= right; x++) {
            const horizontal = x - cx;
            const along = (horizontal * cos + vertical * sin) / a;
            const across = (vertical * cos - horizontal * sin) / b + bend;
            const edge = along * along + across * across;
            if (edge < .91 || edge < 1.11 && edge < 1 + .11 * Math.sin(horizontal * .61 + vertical * .27 + phase)) {
              patches[y * width + x] = material + 1;
            }
          }
        }
      }
    }
  }
  return patches;
}
