import { Simulation } from "./src/simulation.js";
import { HEIGHT, MAX_BALLS, WIDTH } from "./src/rules.js";

const ticks = Number(process.argv[2] ?? "180");
if (!Number.isSafeInteger(ticks) || ticks < 20) throw new RangeError("Choisir au moins 20 pas.");
const seed = 593417;
const percentile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]!.toFixed(2);
const round = (count: number) => new Intl.NumberFormat("fr-FR").format(count);

for (const count of [0, 1000, 5000, MAX_BALLS]) {
  const game = new Simulation();
  const start = performance.now();
  game.load(seed);
  const generation = performance.now() - start;
  game.populateBenchmark(count);
  const samples: number[] = [];
  const packing: number[] = [];
  let peakBalls = count;
  let peakActive = 0;
  let updates = 0;
  for (let i = 0; i < ticks; i++) {
    let time = performance.now();
    game.step();
    samples.push(performance.now() - time);
    time = performance.now();
    const frame = game.frame();
    packing.push(performance.now() - time);
    updates += frame.coords.length / 2;
    const current = game.stats();
    peakBalls = Math.max(peakBalls, current.balls);
    peakActive = Math.max(peakActive, current.active);
  }
  console.log(`${round(WIDTH * HEIGHT)} cellules · ${round(game.target)} solides · ${round(count)} billes initiales`);
  console.table({
    "Génération (ms)": generation.toFixed(2),
    "Billes au pic": peakBalls,
    "Blocs actifs au pic": peakActive,
    "Blocs préparés pour le rendu": updates,
    "Pas p50 / p95 / p99 (ms)": `${percentile(samples, 0.50)} / ${percentile(samples, 0.95)} / ${percentile(samples, 0.99)}`,
    "Préparation rendu p95 (ms)": percentile(packing, 0.95),
  });
}
