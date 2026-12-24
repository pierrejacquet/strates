import { describe, expect, it } from "vitest";
import { Simulation } from "./simulation.js";
import {
  ACCELERATION_LIMIT, ELASTIC_RESTITUTION, STEAM_HEAT_GAIN, START_ROCK_RADIUS, WET_ADHESIVE_MOBILITY,
  ADHESIVE_MOBILITY, BallEffect, ICE_RESTITUTION, INITIAL_RADIUS, Material, MIN_LAVA_SPEED, MIN_WATER_SPEED, SHOT_COST, STARTING_CURRENCY, TILE, isSolid,
  actions, initialLineage, launchSpeed, materials, passiveThresholds, rockGrades, shotBreakdown, shotCost,
} from "./rules.js";

function impact(radius: number, heat: number) {
  const game = new Simulation(TILE * 2, TILE * 2);
  game.load(42);
  game.material.fill(Material.Air);
  game.temperature.fill(30);
  game.objective.fill(0);
  game.remaining.fill(0);
  game.target = 49;
  for (let y = 81; y < 88; y++) for (let x = 60; x < 67; x++) {
    const idx = y * game.width + x;
    game.material[idx] = Material.Ice;
    game.temperature[idx] = 5;
    game.integrity[idx] = materials[Material.Ice].hits;
    game.objective[idx] = 1;
    const chunk = Math.floor(y / TILE) * game.columns + Math.floor(x / TILE);
    game.remaining[chunk] = game.remaining[chunk]! + 1;
  }
  game.populateBenchmark(1);
  Object.assign(game.balls[0]!, { x: 63, y: radius <= 1 ? 77 : 70, r: radius, vx: 0, vy: 12, heat, elements: 0 });
  return game;
}

