import { Material } from "./src/rules.js";
import { Simulation } from "./src/simulation.js";

const seeds = [42, 137, 865, 991, 1057, 593417, 198473, 951004];
const side = 384;
const ticks = 2400;
const directions = [
  { direction: "Est", dx: 30, dy: 0 },
  { direction: "Ouest", dx: -30, dy: 0 },
  { direction: "Sud", dx: 0, dy: 30 },
  { direction: "Nord", dx: 0, dy: -30 },
];

const results = directions.map(({ direction, dx, dy }) => {
  let destroyed = 0;
  let fluidTicks = 0;
  for (const seed of seeds) {
    const world = new Simulation(side, side);
    world.load(seed, 2);
    if (!world.launch({ x: side / 2, y: side / 2, dx, dy })) throw new Error(`Tir impossible pour la graine ${seed}`);
    const ball = world.balls[0]!;
    for (let tick = 0; tick < ticks; tick++) {
      world.step();
      const medium = world.material[Math.floor(ball.x) + Math.floor(ball.y) * side];
      if (medium === Material.Water || medium === Material.Lava || medium === Material.Steam) fluidTicks++;
    }
    destroyed += world.destroyed;
  }
  return { direction, "Pixels détruits": destroyed, "Pas dans un fluide": fluidTicks };
});

console.table(results);
