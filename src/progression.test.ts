import { describe, expect, it } from "vitest";
import { HEART_CAVITY_RADIUS, HEART_DIAMETER, HEART_HITS, HEART_REBUILD_MAX_RADIUS, Material, SURFACE_HEIGHT, TILE, actions, initialLineage, minimumHeartDistance, passiveThresholds, shotCost } from "./rules.js";
import type { CampaignSnapshot } from "./simulation.js";
import { Simulation } from "./simulation.js";

const launch = { x: 256.5, y: 256.5, dx: 30, dy: 13 };

describe("progression libre", () => {
  it("donne accès au premier effet et au premier passif par la démolition seule", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    expect(world.stats()).toMatchObject({ descentReady: false, arrivalShot: false });
    expect(world.launch(launch)).toBe(true);
    for (let tick = 0; tick < 2400 && world.total < passiveThresholds.diameter; tick++) world.step();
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
    const world = new Simulation(512, 512);
    world.load(42);
    const heart = world.snapshot().heart!;
    const x = heart.index % world.width;
    const y = Math.floor(heart.index / world.width);
    const wall = HEART_CAVITY_RADIUS + 1;
    const left = heart.index - wall;
    const right = heart.index + wall;
    const distantX = x >= HEART_REBUILD_MAX_RADIUS + 2
      ? x - HEART_REBUILD_MAX_RADIUS - 2
      : x + HEART_REBUILD_MAX_RADIUS + 2;
    expect(distantX).toBeGreaterThanOrEqual(0);
    expect(distantX).toBeLessThan(world.width);
    world.paintSample(x - wall - 1, y, 2, 1, Material.Rock, { grade: 1, heat: 30 });
    world.paintSample(x + wall, y, 2, 1, Material.Rock, { grade: 1, heat: 30 });
    world.paintSample(distantX, y, 1, 1, Material.Rock, { grade: 0, heat: 30 });
    world["chip"](distantX, y, 0, 1, false);
    expect(world.material[y * world.width + distantX]).toBe(Material.Air);
    world["chip"](x - wall, y, 0, 12, false);
    expect(world.material[left]).toBe(Material.Air);
    const saved = world.snapshot();
    const resumed = new Simulation(512, 512);
    resumed.restore(saved);
    for (let tick = 0; tick < 32; tick++) resumed.step();
    expect(resumed.inspect(x - wall, y)).toMatchObject({ material: Material.Rock, hits: 6 });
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

  it("agrandit un cœur d’une ancienne sauvegarde tout en conservant ses dégâts", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const save = world.snapshot();
    const index = save.heart!.index;
    delete save.heart!.shape;
    save.integrity[index] = 9;
    const restored = new Simulation(512, 512);
    restored.restore(save);
    restored.setFogDisabled(true);
    const x = index % restored.width;
    const y = Math.floor(index / restored.width);
    expect(restored.inspect(x + Math.floor(HEART_DIAMETER / 2), y)).toMatchObject({ heart: true, hits: 9 });
    expect(restored.stats().total).toBe(save.total);
    expect(restored.snapshot().heart?.shape).toBe(1);
  });

  it("évacue la vapeur qui atteint le ciel et conserve une poche sous une paroi intacte", () => {
    const world = new Simulation(512, 512);
    world.load(42);
    const sky = 7;
    expect(world.material[sky]).toBe(Material.Air);
    expect(world.inspect(sky, 0).available).toBe(true);
    world.paintSample(sky, 5, 1, 1, Material.Steam);
    const pocketX = 44;
    const pocketY = SURFACE_HEIGHT + 77;
    world.paintSample(pocketX - 2, pocketY - 2, 5, 5, Material.Rock, { grade: 1, heat: 120 });
    world.paintSample(pocketX, pocketY, 1, 1, Material.Steam);
    for (let tick = 0; tick < 36; tick++) world.step();
    expect(world.material.filter(material => material === Material.Steam)).toHaveLength(1);
    expect(world.material[pocketY * world.width + pocketX]).toBe(Material.Steam);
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
    world.restore({ ...world.snapshot(), seed: 1, total: 0, nuggets: 8, touched: [Material.Rock] });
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
    world.restore(world.snapshot());
    expect(world.stats()).toMatchObject({ nuggets: 0, nuggetOffers: before, draft: { opened: true } });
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