describe("plateau élémentaire", () => {
  it("réduit la viscosité du collant seulement tant qu’il touche l’eau", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(20, 20, 8, 1, Material.Adhesive);
    game.paintSample(21, 19, 3, 1, Material.Water);
    game.addSampleBall(21.3, 20.5, .65, 0, []);
    const ball = game.balls[0]!;
    game.step();
    expect(ball.x - 21.3).toBeCloseTo(.65 * WET_ADHESIVE_MOBILITY);
    game.paintSample(21, 19, 3, 1, Material.Air);
    const next = ball.x;
    game.step();
    expect(ball.x - next).toBeCloseTo(.65 * ADHESIVE_MOBILITY);
  });

  it("gèle le collant et permet à un choc de le briser", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(27, 24, 1, 1, Material.Adhesive);
    game.addSampleBall(26, 24.5, 1, 0, ["freeze", "shock"]);
    game.step();
    expect(game.balls[0]!.vx).toBeLessThan(0);
    expect(game.material[24 * TILE + 27]).toBe(Material.Air);
  });

  it("réchauffe la vapeur au contact de la flamme sans consommer la poche", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(23, 23, 8, 8, Material.Steam);
    game.addSampleBall(23, 24, .45, 0, ["ignite"]);
    const ball = game.balls[0]!;
    game["thermalContact"](ball, 24, 24, Material.Steam);
    expect(game.material.filter(material => material === Material.Steam)).toHaveLength(64);
    expect(game.temperature[24 * TILE + 24]).toBe(materials[Material.Steam].heat + STEAM_HEAT_GAIN);
    expect(ball.elements & BallEffect.Fire).toBeTruthy();
    expect(ball.vx).toBeCloseTo(.45);
  });

  it("fait fondre la glace progressivement au contact de la vapeur chaude", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(23, 24, 1, 1, Material.Steam);
    game.paintSample(24, 24, 1, 1, Material.Ice);
    game.paintSample(22, 23, 3, 1, Material.Rock, { heat: 120, grade: 1 });
    game.addSampleBall(22, 24, .45, 0, ["ignite"]);
    for (let contact = 0; contact < 5; contact++) game["thermalContact"](game.balls[0]!, 23, 24, Material.Steam);
    const ice = 24 * TILE + 24;
    game["matterStep"]();
    expect(game.material[ice]).toBe(Material.Ice);
    for (let tick = 0; tick < 40; tick++) game["matterStep"]();
    expect(game.material[ice]).not.toBe(Material.Ice);
  });

  it("remplace le feu par le givre puis le givre par le feu", () => {
    const game = new Simulation(TILE, TILE);
    game.addSampleBall(20, 20, .45, 0, ["ignite", "freeze"]);
    const ball = game.balls[0]!;
    expect(ball.elements & (BallEffect.Fire | BallEffect.Frost)).toBe(BallEffect.Frost);
    game["applyAction"](ball, "ignite");
    expect(ball.elements & (BallEffect.Fire | BallEffect.Frost)).toBe(BallEffect.Fire);
  });

  it("transmet le choc aux parois de l’eau connectée sans en sortir", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(15, 23, 5, 1, Material.Water);
    game.paintSample(20, 23, 1, 1, Material.Rock, { grade: 1, heat: 30 });
    game.paintSample(22, 23, 1, 1, Material.Water);
    game.paintSample(23, 23, 1, 1, Material.Rock, { grade: 1, heat: 30 });
    game.addSampleBall(15, 23, .6, 0, ["shock"]);
    const ball = game.balls[0]!;
    game["waterShock"](ball, 15, 23);
    expect(game.integrity[23 * TILE + 20]).toBe(2);
    expect(game.integrity[23 * TILE + 23]).toBe(3);
    expect(ball.shock).toBe(false);
  });

  it("fragilise la roche dense avec une alternance de chaud et de froid", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(26, 24, 1, 1, Material.Rock, { heat: 30, grade: 2 });
    game.addSampleBall(25, 24, .6, 0, ["ignite"]);
    game.addSampleBall(25, 24, .6, 0, ["freeze"]);
    game["thermalContact"](game.balls[0]!, 26, 24, Material.Rock);
    game["thermalContact"](game.balls[0]!, 26, 24, Material.Rock);
    expect(game.integrity[24 * TILE + 26]).toBe(6);
    game["thermalContact"](game.balls[1]!, 26, 24, Material.Rock);
    expect(game.integrity[24 * TILE + 26]).toBe(4);
  });
  it("crédite une fonte et conserve la matière mobile", () => {
    const game = impact(11, 105);
    game.setBuild({});
    game.step();
    expect(game.destroyed).toBeGreaterThan(0);
    expect(game.total).toBe(game.destroyed);
    expect(game.currency).toBe(STARTING_CURRENCY + game.destroyed);
    const waterCell = game.material.findIndex(id => id === Material.Water);
    expect(waterCell).toBeGreaterThanOrEqual(0);
    expect(game.objective[waterCell]).toBe(0);
    const credited = game.total;
    game.balls.length = 0;
    game.step();
    expect(game.total).toBe(credited);
    expect(game.remaining.reduce((total, count) => total + count, 0)).toBe(game.target - game.destroyed);
  });

  it("partage la surface, applique le suffixe de chaîne et conserve l’ordre choc puis ignition", () => {
    const game = impact(11, 20);
    game.total = actions.split.unlock;
    game["touch"](Material.Ice);
    game["earn"]("ignite");
    game.setBuild({ [Material.Ice]: ["ignite", "split", "accelerate"] });
    game.step();
    expect(game.balls).toHaveLength(2);
    expect(game.material.includes(Material.Water)).toBe(false);
    expect(game.balls.reduce((area, ball) => area + ball.r ** 2, 0)).toBeCloseTo(121);
    for (const ball of game.balls) {
      expect(ball.heat).toBe(238);
      expect(Math.hypot(ball.vx, ball.vy)).toBeGreaterThan(4);
    }
  });

  it("garde les autres actions quand la bille est trop petite pour se diviser", () => {
    const game = impact(INITIAL_RADIUS, 20);
    game.total = actions.split.unlock;
    game["touch"](Material.Ice);
    game["earn"]("ignite");
    game.setBuild({ [Material.Ice]: ["ignite", "split", "accelerate"] });
    game.step();
    expect(game.balls).toHaveLength(1);
    expect(game.balls[0]!.r).toBe(INITIAL_RADIUS);
    expect(game.balls[0]!.heat).toBe(238);
  });

  it("borne la réaction Accélérer et préserve une vitesse déjà plus élevée", () => {
    const game = new Simulation(TILE, TILE);
    game.addSampleBall(20, 20, launchSpeed(0), 0, []);
    const ball = game.balls[0]!;
    for (let count = 0; count < 10; count++) game["applyAction"](ball, "accelerate");
    expect(ball.vx).toBeCloseTo(launchSpeed(0) * ACCELERATION_LIMIT);
    ball.vx = 2;
    game["applyAction"](ball, "accelerate");
    expect(ball.vx).toBe(2);
  });

  it("recompte à l’identique les solides d’une même graine", () => {
    const a = new Simulation(TILE * 4, TILE * 4);
    const b = new Simulation(TILE * 4, TILE * 4);
    a.load(593417);
    b.load(593417);
    expect(a.material).toEqual(b.material);
    expect(a.target).toBe(a.objective.reduce((total, cell) => total + cell, 0));
    expect(a.target).toBe(a.remaining.reduce((total, cell) => total + cell, 0));
  });

  it("ouvre le plateau suivant à zéro cible et conserve la progression", () => {
    const game = impact(11, 235);
    expect(game.advance()).toBe(false);
    game.destroyed = game.target;
    game.total = game.target;
    const total = game.total;
    expect(game.advance()).toBe(true);
    expect(game.level).toBe(2);
    expect(game.total).toBe(total);
    expect(game.destroyed).toBe(0);
    expect(game.balls).toHaveLength(0);
  });

  it("entoure le lanceur de terrain avec des poches d’eau minoritaires", () => {
    const game = new Simulation(TILE * 12, TILE * 12);
    game.load(593417);
    const cx = game.width / 2;
    const cy = game.height / 2;
    expect(game.material[cy * game.width + cx]).toBe(Material.Air);
    for (const [dx, dy] of [[-200, 0], [200, 0], [0, -200], [0, 200]] as const) {
      expect(game.material[(cy + dy) * game.width + cx + dx]).not.toBe(Material.Air);
    }
    let nearbyWater = 0;
    for (let y = cy + 17; y <= cy + 39; y++) {
      nearbyWater += game.material.subarray(y * game.width + cx - 45, y * game.width + cx - 12)
        .reduce((count, type) => count + Number(type === Material.Water), 0);
    }
    expect(nearbyWater).toBeGreaterThan(20);
    expect(game["fog"].subarray(TILE * game.width).filter(value => value === 255).length).toBeLessThan(35);
    expect(game.material.reduce((sum, type) => sum + Number(type === Material.Water), 0)).toBeLessThan(game.material.length * 0.03);
    expect(game.material.filter(type => type === Material.Rock).length / game.material.length).toBeGreaterThan(.80);
    expect(game.material.filter(type => type === Material.Ice).length / game.material.length).toBeLessThan(.055);
    expect(game.material.filter(type => type === Material.Elastic).length / game.material.length).toBeLessThan(.03);
  });

  it("use les pixels résistants sans les détruire au premier impact", () => {
    const game = impact(INITIAL_RADIUS, 20);
    const center = 81 * game.width + 63;
    game.step();
    expect(game.destroyed).toBe(0);
    expect(game.integrity[center]).toBe(materials[Material.Ice].hits - 1);
    expect(game.integrity[center + 1]).toBe(materials[Material.Ice].hits);
    expect(game.integrity[center + game.width + 1]).toBe(materials[Material.Ice].hits);
    expect(game.balls[0]!.vy).toBeLessThan(0);
    expect(game.balls[0]!.heat).toBeLessThan(35);
  });

  it("lance une seule bille passive et préserve le signe du tir", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    const x = game.width / 2 + 0.9;
    const y = game.height / 2 - 0.7;
    expect(game.launch({ x, y, dx: -25, dy: -12 })).toBe(true);
    expect(game.balls).toHaveLength(1);
    expect(game.balls[0]).toMatchObject({ x, y, r: INITIAL_RADIUS, heat: 35, magnet: 0, pierce: 0 });
    expect(game.balls[0]!.vx).toBeLessThan(0);
    expect(game.balls[0]!.vy).toBeLessThan(0);
    expect(game.currency).toBe(STARTING_CURRENCY - SHOT_COST);
  });

  it("donne la même vitesse à deux glissés colinéaires et conserve le vol sans gravité", () => {
    const short = new Simulation(TILE * 4, TILE * 4);
    const long = new Simulation(TILE * 4, TILE * 4);
    short.load(42);
    long.load(42);
    short.launch({ x: 128, y: 128, dx: 8, dy: 0 });
    long.launch({ x: 128, y: 128, dx: 145, dy: 0 });
    short.step();
    long.step();
    expect(short.balls[0]).toMatchObject({ y: 128, vy: 0 });
    expect(short.balls[0]!.vx).toBeCloseTo(launchSpeed(0));
    expect(short.balls[0]!.x).toBeCloseTo(128 + launchSpeed(0));
    expect(short.balls[0]!.x).toBeCloseTo(long.balls[0]!.x);
    expect(short.balls[0]!.vx).toBeCloseTo(long.balls[0]!.vx);
    short.currency = 0;
    short.material.fill(Material.Air);
    for (let i = 0; i < 10; i++) short.step();
    expect(short.launch({ x: 128, y: 128, dx: 145, dy: 0 })).toBe(false);
    expect(short.currency).toBe(0);
  });

  it("conserve la vitesse tangentielle lors d’un rebond oblique sur un pixel", () => {
    const game = impact(INITIAL_RADIUS, 20);
    const ball = game.balls[0]!;
    Object.assign(ball, { x: 61, y: 77, vx: 3, vy: 4 });
    game.step();
    expect(ball.vx).toBeCloseTo(3);
    expect(ball.vy).toBeCloseTo(-4 * ICE_RESTITUTION);
    expect(ball.y).toBeCloseTo(81 - INITIAL_RADIUS, 2);
    expect(game.frame().impacts[1]).toBeCloseTo(81, 2);
  });

  it("ne crédite aucune démolition et ne lance aucune bille quand le cœur repousse seul", () => {
    const game = new Simulation(TILE * 12, TILE * 12);
    game.load(593417);
    for (let tick = 0; tick < 30; tick++) game.step();
    expect(game.total).toBe(0);
    expect(game.stats().active).toBeGreaterThan(0);
    expect(game.balls).toHaveLength(0);
  });

  it("déplace l’eau de plusieurs pixels sans franchir une paroi", () => {
    const game = new Simulation(TILE * 2, TILE * 2);
    game.load(42);
    game.material.fill(Material.Air);
    game.temperature.fill(30);
    const x = 26;
    const y = 61;
    game.material[y * game.width + x] = Material.Water;
    game.material.fill(Material.Rock, (y + 6) * game.width, (y + 7) * game.width);
    game["disturb"](x, y);
    for (let tick = 0; tick < 10; tick++) game.step();
    expect(Math.floor(game.material.indexOf(Material.Water) / game.width)).toBe(y + 5);
    expect(game.material[(y + 6) * game.width + x]).toBe(Material.Rock);
    expect(game.material[y * game.width + x]).toBe(Material.Air);
  });

  it("parcourt davantage de cellules par pas dans une cavité profonde", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(10, 14, 1, 1, Material.Water);
    game.paintSample(30, 14, 1, 1, Material.Water);
    game.paintSample(30, 18, 1, 1, Material.Rock);
    game["matterStep"]();
    const depth = (x: number) => game.material.findIndex((kind, index) => kind === Material.Water && index % game.width === x) / game.width | 0;
    expect(depth(10)).toBeGreaterThan(depth(30) + 2);
  });

  it("immobilise les cellules isolées contre un plan sans issue verticale", () => {
    const game = new Simulation(TILE, TILE);
    game.setFogDisabled(true);
    game.paintSample(0, 20, TILE, 1, Material.Rock);
    game.paintSample(0, 42, TILE, 1, Material.Rock);
    game.paintSample(20, 41, 1, 1, Material.Water);
    game.paintSample(46, 42, 3, 1, Material.Rock, { heat: 232, grade: 1 });
    game.paintSample(46, 41, 1, 1, Material.Lava);
    game.paintSample(28, 21, 1, 1, Material.Steam);
    game.step();
    expect(game.frame().flow).toHaveLength(0);
    for (let tick = 0; tick < 30; tick++) game.step();
    expect(game.material[41 * TILE + 20]).toBe(Material.Water);
    expect(game.material[41 * TILE + 46]).toBe(Material.Lava);
    expect(game.material[21 * TILE + 28]).toBe(Material.Steam);
  });

  it("laisse l’eau et la vapeur glisser jusqu’à une issue au-delà de leur diagonale", () => {
    const game = new Simulation(TILE, TILE);
    game.setFogDisabled(true);
    game.paintSample(0, 20, 25, 1, Material.Rock);
    game.paintSample(0, 42, 25, 1, Material.Rock);
    game.paintSample(20, 41, 1, 1, Material.Water);
    game.paintSample(20, 21, 1, 1, Material.Steam);
    for (let tick = 0; tick < 12; tick++) game.step();
    expect(Math.floor(game.material.indexOf(Material.Water) / TILE)).toBeGreaterThan(42);
    expect(Math.floor(game.material.indexOf(Material.Steam) / TILE)).toBeLessThan(20);
  });

  it("met à niveau une nappe large et garde le volume au repos", () => {
    const game = new Simulation(TILE, TILE);
    game.setFogDisabled(true);
    game.paintSample(9, 32, 1, 13, Material.Rock);
    game.paintSample(53, 32, 1, 13, Material.Rock);
    game.paintSample(9, 44, 45, 1, Material.Rock);
    game.paintSample(10, 43, 43, 1, Material.Water);
    game.paintSample(10, 40, 20, 3, Material.Water);
    for (let tick = 0; tick < 160; tick++) game.step();
    const surface = Array.from({ length: 43 }, (_, index) => {
      const x = index + 10;
      return game.material.findIndex((material, cell) => cell % TILE === x && material === Material.Water) / TILE | 0;
    });
    expect(Math.max(...surface) - Math.min(...surface)).toBeLessThanOrEqual(1);
    expect(game.material.filter(m => m === Material.Water)).toHaveLength(103);
    expect(game.frame().flow).toHaveLength(0);
  });

  it("transmet le trajet d’un fluide visible sans déplacer le bloc qui l’arrête", () => {
    const game = new Simulation(TILE, TILE);
    game.setFogDisabled(true);
    game.paintSample(20, 15, 1, 1, Material.Water);
    game.paintSample(18, 30, 5, 1, Material.Rock);
    game["matterStep"]();
    const [x, y, targetX, targetY, kind] = game.frame().flow;
    expect([x, y, targetX, kind]).toEqual([20, 15, 20, Material.Water]);
    expect(targetY).toBeGreaterThan(16);
    expect(targetY).toBeLessThan(30);
    expect(game.material[targetY! * TILE + targetX!]).toBe(Material.Water);
    expect(game.material[30 * TILE + 20]).toBe(Material.Rock);
  });

  it("fait courber les trajectoires dans la vapeur sans augmenter la vitesse ni favoriser un côté", () => {
    for (const vx of [-.38, .38]) {
      const game = new Simulation(TILE, TILE);
      game.paintSample(16, 16, 16, 16, Material.Steam);
      game.addSampleBall(24, 24, vx, 0, []);
      game.step();
      const ball = game.balls[0]!;
      expect(Math.hypot(ball.vx, ball.vy)).toBeCloseTo(.38, 6);
      expect(Math.sign(ball.vx)).toBe(Math.sign(vx));
      expect(ball.vy).toBeLessThan(0);
    }
  });

  it("déchire plus de collant quand la bille arrive vite", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(21, 20, 2, 1, Material.Adhesive);
    game.addSampleBall(20, 20, .45, 0, []);
    const ball = game.balls[0]!;
    game["damage"](ball, 21, 20, .45, false, true);
    game["damage"](ball, 22, 20, 2, false, true);
    expect(game.integrity[20 * TILE + 22]).toBeLessThan(game.integrity[20 * TILE + 21]!);
  });

  it("ferme chaque poche d’eau générée par une paroi solide", () => {
    const game = new Simulation(TILE * 16, TILE * 16);
    game.load(593417, 2);
    const { material, width, height } = game;
    const visited = new Uint8Array(material.length);
    let pockets = 0;
    for (let i = 0; i < material.length; i++) {
      if (visited[i] || material[i] !== Material.Water) continue;
      pockets++;
      const cells = [i];
      visited[i] = 1;
      for (let head = 0; head < cells.length; head++) {
        const index = cells[head]!;
        const x = index % width;
        const y = Math.floor(index / width);
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) throw new Error("Poche ouverte au bord du plateau");
        const kind = material[index]!;
        if (kind !== Material.Water && kind !== Material.Air) throw new Error("Matière extérieure reliée à la poche");
        for (const neighbor of [index - 1, index + 1, index - width, index + width]) {
          if (visited[neighbor] || isSolid(material[neighbor]!)) continue;
          visited[neighbor] = 1;
          cells.push(neighbor);
        }
      }
      expect(cells.length).toBeLessThan(2500);
    }
    expect(pockets).toBeGreaterThanOrEqual(2);
  });

  it("conserve un tiers de cellule pour le noyau et une vitesse minimale sous l’eau", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    expect(game.launch({ x: 128, y: 128, dx: 50, dy: 0 })).toBe(true);
    const ball = game.balls[0]!;
    expect(ball.r * 2).toBe(1 / 3);
    for (let x = 120; x < 152; x++) game.material[128 * game.width + x] = Material.Water;
    ball.vx = 0.05;
    game.step();
    expect(ball.vx).toBeCloseTo(MIN_WATER_SPEED);
    expect(ball.vy).toBe(0);
    expect(game.frame().balls[3]! & BallEffect.Water).toBe(BallEffect.Water);
  });

  it("révèle l’endroit où une paroi est détruite", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    const x = 25;
    const y = 55;
    const index = y * game.width + x;
    game.material[index] = Material.Rock;
    expect(game["fog"][index]).toBe(0);
    game.step();
    expect(game["fog"][index]).toBe(0);
    game["write"](x, y, Material.Air, 30);
    expect(game["fog"][index]).toBe(255);
    expect(game["fog"][index + 5]).toBeGreaterThan(0);
    expect(game["fog"][index + 10]).toBe(0);
  });

  it("révèle un passage parcouru même si aucun bloc n’est détruit", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    game.material.fill(Material.Air);
    game.populateBenchmark(1);
    const ball = game.balls[0]!;
    Object.assign(ball, { x: 25.2, y: 55.2, vx: 4, vy: 0 });
    const index = 55 * game.width + 25;
    expect(game.inspect(25, 55).available).toBe(false);
    game.step();
    expect(game.destroyed).toBe(0);
    expect(game["fog"][index]).toBe(255);
    expect(game["fog"][index + 4]).toBe(255);
    expect(game["fog"][index + 20]).toBe(0);
  });

  it("accumule la vapeur au plafond sans la faire disparaître", () => {
    const game = new Simulation(TILE * 2, TILE * 2);
    game.load(42);
    game.material.fill(Material.Air);
    game.temperature.fill(30);
    for (let x = 0; x < game.width; x++) game.material[40 * game.width + x] = Material.Rock;
    game["write"](31, 57, Material.Steam, 112);
    game["write"](46, 60, Material.Steam, 112);
    game.step();
    game.step();
    expect(Math.floor(game.material.indexOf(Material.Steam) / game.width)).toBeLessThan(55);
    for (let i = 2; i < 80; i++) game.step();
    expect(game.material.filter(m => m === Material.Steam)).toHaveLength(2);
    expect(game.material[41 * game.width + 31]).toBe(Material.Steam);
    expect(game.material[41 * game.width + 46]).toBe(Material.Steam);
  });

  it("pose toute l’eau initiale sur de l’eau ou un fond solide", () => {
    const game = new Simulation(TILE * 12, TILE * 12);
    game.load(593417);
    for (let i = 0; i < game.material.length; i++) {
      if (game.material[i] !== Material.Water) continue;
      const below = game.material[i + game.width]!;
      if (below !== Material.Water && !isSolid(below)) throw new Error(`Eau suspendue à la cellule ${i}`);
    }
  });

  it("laisse l’eau descendre à travers deux cellules de vapeur en conservant leur volume", () => {
    const game = new Simulation(TILE * 2, TILE * 2);
    game.load(42);
    game.material.fill(Material.Rock);
    game.temperature.fill(30);
    const source = 42 * game.width + 29;
    game.material[source] = Material.Water;
    game.material[source + game.width] = Material.Steam;
    game.material[source + 2 * game.width] = Material.Steam;
    game["disturb"](29, 42);
    game.step();
    game.step();
    expect([game.material[source], game.material[source + game.width]]).toEqual([Material.Steam, Material.Steam]);
    expect(game.material[source + 2 * game.width]).toBe(Material.Water);
  });

  it("laisse la lave traverser la vapeur plus lentement que l’eau", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(26, 22, 3, 5, Material.Rock, { heat: 200, grade: 0 });
    game.paintSample(27, 23, 1, 1, Material.Lava);
    game.paintSample(27, 24, 1, 1, Material.Steam);
    game.paintSample(27, 25, 1, 1, Material.Steam);
    const at = (y: number) => game.material[y * TILE + 27];
    game.step();
    game.step();
    expect(at(24)).toBe(Material.Lava);
    game.step();
    game.step();
    expect(at(25)).toBe(Material.Lava);
    expect([at(23), at(24)]).toEqual([Material.Steam, Material.Steam]);
  });

  it("fait avancer eau et vapeur davantage quand la hauteur libre dépasse plusieurs blocs de calcul", () => {
    const game = new Simulation(TILE, TILE * 8);
    game.paintSample(10, 70, 1, 1, Material.Water);
    game.paintSample(20, 70, 1, 1, Material.Water);
    game.paintSample(20, 102, 1, 1, Material.Rock);
    game.paintSample(30, 430, 1, 1, Material.Steam);
    game.paintSample(40, 430, 1, 1, Material.Steam);
    game.paintSample(40, 399, 1, 1, Material.Rock);
    game.step();
    const row = (x: number, material: Material) => {
      for (let y = 0; y < game.height; y++) if (game.material[y * game.width + x] === material) return y;
      return -1;
    };
    expect(row(10, Material.Water) - 70).toBeGreaterThan(50);
    expect(row(20, Material.Water) - 70).toBeLessThan(8);
    expect(430 - row(30, Material.Steam)).toBeGreaterThan(40);
    expect(430 - row(40, Material.Steam)).toBeLessThan(8);
  });

  it("demande une poche de vapeur et laisse les billes s’éloigner du plafond", () => {
    const lift = (size: number, y: number) => {
      const game = new Simulation(TILE, TILE);
      game.paintSample(20 - (size >> 1), y - (size >> 1), size, size, Material.Steam);
      game.addSampleBall(20.5, y + .5, .35, 0, []);
      game.step();
      return game.balls[0]!.vy;
    };
    expect(lift(1, 24)).toBe(0);
    expect(lift(3, 24)).toBeLessThan(0);
    expect(lift(3, 2)).toBe(0);
  });

  it("redonne une trajectoire descendante à une bille bloquée très lentement sous le plafond", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(12, 0, 18, 19, Material.Steam);
    game.addSampleBall(20.5, 1.5, .008, -.001, []);
    for (let tick = 0; tick < 50; tick++) game.step();
    expect(game.balls[0]!.y).toBeGreaterThan(10);
    expect(game.balls[0]!.vy).toBeGreaterThan(.15);
  });

  it("affiche la température et le grade de roche d’un pixel révélé", () => {
    const game = new Simulation(TILE, TILE);
    game.paintSample(22, 24, 1, 1, Material.Rock, { grade: 2, heat: 143 });
    expect(game.inspect(22, 24).temperature).toBeUndefined();
    game.setFogDisabled(true);
    expect(game.inspect(22, 24)).toMatchObject({ material: Material.Rock, rockGrade: 2, temperature: 143 });
  });

  it("ralentit davantage dans la lave tout en conservant une vitesse minimale", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    expect(game.launch({ x: 128, y: 128, dx: 50, dy: 0 })).toBe(true);
    const ball = game.balls[0]!;
    game.material[128 * game.width + 128] = Material.Lava;
    game.temperature[128 * game.width + 128] = materials[Material.Lava].heat;
    ball.vx = 0.04;
    game.step();
    expect(ball.vx).toBeCloseTo(MIN_LAVA_SPEED);
    expect(MIN_LAVA_SPEED).toBeLessThan(MIN_WATER_SPEED);
  });

  it("laisse passer la bille dans le collant et restitue sa vitesse en sortie", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    game.material.fill(Material.Air);
    for (let x = 130; x <= 135; x++) {
      game.material[128 * game.width + x] = Material.Adhesive;
      game.integrity[128 * game.width + x] = materials[Material.Adhesive].hits;
    }
    game.launch({ x: 128, y: 128.5, dx: 40, dy: 0 });
    const ball = game.balls[0]!;
    const original = ball.vx;
    for (let i = 0; i < 10 && ball.x < 131; i++) game.step();
    const inside = ball.x;
    game.step();
    expect(ball.x - inside).toBeCloseTo(original * ADHESIVE_MOBILITY);
    for (let i = 0; i < 50 && ball.x < 137; i++) game.step();
    expect(ball.x).toBeGreaterThanOrEqual(137);
    expect(ball.vx).toBeCloseTo(original);
  });

  it("vaporise l’eau touchée avant d’éteindre la flamme", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    game.launch({ x: 128, y: 128, dx: 30, dy: 0 });
    const ball = game.balls[0]!;
    game["applyAction"](ball, "ignite");
    const cell = 128 * game.width + 129;
    game.material[cell] = Material.Water;
    game.material[cell + game.width] = Material.Rock;
    game.temperature[cell] = materials[Material.Water].heat;
    game["thermalContact"](ball, 129, 128, Material.Water);
    expect(game.material[cell]).toBe(Material.Steam);
    expect(ball.elements & BallEffect.Fire).toBe(0);
    expect(game.frame().impacts[2]).toBe(Material.Steam);
    game.material[cell + 1] = Material.Water;
    game.temperature[cell + 1] = materials[Material.Water].heat;
    game["thermalContact"](ball, 130, 128, Material.Water);
    expect(game.material[cell + 1]).toBe(Material.Water);
  });

  it("rebondit sur un coin isolé sans endommager le pixel par défaut", () => {
    const game = new Simulation(TILE * 2, TILE * 2);
    game.load(42);
    game.material.fill(Material.Air);
    const cell = 66 * game.width + 66;
    game.material[cell] = Material.Rock;
    game.integrity[cell] = materials[Material.Rock].hits;
    game.populateBenchmark(1);
    const ball = game.balls[0]!;
    Object.assign(ball, { x: 65.55, y: 65.55, vx: 1, vy: 1, elements: 0, heat: 30 });
    game.step();
    expect(ball.vx).toBeLessThan(0);
    expect(ball.vy).toBeLessThan(0);
    expect(game.integrity[cell]).toBe(materials[Material.Rock].hits);
    Object.assign(ball, { x: 65.55, y: 65.55, vx: 1, vy: 1, shock: true });
    game.step();
    expect(game.material[cell]).toBe(Material.Air);
  });

  it("produit quatre trajectoires distinctes pour deux divisions successives", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    game.material.fill(Material.Air);
    game.total = actions.split.unlock;
    game["touch"](Material.Rock);
    game.setBuild({ [Material.Rock]: ["split", "split"] });
    game.launch({ x: 128, y: 128, dx: 30, dy: 0 });
    const ball = game.balls[0]!;
    ball.r = 0.8;
    game["applyActions"](ball, Material.Rock);
    game.step();
    expect(game.balls).toHaveLength(4);
    expect(new Set(game.balls.map(b => b.vy.toFixed(5))).size).toBe(4);
    expect(game.balls.reduce((sum, b) => sum + b.r ** 2, 0)).toBeCloseTo(0.8 ** 2);
  });

  it("conserve la bille au-delà de l’ancien délai de disparition", () => {
    const game = new Simulation(TILE * 2, TILE * 2);
    game.load(42);
    game.material.fill(Material.Air);
    game.launch({ x: 64, y: 64, dx: 30, dy: 0 });
    const original = game.balls[0]!;
    for (let i = 0; i < 1800; i++) game.step();
    expect(game.balls).toEqual([original]);
  });

  it("accélère légèrement au rebond sur une surface élastique", () => {
    const game = impact(INITIAL_RADIUS, 20);
    const cell = 81 * game.width + 63;
    game.material[cell] = Material.Elastic;
    game.integrity[cell] = materials[Material.Elastic].hits;
    const ball = game.balls[0]!;
    ball.vy = 4;
    game.step();
    expect(ball.vy).toBeCloseTo(-4 * ELASTIC_RESTITUTION);
    expect(game.integrity[cell]).toBe(materials[Material.Elastic].hits - 1);
  });

  it("fait découvrir la lave et gagner le feu par le contact, avec allocation unique", () => {
    const game = impact(INITIAL_RADIUS, 20);
    game.total = actions.accelerate.unlock;
    expect(game.setBuild({ [Material.Lava]: ["accelerate"] }).ok).toBe(false);
    game.setDevMaterials(true);
    expect(game.setBuild({ [Material.Lava]: ["ignite"] }).ok).toBe(true);
    expect(game.snapshot().build[Material.Lava]).toEqual([]);
    game.setDevMaterials(false);
    expect(game.configuration().build[Material.Lava]).toEqual([]);
    game["write"](63, 65, Material.Lava, 232);
    const ball = game.balls[0]!;
    Object.assign(ball, { x: 63.5, y: 64.5, vx: 0, vy: .6 });
    game.step();
    expect(ball.elements & BallEffect.Fire).toBeTruthy();
    expect(game.stats()).toMatchObject({ touched: [Material.Lava], earned: ["ignite"] });
    expect(game.setBuild({ [Material.Lava]: ["ignite"] }).ok).toBe(false);
    game.total = actions.ignite.unlock;
    expect(game.setBuild({ [Material.Lava]: ["ignite"] }).ok).toBe(true);
    game.setDevMaterials(true);
    expect(game.setBuild({ [Material.Lava]: ["ignite"], [Material.Rock]: ["ignite"] }).ok).toBe(false);
  });

  it("fait bouillir l’eau au contact de la lave et solidifie la lave refroidie", () => {
    const game = impact(INITIAL_RADIUS, 20);
    game.balls.length = 0;
    game.material.fill(Material.Rock);
    game["write"](61, 60, Material.Lava, 186);
    game["write"](60, 60, Material.Water, 27);
    for (let i = 0; i < 10; i++) game.step();
    expect(game.material[60 * game.width + 60]).toBe(Material.Steam);
    expect(game.material[60 * game.width + 61]).toBe(Material.Rock);
    expect(Array.from(game.frame().impacts)).toEqual([60.5, 60.5, Material.Steam]);
  });

  it("applique la gravité dans le sens initial du tir après l’inversion de la vitesse", () => {
    const game = impact(INITIAL_RADIUS, 20);
    const ball = game.balls[0]!;
    Object.assign(ball, { x: 60, y: 60, launchX: 0, launchY: -1, vx: 0, vy: .50 });
    game["applyAction"](ball, "gravity");
    game.step();
    expect(ball.vy).toBeCloseTo(.48);
    expect(game.frame().balls[3]! & BallEffect.Gravity).toBeTruthy();
  });

  it("limite l’attraction magnétique cumulée et conserve le mouvement tangentiel", () => {
    const game = impact(INITIAL_RADIUS, 20);
    const target = game.balls[0]!;
    Object.assign(target, { x: 60, y: 60, vx: 0, vy: .38 });
    for (let i = 0; i < 12; i++) {
      game["spawn"](74, 60, 0, .38);
      game.balls.at(-1)!.magnet = 120;
    }
    game["magnetism"]();
    expect(target.vx).toBeGreaterThan(0);
    expect(target.vx).toBeLessThanOrEqual(.003001);
    expect(Math.hypot(target.vx, target.vy)).toBeCloseTo(.38, 7);
  });

  it("réfléchit les quatre diagonales de façon symétrique sur des coins de roche", () => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const game = impact(INITIAL_RADIUS, 20);
      game.material.fill(Material.Air);
      const cell = (sy > 0 ? 66 : 61) * game.width + (sx > 0 ? 66 : 61);
      game.material[cell] = Material.Rock;
      game.integrity[cell] = materials[Material.Rock].hits;
      const ball = game.balls[0]!;
      Object.assign(ball, { x: 64 + sx * .5, y: 64 + sy * .5, vx: sx, vy: sy });
      game.step();
      expect(sx * (ball.x - 64)).toBeCloseTo(1.5);
      expect(sy * (ball.y - 64)).toBeCloseTo(1.5);
      game.step();
      expect(sx * ball.vx).toBeCloseTo(-.91);
      expect(sy * ball.vy).toBeCloseTo(-.91);
      expect(game.integrity[cell]).toBe(materials[Material.Rock].hits);
    }
  });

  it("augmente le tarif par tir et refuse un renforcement en vol non financé", () => {
    const game = impact(INITIAL_RADIUS, 20);
    game.total = passiveThresholds.power;
    game.balls.length = 0;
    const shot = { x: 64, y: 64, dx: 30, dy: 0 };
    expect(game.launchPrice()).toBe(SHOT_COST);
    expect(game.launch(shot)).toBe(true);
    expect(game.launchPrice()).toBe(shotCost({}, initialLineage, 1));
    for (let i = 0; i < 9; i++) game.step();
    expect(game.launch(shot)).toBe(true);
    expect(game.currency).toBe(STARTING_CURRENCY - SHOT_COST - shotCost({}, initialLineage, 1));
    game["touch"](Material.Rock);
    const build = { [Material.Rock]: ["accelerate" as const] };
    game.currency = 1;
    expect(game.setBuild(build).ok).toBe(false);
    expect(game.configuration().build).toEqual({});
    game.currency = 9;
    expect(game.setBuild(build)).toEqual({ ok: true, charge: 4 });
    expect(game.setLineage({ ...initialLineage, power: 1 })).toEqual({ ok: true, charge: 4 });
    expect(game.currency).toBe(1);
    expect(game.launchPrice()).toBe(24);
    expect(shotBreakdown(build, game.configuration().lineage, 2)).toEqual({ base: 8, upgrades: 4, escalation: 12, total: 24 });
    game.setBuild({});
    expect(game.setBuild(build)).toEqual({ ok: true, charge: 0 });
  });

  it("compte les tirs acceptés et conserve leur tarif au plateau suivant", () => {
    const game = new Simulation(TILE * 2, TILE * 2);
    game.load(42);
    const shot = { x: 64, y: 64, dx: 30, dy: 0 };
    expect(game.launch({ ...shot, dx: 0 })).toBe(false);
    expect(game.launchPrice()).toBe(SHOT_COST);
    expect(game.launch(shot)).toBe(true);
    expect(game.launch(shot)).toBe(false);
    game["spawn"](64, 64, 1, 0);
    expect(game.stats()).toMatchObject({ shotsFired: 1, balls: 2, shotCost: shotCost({}, initialLineage, 1) });
    game.destroyed = game.target;
    expect(game.advance()).toBe(true);
    expect(game.stats()).toMatchObject({ shotsFired: 1, balls: 0, shotCost: shotCost({}, initialLineage, 1) });
    const legacy = game.snapshot();
    delete legacy.shotsFired;
    game.restore(legacy);
    expect(game.stats()).toMatchObject({ shotsFired: 0, shotCost: SHOT_COST });
  });

  it("facture le build équipé et remet la partie dans son état sauvegardé", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    game.total = actions.ignite.unlock;
    const build = { [Material.Rock]: ["ignite", "freeze"] as const };
    const configured = { [Material.Rock]: [...build[Material.Rock]] };
    const lineage = { ...initialLineage, speed: 1 };
    game["touch"](Material.Rock);
    game["earn"]("ignite");
    game["earn"]("freeze");
    game.setBuild(configured);
    game.setLineage(lineage);
    const expected = shotCost(configured, lineage);
    expect(expected).toBeGreaterThan(SHOT_COST);
    expect(game.launch({ x: 128, y: 128, dx: 30, dy: 0 })).toBe(true);
    game.step();
    const snapshot = game.snapshot();
    const resumed = new Simulation(TILE * 4, TILE * 4);
    resumed.restore(snapshot);
    expect(resumed.snapshot()).toEqual(snapshot);
    expect(resumed.stats()).toMatchObject({ currency: STARTING_CURRENCY - expected, shotCost: shotCost(configured, lineage, 1) });
    game.step();
    expect(game.balls[0]!.x).not.toBe(snapshot.balls[0]!.x);
    resumed.step();
    expect(resumed.snapshot()).toEqual(game.snapshot());
  });

  it("applique Grossir une fois au lancement et restaure les anciennes chaînes", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    game.total = 8000;
    game.setLineage({ ...initialLineage, diameter: 1 });
    game.setLineage({ ...initialLineage, diameter: 2 });
    expect(game.configuration().lineage.diameter).toBe(1);
    expect(game.launch({ x: 128, y: 128, dx: 30, dy: 0 })).toBe(true);
    expect(game.balls[0]!.r).toBeCloseTo(INITIAL_RADIUS + 0.48);
    const legacy = game.snapshot();
    delete legacy.touched;
    delete legacy.earned;
    delete legacy.legacyActions;
    legacy.build[Material.Rock] = ["ignite", "grow", "split"];
    legacy.lineage.diameter = 2;
    game.restore(legacy);
    expect(game.configuration().build[Material.Rock]).toEqual(["ignite", "split"]);
    expect(game.configuration().lineage.diameter).toBe(2);
    expect(game.balls[0]!.r).toBeCloseTo(INITIAL_RADIUS + 0.48);
  });

  it("inflige les mêmes dégâts à chaque diamètre, avec ou sans choc chargé", () => {
    const damageAtImpact = (radius: number, shock: boolean) => {
      const game = new Simulation(TILE, TILE);
      game.paintSample(32, 29, 4, 7, Material.Rock, { heat: 30, grade: 2 });
      game.addSampleBall(32 - radius - .35, 32.5, .6, 0, shock ? ["shock"] : [], radius);
      game.step();
      return game.integrity;
    };
    const target = 32 * TILE + 32;
    const neighbor = target + TILE;
    const normal = damageAtImpact(INITIAL_RADIUS, false);
    const charged = damageAtImpact(INITIAL_RADIUS, true);
    expect(damageAtImpact(INITIAL_RADIUS + .48, false)).toEqual(normal);
    expect(damageAtImpact(INITIAL_RADIUS + .48, true)).toEqual(charged);
    expect(normal[target]).toBe(5);
    expect(normal[neighbor]).toBe(6);
    expect(charged[neighbor]).toBeLessThan(6);
  });

  it("convertit le gaz d’une ancienne partie, y compris les contacts et les chaînes", () => {
    const game = new Simulation(TILE, TILE);
    game.addSampleBall(20, 30, .45, 0, []);
    const save = game.snapshot();
    const cell = 30 * TILE + 20;
    const oldGas = 9;
    save.material[cell] = oldGas;
    save.temperature[cell] = 38;
    save.touched = [oldGas, Material.Steam];
    save.build = { [oldGas]: ["ignite"], [Material.Steam]: ["freeze"] };
    save.legacyActions = ["ignite", "freeze"];
    save.balls[0]!.medium = oldGas;
    save.pending = [];

    game.restore(save);

    expect(game.material[cell]).toBe(Material.Steam);
    expect(game.temperature[cell]).toBe(materials[Material.Steam].heat);
    expect(game.stats().touched).toEqual([Material.Steam]);
    expect(game.balls[0]!.medium).toBe(Material.Steam);
    expect(game.configuration().build).toEqual({ [Material.Steam]: ["freeze", "ignite"] });
    expect(game.snapshot().pending).toEqual([0]);
    expect(save.material[cell]).toBe(oldGas);
  });

  it("débloque chaque passif thermique après son prérequis, avec des effets distincts", () => {
    const game = new Simulation(TILE, TILE);
    game.total = 9000;
    expect(game.setLineage({ ...initialLineage, conduction: 1 }).ok).toBe(false);
    expect(game.setLineage({ ...initialLineage, thermalMass: 1 }).ok).toBe(false);
    expect(game.setLineage({ ...initialLineage, diameter: 1 }).ok).toBe(true);
    expect(game.setLineage({ ...initialLineage, diameter: 1, thermalMass: 1 }).ok).toBe(true);
    game.addSampleBall(23, 24, .45, 0, []);
    const ball = game.balls[0]!;
    const sampleContact = () => {
      game.paintSample(24, 24, 1, 1, Material.Rock);
      ball.heat = 120;
      game["thermalContact"](ball, 24, 24, Material.Rock);
      return { ball: ball.heat, rock: game.temperature[24 * TILE + 24]! };
    };
    const retained = sampleContact();
    expect(game.setLineage({ ...initialLineage, diameter: 1, thermalMass: 1, conduction: 1 }).ok).toBe(true);
    expect(sampleContact().rock).toBeGreaterThan(retained.rock);
    expect(game.setLineage({ ...initialLineage, diameter: 1 }).ok).toBe(true);
    const base = sampleContact();
    expect(base.rock).toBe(retained.rock);
    expect(retained.ball).toBeGreaterThan(base.ball);
  });

  it("génère des veines de roche de trois résistances et les conserve après relecture", () => {
    const game = new Simulation(TILE * 8, TILE * 8);
    game.load(42);
    game.setFogDisabled(true);
    const positions = new Map<number, [number, number]>();
    for (let i = 0; i < game.material.length && positions.size < 3; i++) {
      if (game.material[i] === Material.Rock) positions.set(game.integrity[i]!, [i % game.width, Math.floor(i / game.width)]);
    }
    expect([...positions.keys()].sort((a, b) => a - b)).toEqual(rockGrades.map(grade => grade.hits));
    const [x, y] = positions.get(6)!;
    game["chip"](x, y, 0, 3, false);
    expect(game.inspect(x, y)).toMatchObject({ material: Material.Rock, rockGrade: 2, hits: 3, maxHits: 6 });
    const restored = new Simulation(game.width, game.height);
    restored.restore(game.snapshot());
    restored.setFogDisabled(true);
    expect(restored.inspect(x, y)).toMatchObject({ rockGrade: 2, hits: 3, maxHits: 6 });
  });

  it("entoure la cavité de roche à un coup sur chaque plateau généré", () => {
    const game = new Simulation(TILE * 2, TILE * 2);
    for (const [seed, level] of [[15, 1], [92, 2], [3007, 3]] as const) {
      game.load(seed, level);
      for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) {
        const distance = Math.hypot(x, y);
        if (distance < 4 || distance > START_ROCK_RADIUS) continue;
        const index = (TILE + y) * game.width + TILE + x;
        expect(game.material[index]).toBe(Material.Rock);
        expect(game.integrity[index]).toBe(1);
      }
    }
  });

  it("migre les anciennes résistances de roche en conservant les dégâts relatifs", () => {
    const game = new Simulation(TILE * 2, TILE * 2);
    game.load(42);
    const save = game.snapshot();
    delete save.rockRules;
    const index = TILE * game.width + TILE + 5;
    const byte = index >>> 2;
    const shift = (index & 3) * 2;
    save.rockDensity![byte] = (save.rockDensity![byte]! & ~(3 << shift)) | (2 << shift);
    save.integrity[index] = 4;
    game.restore(save);
    expect(game.inspect(TILE + 5, TILE)).toMatchObject({ material: Material.Rock, rockGrade: 1, hits: 2, maxHits: 3 });
  });

  it("permet d’examiner le terrain en mode dev sans découvrir ni autoriser le tir", () => {
    const game = new Simulation(TILE * 4, TILE * 4);
    game.load(42);
    const index = 20 * game.width + 20;
    game.material[index] = Material.Water;
    expect(game.inspect(20, 20).material).toBeNull();
    game.setFogDisabled(true);
    expect(game.inspect(20, 20)).toMatchObject({ material: Material.Water, available: false });
    game.setFogDisabled(false);
    expect(game.inspect(20, 20).material).toBeNull();
  });

  it("fait rebondir les billes entre elles quand les collisions sont activées", () => {
    const game = new Simulation(TILE, TILE);
    game.addSampleBall(20, 20, 5, 0, [], .2);
    game.addSampleBall(23, 20, -5, 0, [], .2);
    game.setGameSettings({ ballCollisions: true });
    game.step();
    const [left, right] = game.balls;
    expect(left!.vx).toBeLessThan(0);
    expect(right!.vx).toBeGreaterThan(0);
    expect(right!.x - left!.x).toBeCloseTo(.4, 4);
  });

  it("laisse les billes se traverser quand les collisions sont désactivées", () => {
    const game = new Simulation(TILE, TILE);
    game.addSampleBall(20, 20, 5, 0, [], .2);
    game.addSampleBall(23, 20, -5, 0, [], .2);
    game.setGameSettings({ ballCollisions: false });
    game.step();
    const [first, second] = game.balls;
    expect(first!.vx).toBe(5);
    expect(second!.vx).toBe(-5);
    expect(first!.x).toBeGreaterThan(second!.x);
  });
});
