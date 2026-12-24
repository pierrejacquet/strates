import { Material, actions, passiveThresholds } from "./src/rules.js";
import { Simulation } from "./src/simulation.js";

const seeds = [42, 137, 865, 991, 1057, 593417, 198473, 951004];
const limit = 60 * 180;
const size = 512;
const center = size / 2 + .5;
const openingAngles = [.37, 1.2, 2.03, 2.86, 3.69, 4.52];
const seconds = (tick: number) => tick ? Number((tick / 60).toFixed(1)) : "—";

for (const shots of [1, 3, 6]) {
  const results = seeds.map(seed => {
    const world = new Simulation(size, size);
    world.load(seed);
    let firstReaction = 0;
    let firstPassive = 0;
    let exit = 0;
    for (let tick = 0; tick <= limit; tick++) {
      if (tick % 18 === 0 && tick / 18 < shots) {
        const angle = openingAngles[tick / 18]!;
        if (!world.launch({ x: center, y: center, dx: 30 * Math.cos(angle), dy: 30 * Math.sin(angle) })) {
          throw new Error(`Tir initial refusé pour ${seed}`);
        }
      }
      world.step();
      if (!firstReaction && world.total >= actions.accelerate.unlock) {
        firstReaction = tick + 1;
        const setup = world.setBuild({ [Material.Rock]: ["accelerate"] });
        if (!setup.ok) throw new Error(setup.message);
      }
      if (!firstPassive && world.total >= passiveThresholds.diameter) firstPassive = tick + 1;
      if (world.stats().descentReady) { exit = tick + 1; break; }
    }
    return {
      Graine: seed, "Action (s)": seconds(firstReaction), "Grossir (s)": seconds(firstPassive),
      "Descente (s)": seconds(exit), Pixels: world.destroyed, Éclats: world.currency,
    };
  });
  console.log(`${shots} tir${shots > 1 ? "s" : ""} · angles fixes · aucun objectif visé`);
  console.table(results);
}
