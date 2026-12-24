import { describe, expect, it } from "vitest";
import { HEART_CAVITY_RADIUS, HEART_DIAMETER, HEART_HITS, HEART_REBUILD_MAX_RADIUS, Material, SURFACE_HEIGHT, SURFACE_VENT_INTERVAL, TILE, actions, heartRebuildRadius, initialLineage, minimumHeartDistance, passiveThresholds, shotCost } from "./rules.js";
import type { CampaignSnapshot } from "./simulation.js";
import { Simulation } from "./simulation.js";

const launch = { x: 256.5, y: 256.5, dx: 30, dy: 13 };

describe("progression libre", () => {
  it("essaie des spécialisations sur les billes en vol et les nouveaux tirs, puis reprend la partie d’origine", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    expect(world.launch(launch)).toBe(true);
    const checkpoint = world.snapshot();
    world.setDevSpecialties({ laser: ["orbit", "fan"], vortex: ["range"] });
    expect(world.launchPrice()).toBe(0);
    expect(world.balls[0]).toMatchObject({ laserActive: true, laserUpgrades: ["orbit", "fan"], vortexUpgrades: ["range"] });
    for (let tick = 0; tick < 10; tick++) world.step();
    expect(world.launch(launch)).toBe(true);
    expect(world.balls.at(-1)).toMatchObject({ laserActive: true, laserUpgrades: ["orbit", "fan"], vortexUpgrades: ["range"] });
    world.setDevSpecialties();
    world.restore(checkpoint);
    expect(world.snapshot().balls).toEqual(checkpoint.balls);
    expect(world.stats()).toMatchObject({ currency: checkpoint.currency, powers: {} });
    expect(world.launchPrice()).toBeGreaterThan(0);
  });

  it("redistribue les anciennes grappes et conserve les dépôts espacés à la sauvegarde", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const save = world.snapshot();
    const deposits = save.deposits!;
    expect(deposits.length).toBeGreaterThan(30);
    const occupied = new Set(deposits);
    for (const index of deposits) {
      for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
        if (dx || dy) expect(occupied.has(index + dy * world.width + dx)).toBe(false);
      }
    }
    const start = 260 * world.width + 253;
    const legacy = { ...save, deposits: [start, start + 1, start + 2], nuggets: 5, nuggetRules: 2 as const };
    world.restore(legacy);
    const migrated = world.snapshot();
    expect(migrated.deposits).toHaveLength(3);
    expect(migrated.deposits).not.toEqual(legacy.deposits);
    expect(migrated.nuggets).toBe(5);
    world.restore(migrated);
    expect(world.snapshot().deposits).toEqual(migrated.deposits);
    world.load(43);
    expect(world.snapshot().deposits).not.toEqual(deposits);
  });

  it("donne accès au premier effet et au premier passif par la démolition seule", () => {
    const world = new Simulation(1024, 1024);
    world.load(42);
    expect(world.stats()).toMatchObject({ descentReady: false, arrivalShot: false });
    expect(world.launch({ ...launch, x: 512.5, y: 512.5 })).toBe(true);
    for (let tick = 0; tick < 6000 && world.total < passiveThresholds.diameter; tick++) world.step();
    expect(world.total).toBeGreaterThanOrEqual(passiveThresholds.diameter);
    expect(world.total).toBeGreaterThanOrEqual(actions.accelerate.unlock);
    expect(world.setBuild({ [Material.Rock]: ["accelerate"] }).ok).toBe(true);
    expect(world.setLineage({ ...initialLineage, diameter: 1 }).ok).toBe(true);
    expect(world.stats().level).toBe(1);
  });

  it("débloque la descente avec le cœur et sauvegarde le tir offert sans remettre le tarif à zéro", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const heart = world.snapshot().heart!;
    const x = heart.index % world.width;
    const y = Math.floor(heart.index / world.width);
    expect(Math.hypot(x - world.width / 2, y - world.height / 2)).toBeGreaterThanOrEqual(minimumHeartDistance(world.width, world.height));
    expect(world.stats()).toMatchObject({ heart: "buried" });
    expect(world.inspect(x, y).material).toBeNull();
    expect(world.stats().devHeart).toBeUndefined();
    world.setFogDisabled(true);
    expect(world.stats()).toMatchObject({ heart: "buried", devHeart: { x: x + .5, y: y + .5 } });
    const edge = x + Math.floor(HEART_DIAMETER / 2);
    expect(world.inspect(edge, y)).toMatchObject({ heart: true, hits: HEART_HITS });
    expect(world.inspect(edge + 1, y).material).toBeNull();
    world.setFogDisabled(false);
    expect(world.launch(launch)).toBe(true);
    world.destroyed = world.total = 800;
    expect(world.advance()).toBe(false);
    world["chip"](x, y, 3, HEART_HITS - 1, false);
    expect(world.advance()).toBe(false);
    world["chip"](edge, y, 0, 1, false);
    expect(world.stats()).toMatchObject({ level: 1, heart: "extracted", descentReady: true, shotsFired: 1, nuggets: 6 });
    expect(world.material[y * world.width + edge]).toBe(Material.Air);
    const extractionTotal = world.total;
    const escaped = new Simulation(512, 512);
    escaped.restore(world.snapshot());
    expect(escaped.stats().heart).toBe("extracted");
    const currency = world.currency;
    expect(world.advance()).toBe(true);
    expect(world.snapshot().level).toBe(2);
    const resumed = new Simulation(512, 512);
    resumed.restore(world.snapshot());
    expect(resumed.stats()).toMatchObject({ total: extractionTotal, currency, shotsFired: 1, arrivalShot: true, shotCost: 0 });
    expect(resumed.launch(launch)).toBe(true);
    expect(resumed.stats()).toMatchObject({ currency, shotsFired: 2, arrivalShot: false, shotCost: shotCost({}, initialLineage, 2) });
  });

  it("referme vite les brèches autour du cœur, sans dupliquer les récompenses", () => {
    const world = new Simulation(1024, 512);
    world.load(42);
    const heart = world.snapshot().heart!;
    const x = heart.index % world.width;
    const y = Math.floor(heart.index / world.width);
    const wall = HEART_CAVITY_RADIUS + 1;
    const left = heart.index - wall;
    const right = heart.index + wall;
    const direction = x >= world.width / 2 ? -1 : 1;
    const distantX = x + direction * (HEART_REBUILD_MAX_RADIUS + 2);
    const reach = heartRebuildRadius(direction === 1 ? 0 : Math.PI, 42);
    const innerX = x + direction * Math.floor(reach * .65);
    const fringeX = x + direction * Math.floor(reach * .9);
    expect(distantX).toBeGreaterThanOrEqual(0);
    expect(distantX).toBeLessThan(world.width);
    world.paintSample(x - wall - 1, y, 2, 1, Material.Rock, { grade: 1, heat: 30 });
    world.paintSample(x + wall, y, 2, 1, Material.Rock, { grade: 1, heat: 30 });
    world.paintSample(distantX, y, 1, 1, Material.Rock, { grade: 0, heat: 30 });
    world["chip"](distantX, y, 0, 1, false);
    expect(world.material[y * world.width + distantX]).toBe(Material.Air);
    world["chip"](x - wall, y, 0, 12, false);
    for (const point of [innerX, fringeX]) {
      world.paintSample(point, y, 2, 1, Material.Rock, { grade: 0, heat: 30 });
      world["chip"](point, y, 0, 1, false);
    }
    expect(world.material[left]).toBe(Material.Air);
    const saved = world.snapshot();
    const resumed = new Simulation(world.width, world.height);
    resumed.restore(saved);
    for (let tick = 0; tick < 32; tick++) resumed.step();
    resumed.setFogDisabled(true);
    expect(resumed.inspect(x - wall, y)).toMatchObject({ material: Material.Rock, hits: 6 });
    expect(resumed.inspect(innerX, y)).toMatchObject({ material: Material.Rock, hits: 6 });
    expect(resumed.inspect(fringeX, y)).toMatchObject({ material: Material.Elastic, hits: 4 });
    expect(resumed.total).toBe(saved.total);
    resumed["chip"](x - wall, y, 0, 6, false);
    expect(resumed.total).toBe(saved.total);
    resumed["chip"](x + wall, y, 0, 12, false);
    resumed["chip"](x, y, 0, HEART_HITS, false);
    for (let tick = 0; tick < 32; tick++) resumed.step();
    expect(resumed.material[left]).toBe(Material.Air);
    expect(resumed.material[right]).toBe(Material.Air);
    expect(resumed.material[y * resumed.width + distantX]).toBe(Material.Air);
  });

  it("reconstruit une ancienne poche sans impact et reprend après une destruction par le venin", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const { index } = world.snapshot().heart!;
    const x = index % world.width - 19;
    const y = Math.floor(index / world.width);
    const cell = y * world.width + x;
    world.paintSample(x - 1, y - 1, 3, 3, Material.Air);
    const before = world.total;
    expect(world.material[cell]).toBe(Material.Air);
    for (let tick = 0; tick < 650 && world.material[cell] === Material.Air; tick++) world.step();
    expect(world.material[cell]).toBe(Material.Rock);
    expect(world.total).toBe(before);
    world["scheduleCorrosion"](cell, 0, 6, 1);
    world.step();
    expect(world.material[cell]).toBe(Material.Air);
    for (let tick = 0; tick < 50; tick++) world.step();
    expect(world.material[cell]).toBe(Material.Rock);
    expect(world.total).toBe(before);
  });

  it("agrandit un cœur d’une ancienne sauvegarde tout en conservant ses dégâts", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const save = world.snapshot();
    const index = save.heart!.index;
    delete save.heart!.shape;
    delete save.heart!.maxHits;
    save.integrity[index] = 9;
    const restored = new Simulation(512, 512);
    restored.restore(save);
    restored.setFogDisabled(true);
    const x = index % restored.width;
    const y = Math.floor(index / restored.width);
    expect(restored.inspect(x + Math.floor(HEART_DIAMETER / 2), y)).toMatchObject({ heart: true, hits: HEART_HITS / 2 });
    expect(restored.stats().total).toBe(save.total);
    expect(restored.snapshot().heart?.shape).toBe(1);
  });

  it("cède rapidement aux lasers quand le cœur est directement accessible", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const { index } = world.snapshot().heart!;
    const x = index % world.width;
    const y = Math.floor(index / world.width);
    const hit = (side: number) => world["traceLaserRay"](x + .5 + side * 8, y + .5, -side, 0, 6, 9, 50, "split");
    expect(hit(1).hits).toBe(1);
    expect(hit(-1).hits).toBe(1);
    expect(world.integrity[index]).toBe(HEART_HITS - 2);
    expect(world.stats()).toMatchObject({ heart: "buried", descentReady: false });
    for (let hitCount = 2; hitCount < HEART_HITS; hitCount++) expect(hit(1).hits).toBe(1);
    expect(world.stats()).toMatchObject({ heart: "extracted", descentReady: true });
  });

  it("évacue la vapeur qui atteint le ciel et conserve une poche sous une paroi intacte", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const sky = 7;
    expect(world.material[sky]).toBe(Material.Air);
    expect(world.inspect(sky, 0).available).toBe(false);
    world.paintSample(sky, 5, 1, 1, Material.Steam);
    const pocketX = 44;
    const pocketY = SURFACE_HEIGHT + 77;
    world.paintSample(pocketX - 2, pocketY - 2, 5, 5, Material.Rock, { grade: 1, heat: 120 });
    world.paintSample(pocketX, pocketY, 1, 1, Material.Steam);
    for (let tick = 0; tick < 36; tick++) world.step();
    expect(world.material.filter(material => material === Material.Steam)).toHaveLength(1);
    expect(world.material[pocketY * world.width + pocketX]).toBe(Material.Steam);
  });

  it("garde le sol fermé aux billes et à la destruction, et espace la fuite de vapeur", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const x = 64;
    const y = world["ground"][x]!;
    const index = y * world.width + x;
    world.setFogDisabled(true);
    expect(world.inspect(x, y)).toMatchObject({ material: Material.Rock, sealed: true, available: false });
    expect(world.objective[index]).toBe(0);
    expect(world.launch({ x: x + .5, y: y - 2, dx: 0, dy: 20 })).toBe(false);
    world["chip"](x, y, 4, 100, true);
    expect(world.material[index]).toBe(Material.Rock);
    world.addSampleBall(x + .5, y + 2.5, 0, -5, []);
    world.step();
    expect(world.balls[0]!.y - world.balls[0]!.r).toBeGreaterThanOrEqual(y + 1);
    expect(world.balls[0]!.vy).toBeGreaterThan(0);
    world.paintSample(x - 1, y + 1, 1, 3, Material.Rock);
    world.paintSample(x + 1, y + 1, 1, 3, Material.Rock);
    world.paintSample(x, y + 3, 1, 1, Material.Rock);
    world.paintSample(x, y + 1, 1, 2, Material.Steam);
    let escapedAt = 0;
    for (let tick = 0; tick < SURFACE_VENT_INTERVAL && !escapedAt; tick++) {
      world.step();
      if (world.material[index - world.width] === Material.Steam) escapedAt = world.stats().ticks;
    }
    expect(escapedAt).toBeGreaterThan(0);
    for (let tick = 0; tick < SURFACE_VENT_INTERVAL - 1; tick++) world.step();
    expect(world.material[index + world.width]).toBe(Material.Steam);
    world.step();
    expect(world.material[index - world.width]).toBe(Material.Steam);
    const save = world.snapshot();
    save.material[index] = Material.Air;
    save.balls[0]!.y = 5;
    world.restore(save);
    expect(world.inspect(x, y)).toMatchObject({ material: Material.Rock, sealed: true });
    expect(world.balls[0]!.y - world.balls[0]!.r).toBeGreaterThan(y + 1);
  });

  it("conserve les associations connues et récupère les passifs sans matière", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const save = world.snapshot();
    const legacy = {
      ...save, total: 25, currency: 127,
      build: { [Material.Rock]: ["ricochet", "accelerate"] } satisfies CampaignSnapshot["build"], touched: [Material.Rock as const],
      fieldActions: ["ricochet" as const], powers: { laser: { rank: 2, equipped: true } },
    };
    const resumed = new Simulation(512, 512);
    resumed.restore(legacy);
    expect(resumed.configuration().build).toEqual(legacy.build);
    expect(resumed.stats()).toMatchObject({ total: 25, currency: 127, powers: { ricochet: { rank: 1, equipped: true } } });
    expect(resumed.snapshot().material).toEqual(save.material);
    expect(resumed.stats().nuggetOffers).toContainEqual({ id: "laser" });
    expect(resumed.redeemNugget("laser", Material.Rock).ok).toBe(true);
    expect(resumed.stats().powers.laser?.rank).toBe(2);
  });

  it("propose au plus trois cartes et applique un passif sans ajouter de matière", () => {
    const world = new Simulation(TILE, TILE);
    world.restore({ ...world.snapshot(), seed: 13, total: 0, nuggets: 8, touched: [Material.Rock] });
    expect(world.openDraft().ok).toBe(true);
    expect(world.stats()).toMatchObject({ passiveOffer: "diameter" });
    expect(world.stats().nuggetOffers).toHaveLength(2);
    expect(world.redeemPassive("conduction").ok).toBe(false);
    expect(world.redeemPassive("diameter").ok).toBe(true);
    expect(world.configuration()).toMatchObject({ build: {}, lineage: { diameter: 1 } });
    expect(world.stats().nuggets).toBe(0);
    expect(world.stats().draft).toMatchObject({ opened: false, price: 10 });
  });

  it("ouvre le tirage dès que le nombre de pépites suffit et sauvegarde les cartes déjà payées", () => {
    const world = new Simulation(TILE, TILE);
    const start = { ...world.snapshot(), nuggets: 7, total: 0, ticks: 0, touched: [Material.Rock] } satisfies CampaignSnapshot;
    world.restore(start);
    expect(world.stats().nuggetOffers).toHaveLength(0);
    expect(world.openDraft().ok).toBe(false);
    world.restore({ ...start, nuggets: 8 });
    expect(world.openDraft().ok).toBe(true);
    const before = world.stats().nuggetOffers;
    const draw = world.stats().draftCards;
    const drought = world.snapshot().draftDrought;
    world.restore(world.snapshot());
    expect(world.stats()).toMatchObject({ nuggets: 0, nuggetOffers: before, draft: { opened: true } });
    expect(world.stats().draftCards).toEqual(draw);
    expect(world.snapshot().draftDrought).toEqual(drought);
    expect(world.openDraft().ok).toBe(false);
    expect(world.redeemNugget(before[0]!.id, Material.Rock, before[0]!.upgrade).ok).toBe(true);
    expect(world.stats()).toMatchObject({ nuggets: 0, draft: { opened: false, price: 10 } });
  });

  it("préserve le passif d’un ancien tirage déjà payé", () => {
    const world = new Simulation(TILE, TILE);
    const old = world.snapshot();
    delete old.draftRules;
    world.restore({ ...old, total: 400, draftTicket: true, touched: [Material.Rock] });
    expect(world.stats().passiveOffer).toBe("diameter");
    const sameTicket = world.snapshot();
    world.restore(sameTicket);
    expect(world.stats().passiveOffer).toBe("diameter");
    expect(world.redeemPassive("diameter").ok).toBe(true);
    expect(world.snapshot().legacyPaidDraft).toBeUndefined();
  });

  it("autorise uniquement le réordonnancement à l’intérieur d’une matière, même après reprise", () => {
    const world = new Simulation(TILE, TILE);
    world.restore({ ...world.snapshot(), build: { [Material.Rock]: ["arc", "laser"], [Material.Ice]: ["freeze"] } });
    expect(world.reorderBuild({ [Material.Rock]: ["laser", "arc"], [Material.Ice]: ["freeze"] }).ok).toBe(true);
    const resumed = new Simulation(TILE, TILE);
    resumed.restore(world.snapshot());
    const before = resumed.configuration().build;
    expect(resumed.reorderBuild({ [Material.Rock]: ["laser", "laser"], [Material.Ice]: ["freeze"] }).ok).toBe(false);
    expect(resumed.reorderBuild({ [Material.Rock]: ["laser"], [Material.Ice]: ["freeze", "arc"] }).ok).toBe(false);
    expect(resumed.configuration().build).toEqual(before);
  });
});
