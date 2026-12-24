import { describe, expect, it } from "vitest";
import { BALL_FRAME_STRIDE, BEAM_FRAME_STRIDE, BallEffect, Material, NUGGET_IMPACT, ReactionFlash, TILE, arcProfile, initialLineage, isPower, isRareDiscovery, liveBoostPrice } from "./rules.js";
import { nuggetDraft, rollDiscoveryCards } from "./nuggets.js";
import type { DraftCard } from "./rules.js";
import { Simulation } from "./simulation.js";

describe("pépites et réactions", () => {
  it("tire la rareté de chaque carte et garantit seulement les niveaux en retard", () => {
    const candidates: DraftCard[] = [
      { id: "ignite", rarity: "common" }, { id: "freeze", rarity: "common" }, { id: "accelerate", rarity: "common" },
      { id: "poison", rarity: "rare" }, { id: "arc", rarity: "rare" }, { id: "magnet", rarity: "rare" },
      { id: "vortex", rarity: "legendary" }, { id: "laser", rarity: "legendary" },
    ];
    const counts = { common: 0, rare: 0, legendary: 0 };
    let multipleRares = 0;
    for (let seed = 0; seed < 2048; seed++) {
      const { cards } = rollDiscoveryCards(seed, 0, candidates, {});
      for (const card of cards) counts[card.rarity]++;
      if (cards.filter(card => card.rarity === "rare").length > 1) multipleRares++;
    }
    expect(counts.legendary / (2048 * 3)).toBeCloseTo(.05, 2);
    expect(counts.rare / (2048 * 3)).toBeCloseTo(.23, 2);
    expect(multipleRares).toBeGreaterThan(0);
    const both = rollDiscoveryCards(42, 0, candidates, { rare: 5, legendary: 10 });
    expect(both.cards.map(card => card.rarity)).toEqual(expect.arrayContaining(["rare", "legendary"]));
    expect(both.drought).toMatchObject({ rare: 0, legendary: 0 });
    const unavailable = rollDiscoveryCards(42, 0, candidates.filter(card => card.rarity !== "legendary"), { legendary: 10 });
    expect(unavailable.drought.legendary).toBe(10);
  });

  it("conserve l’ancienne distribution pour les tirages déjà payés avec ces règles", () => {
    let rares = 0;
    let lasers = 0;
    for (let seed = 0; seed < 2048; seed++) {
      const draw = nuggetDraft(seed, 0, () => false);
      const rareCount = draw.filter(isRareDiscovery).length;
      expect(rareCount).toBeLessThanOrEqual(1);
      rares += rareCount;
      lasers += Number(draw.includes("laser"));
      expect(nuggetDraft(seed, 0, action => isRareDiscovery(action) && action !== "laser").includes("laser"))
        .toBe(draw.includes("laser"));
    }
    expect(rares / 2048).toBeGreaterThan(.34);
    expect(rares / 2048).toBeLessThan(.42);
    expect(lasers / 2048).toBeGreaterThan(.04);
    expect(lasers / 2048).toBeLessThan(.08);
    expect(nuggetDraft(42, 0, action => action !== "laser")).toEqual(["laser"]);
  });

  it("récolte des filons uniques et conserve leurs pépites, le rang et le tir d’essai", () => {
    const world = new Simulation(512, 512);
    world.load(593427);
    const origin = world.snapshot();
    expect(origin.deposits!.length).toBeGreaterThan(10);
    const index = origin.deposits![0]!;
    const x = index % world.width;
    const y = Math.floor(index / world.width);
    world.setFogDisabled(true);
    expect(world.inspect(x, y).nugget).toBe(true);
    world["chip"](x, y, 0, 6, false);
    world["chip"](x, y, 0, 6, false);
    expect(world.frame().impacts[2]).toBe(NUGGET_IMPACT);
    expect(world.stats()).toMatchObject({ nuggets: 1, currency: 25 });
    const reopened = new Simulation(512, 512);
    reopened.restore(world.snapshot());
    expect(reopened.snapshot().deposits).not.toContain(index);
    expect(reopened.stats().nuggetOffers).toHaveLength(0);
    expect(reopened.openDraft().ok).toBe(false);
    reopened.restore({ ...reopened.snapshot(), nuggets: 8, touched: [Material.Rock] });
    expect(reopened.openDraft().ok).toBe(true);
    const [{ id: action } = {}] = reopened.stats().nuggetOffers;
    expect(reopened.stats().nuggetOffers).toHaveLength(2);
    if (!action || !isPower(action)) throw new Error("Un pouvoir doit être proposé.");
    expect(reopened.redeemNugget(action, Material.Ice).ok).toBe(false);
    expect(reopened.redeemNugget(action, Material.Rock).ok).toBe(true);
    expect(reopened.configuration().build[Material.Rock]).toEqual([action]);
    expect(reopened.launchPrice()).toBe(0);
    expect(reopened.launch({ x: 256.5, y: 256.5, dx: 30, dy: 0 })).toBe(true);
    expect(reopened.currency).toBe(25);
    expect(reopened.stats()).toMatchObject({ nuggets: 0, shotsFired: 1, trialShot: false });
    expect(reopened.launchPrice()).toBeGreaterThanOrEqual(3);
    reopened.restore(reopened.snapshot());
    expect(reopened.stats().powers[action]).toEqual({ rank: 1, equipped: true });
  });

  it("projette le laser plus loin quand l’orage le précède", () => {
    const run = (chain: ("arc" | "laser")[]) => {
      const world = new Simulation(TILE, TILE);
      world.paintSample(24, 21, 8, 1, Material.Rock);
      world.restore({ ...world.snapshot(), build: { [Material.Rock]: chain } });
      world.addSampleBall(21.5, 21.5, .5, 0, []);
      world["applyActions"](world.balls[0]!, Material.Rock);
      expect(world.frame().beams).toHaveLength(BEAM_FRAME_STRIDE);
      return world.material.filter(material => material === Material.Rock).length;
    };
    expect(run(["laser", "arc"])).toBe(5);
    expect(run(["arc", "laser"])).toBe(3);
  });

  it("spécialise le laser lié à la roche dans un tirage déjà payé", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(24, 21, 8, 1, Material.Rock);
    world.addSampleBall(21.5, 21.5, .5, 0, []);
    const save = world.snapshot();
    const campaign = { ...save, seed: 448, nuggets: 0, draftTicket: true, draftRules: 2, touched: [Material.Rock, Material.Ice],
      build: { [Material.Rock]: ["laser"], [Material.Ice]: ["arc", "poison"] }, powers: {
      laser: { rank: 1, equipped: true },
      arc: { rank: 3, equipped: true, baseRank: 1, upgrades: ["tempo", "range"] },
      poison: { rank: 3, equipped: true },
    } } satisfies typeof save;
    save.balls[0]!.paidLiveBoost = liveBoostPrice(campaign.build, initialLineage, campaign.powers);
    world.restore(campaign);
    expect(world.stats().nuggetOffers).toContainEqual({ id: "laser", upgrade: "force" });
    expect(world.redeemNugget("laser", Material.Ice, "force").ok).toBe(false);
    expect(world.redeemNugget("laser", Material.Rock).ok).toBe(false);
    expect(world.redeemNugget("laser", Material.Rock, "tempo").ok).toBe(false);
    expect(world.redeemNugget("laser", Material.Rock, "force")).toEqual({ ok: true, charge: 2 });
    expect(world.stats()).toMatchObject({ nuggets: 0, powers: { laser: { rank: 2, equipped: true, upgrades: ["force"] } } });
    expect(world.redeemNugget("laser", Material.Rock, "range").ok).toBe(false);
    world.step();
    expect(world.frame().beams).toHaveLength(0);
    world["applyActions"](world.balls[0]!, Material.Rock);
    expect(world.material.filter(material => material === Material.Rock)).toHaveLength(3);
    expect(world.frame().beams).toHaveLength(BEAM_FRAME_STRIDE);
  });

  it("offre encore deux spécialisations aux anciens lasers de rang maximal et les sauvegarde", () => {
    const world = new Simulation(TILE, TILE);
    world.restore({ ...world.snapshot(), seed: 1024, nuggets: 20, draftTicket: true, build: { [Material.Rock]: ["laser", "arc", "poison"] }, powers: {
      laser: { rank: 3, equipped: true },
      arc: { rank: 3, equipped: true, baseRank: 1, upgrades: ["tempo", "range"] },
      poison: { rank: 3, equipped: true },
    } });
    expect(world.stats().nuggetOffers.filter(offer => offer.id === "laser")).toEqual([{ id: "laser", upgrade: "fan" }]);
    expect(world.redeemNugget("laser", Material.Rock, "force").ok).toBe(false);
    expect(world.redeemNugget("laser", Material.Rock, "fan").ok).toBe(true);
    expect(world.redeemNugget("laser", Material.Rock, "fan").ok).toBe(false);
    expect(world.stats().draft.price).toBe(10);
    expect(world.openDraft().ok).toBe(true);
    const next = world.stats().nuggetOffers.find(offer => offer.id === "laser");
    expect(next?.upgrade).toBe("orbit");
    expect(world.redeemNugget("laser", Material.Rock, "orbit").ok).toBe(true);
    const resumed = new Simulation(TILE, TILE);
    resumed.restore(world.snapshot());
    expect(resumed.stats()).toMatchObject({ nuggets: 10, powers: { laser: { rank: 3, baseRank: 3, upgrades: ["fan", "orbit"] } } });
    for (const [x, y, w, h] of [[17, 17, 18, 1], [17, 34, 18, 1], [17, 18, 1, 16], [34, 18, 1, 16]] as const) {
      resumed.paintSample(x, y, w, h, Material.Rock, { grade: 2, heat: 30 });
    }
    resumed.addSampleBall(25.5, 25.5, .15, 0, []);
    resumed["applyActions"](resumed.balls[0]!, Material.Rock);
    const { beams } = resumed.frame();
    expect(beams).toHaveLength(3 * BEAM_FRAME_STRIDE);
    expect(beams[2]).toBeGreaterThan(33);
    const vectors = [0, BEAM_FRAME_STRIDE, 2 * BEAM_FRAME_STRIDE].map(offset => {
      const dx = beams[offset + 2]! - beams[offset]!;
      const dy = beams[offset + 3]! - beams[offset + 1]!;
      return [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)] as const;
    });
    for (let i = 0; i < vectors.length; i++) {
      const [x, y] = vectors[i]!;
      const [nextX, nextY] = vectors[(i + 1) % vectors.length]!;
      expect(x * nextX + y * nextY).toBeCloseTo(-.5, 6);
    }
  });

  it("n’allume le laser qu’à portée et l’éteint lorsque sa cible disparaît", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(33, 22, 1, 1, Material.Rock);
    world.addSampleBall(17.5, 22.5, .15, 0, ["laser"]);
    expect(world.frame().beams).toHaveLength(0);
    let seen = false;
    for (let tick = 0; tick < 48; tick++) {
      world.step();
      if (world.frame().beams.length) seen = true;
    }
    expect(seen).toBe(true);
    expect(world.material[22 * TILE + 33]).toBe(Material.Air);
    expect(world.frame().beams).toHaveLength(0);
  });

  it("allume uniquement la branche de Multiplication qui trouve une cible", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(15, 30, 2, 5, Material.Rock, { grade: 2, heat: 30 });
    world.addSampleBall(20.5, 23.5, .61, 0, ["laser"], undefined, "fan");
    const { beams } = world.frame();
    expect(beams).toHaveLength(BEAM_FRAME_STRIDE);
    expect(beams[2]).toBeLessThan(beams[0]!);
    expect(beams[3]).toBeGreaterThan(beams[1]!);
  });

  it("étend effectivement la distance à laquelle Orage peut atteindre une paroi", () => {
    const run = (range: boolean, distance: number) => {
      const world = new Simulation(TILE, TILE);
      const targetX = 20 + distance;
      world.paintSample(targetX, 22, 1, 1, Material.Rock, { grade: 1, heat: 30 });
      world.addSampleBall(20.5, 22.5, .15, 0, ["arc"], undefined, range ? "range" : undefined);
      world.step();
      return world.integrity[22 * TILE + targetX];
    };
    const baseRange = arcProfile(1).range;
    const extendedRange = arcProfile(1, ["range"]).range;
    expect(run(false, baseRange - 1)).toBe(1);
    expect(run(false, baseRange + 2)).toBe(3);
    expect(run(true, baseRange + 2)).toBe(1);
    expect(run(true, extendedRange + 2)).toBe(3);
  });

  it("déclenche la Surtension et retire quatre points à la cible principale", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(26, 22, 1, 1, Material.Rock, { grade: 2, heat: 30 });
    world.paintSample(20, 15, 1, 1, Material.Rock, { grade: 2, heat: 30 });
    world.addSampleBall(20.5, 22.5, .15, 0, ["arc"], undefined, "force");
    world.step();
    expect(world.integrity[22 * TILE + 26]).toBe(2);
    expect(world.integrity[15 * TILE + 20]).toBe(5);
    expect(world.frame().reactions[0]).toBe(ReactionFlash.ArcSurge);
  });

  it("fait pivoter la lame en vol sans déplacer la bille autour de sa cible", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(27, 21, 2, 15, Material.Rock, { grade: 2, heat: 30 });
    world.paintSample(17, 29, 10, 2, Material.Rock, { grade: 2, heat: 30 });
    world.addSampleBall(20.5, 23.5, .15, 0, ["laser"], undefined, "orbit");
    const initial = world.frame().beams;
    expect(initial[3]).toBeCloseTo(initial[1]!);
    for (let tick = 0; tick < 8; tick++) world.step();
    const turned = world.frame().beams;
    expect(turned[3]! - turned[1]!).toBeGreaterThan(2);
    expect(world.balls[0]!.y).toBeCloseTo(23.5);
  });

  it("le Trou noir attire les fluides sans les consommer ni les faire traverser la roche", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(23, 20, 1, 1, Material.Water);
    world.paintSample(20, 17, 1, 1, Material.Steam);
    world.paintSample(17, 20, 1, 1, Material.Steam);
    world.paintSample(18, 20, 1, 1, Material.Rock);
    world.addSampleBall(20.5, 20.5, .15, 0, ["vortex"]);
    world["pullFluids"](world.balls[0]!, 20, 20);
    expect(world.material[20 * TILE + 22]).toBe(Material.Water);
    expect(world.material[18 * TILE + 20]).toBe(Material.Steam);
    expect(world.material[20 * TILE + 17]).toBe(Material.Steam);
    expect(world.material.filter(cell => cell === Material.Water || cell === Material.Steam)).toHaveLength(3);
    expect(world.frame().balls[3]! & BallEffect.Vortex).toBeTruthy();
  });

  it("garde le Trou noir actif après plusieurs secondes et au chargement d’une ancienne bille", () => {
    const world = new Simulation(TILE, TILE);
    world.addSampleBall(20.5, 20.5, .15, 0, ["vortex"]);
    for (let i = 0; i < 360; i++) world.step();
    expect(world.frame().balls[3]! & BallEffect.Vortex).toBeTruthy();
    const saved = world.snapshot();
    delete saved.balls[0]!.vortexActive;
    saved.balls[0]!.vortexUntil = 65;
    world.restore(saved);
    expect(world.frame().balls[3]! & BallEffect.Vortex).toBeTruthy();
  });

  it("attire jusqu’à huit cellules de base et douze avec Horizon élargi", () => {
    const run = (range: boolean) => {
      const world = new Simulation(TILE, TILE);
      world.paintSample(28, 20, 1, 1, Material.Water);
      world.paintSample(20, 32, 1, 1, Material.Steam);
      world.addSampleBall(20.5, 20.5, .15, 0, ["vortex"], undefined, range ? "range" : undefined);
      world["pullFluids"](world.balls[0]!, 20, 20);
      return [world.material[20 * TILE + 27], world.material[31 * TILE + 20]];
    };
    expect(run(false)).toEqual([Material.Water, Material.Air]);
    expect(run(true)).toEqual([Material.Water, Material.Steam]);
  });

  it("la corrosion vive de Morsure acide applique deux dégâts en six pas", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(22, 20, 1, 1, Material.Rock, { grade: 2, heat: 30 });
    world["infect"](22, 20, 1, ["scour", "tempo"]);
    for (let tick = 0; tick < 5; tick++) world.step();
    expect(world.integrity[20 * TILE + 22]).toBe(6);
    world.step();
    expect(world.integrity[20 * TILE + 22]).toBe(4);
    expect(world.frame().reactions[0]).toBe(ReactionFlash.Poison);
  });

  it("limite Zone d’impact au rang I aux quatre voisins directs", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(20, 20, 5, 5, Material.Rock, { grade: 2, heat: 30 });
    world.restore({ ...world.snapshot(), lineage: { ...initialLineage, power: 1 } });
    world.addSampleBall(18.5, 22.5, .15, 0, []);
    world["damage"](world.balls[0]!, 22, 22, .15, false, true);
    expect(world.integrity[22 * TILE + 22]).toBe(5);
    expect(world.integrity[22 * TILE + 23]).toBe(5);
    expect(world.integrity[23 * TILE + 23]).toBe(6);
    expect(world.integrity[22 * TILE + 24]).toBe(6);
  });

  it("différencie l’anneau et le coin de rupture sur la même paroi", () => {
    const run = (upgrade: "ring" | "breaker") => {
      const world = new Simulation(TILE, TILE);
      world.paintSample(23, 18, 5, 9, Material.Rock, { grade: 2, heat: 30 });
      world.addSampleBall(22, 22.5, .25, 0, ["shock"], undefined, upgrade);
      for (let tick = 0; tick < 5; tick++) world.step();
      return [world.integrity[22 * TILE + 23], world.integrity[25 * TILE + 23]];
    };
    expect(run("ring")).toEqual([4, 5]);
    expect(run("breaker")).toEqual([2, 6]);
  });

  it("dépense une charge sur l’élastique seulement avec Ressort armé", () => {
    const run = (upgrade?: "spring") => {
      const world = new Simulation(TILE, TILE);
      world.paintSample(23, 19, 1, 7, Material.Elastic);
      world.addSampleBall(22, 22.5, .5, 0, ["ricochet"], undefined, upgrade);
      world.step();
      world.step();
      const ball = world.balls[0]!;
      return { vx: ball.vx, charges: ball.ricochet };
    };
    expect(run()).toMatchObject({ charges: 3 });
    expect(run("spring")).toMatchObject({ charges: 2 });
    expect(run("spring").vx).toBeLessThan(run().vx);
  });

  it("suit la bille et traverse le bon bloc à chaque coin d’un rayon diagonal", () => {
    const world = new Simulation(TILE, TILE);
    for (const [x, y] of [[23, 23], [23, 22], [22, 23], [25, 25]] as const) {
      world.paintSample(x, y, 1, 1, Material.Rock, { grade: 1, heat: 30 });
    }
    world.addSampleBall(20.5, 20.5, .5, .5, ["laser"]);
    for (const [x, y] of [[23, 23], [25, 25]]) expect(world.integrity[y! * TILE + x!]).toBe(2);
    for (const [x, y] of [[23, 22], [22, 23]]) expect(world.integrity[y! * TILE + x!]).toBe(3);
    const before = world.frame().beams;
    world.step();
    const { beams, balls } = world.frame();
    expect(beams[0]).toBeGreaterThan(before[0]!);
    expect(beams.slice(0, 2)).toEqual(balls.slice(0, 2));
    expect(beams[2]).toBeCloseTo(beams[3]!);
  });

  it("vaporise la ligne d’eau traversée et chauffe la vapeur plus que le feu", () => {
    const laser = new Simulation(TILE, TILE);
    const fire = new Simulation(TILE, TILE);
    for (const world of [laser, fire]) world.paintSample(23, 24, 8, 2, Material.Water);
    laser.addSampleBall(21.5, 24.5, .5, 0, ["laser"]);
    fire.addSampleBall(22.5, 24.5, .5, 0, ["ignite"]);
    fire["thermalContact"](fire.balls[0]!, 23, 24, Material.Water);
    expect(laser.material.filter(kind => kind === Material.Steam)).toHaveLength(8);
    expect(fire.material.filter(kind => kind === Material.Steam)).toHaveLength(1);
    expect(laser.temperature[24 * TILE + 23]).toBeGreaterThan(fire.temperature[24 * TILE + 23]!);
    expect(laser.material[25 * TILE + 23]).toBe(Material.Water);
  });

  it("partage le rayon à la face de la glace et reprend les trois segments après sauvegarde", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(27, 21, 3, 8, Material.Ice);
    world.addSampleBall(21.5, 23.5, .6, .12, ["laser"]);
    const { beams, reactions } = world.frame();
    expect(beams).toHaveLength(3 * BEAM_FRAME_STRIDE);
    expect(reactions).toHaveLength(0);
    const incoming = beams.slice(0, BEAM_FRAME_STRIDE);
    const transmitted = beams.slice(BEAM_FRAME_STRIDE, 2 * BEAM_FRAME_STRIDE);
    const reflected = beams.slice(2 * BEAM_FRAME_STRIDE);
    expect(incoming[2]).toBe(27);
    expect(transmitted.slice(0, 2)).toEqual(incoming.slice(2, 4));
    expect(reflected.slice(0, 2)).toEqual(incoming.slice(2, 4));
    expect(transmitted[2]).toBeGreaterThan(incoming[2]!);
    expect(reflected[2]).toBeLessThan(incoming[2]!);
    expect(reflected[3]).toBeGreaterThan(incoming[3]!);
    expect(Math.abs((reflected[3]! - reflected[1]!) / (reflected[2]! - reflected[0]!))).toBeCloseTo(.2);
    expect(reflected[4]).toBeLessThan(transmitted[4]!);
    expect(transmitted[4]).toBeLessThan(incoming[4]!);
    expect(world.material[24 * TILE + 27]).toBe(Material.Ice);
    expect(world.material[24 * TILE + 28]).toBe(Material.Water);
    const resumed = new Simulation(TILE, TILE);
    resumed.restore(world.snapshot());
    expect(resumed.frame().beams).toEqual(beams);
  });

  it("transmet une rotation symétrique aux billes voisines en conservant leur vitesse", () => {
    const sample = (direction: number) => {
      const world = new Simulation(TILE, TILE);
      world.addSampleBall(24, 24, .3, 0, ["magnet"]);
      world.addSampleBall(34, 24, .3, .25 * direction, []);
      for (let tick = 0; tick < 12; tick++) world.step();
      const ball = world.balls[1]!;
      expect(Math.hypot(ball.vx, ball.vy)).toBeCloseTo(Math.hypot(.3, .25), 6);
      expect(world.frame().balls[BALL_FRAME_STRIDE + 3]! & BallEffect.Spin).toBeTruthy();
      const resumed = new Simulation(TILE, TILE);
      resumed.restore(world.snapshot());
      expect(resumed.balls[1]?.rotation).toBe(ball.rotation);
      return ball.spin!;
    };
    const clockwise = sample(1);
    expect(clockwise).toBeGreaterThan(0);
    expect(sample(-1)).toBeCloseTo(-clockwise, 6);
  });

  it("reprend les billes en vol avec leur nature, leur vitesse et leur laser actif", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(25, 20, 1, 15, Material.Rock, { grade: 2, heat: 30 });
    world.addSampleBall(20.5, 20.5, .5, .45, ["ignite", "arc", "laser", "ricochet"], .32);
    world.addSampleBall(10.5, 11.5, -.43, .52, ["freeze", "shock", "magnet", "gravity", "poison"]);
    const save = structuredClone(world.snapshot());
    const resumed = new Simulation(TILE, TILE);
    resumed.restore(save);
    expect(resumed.snapshot().balls).toEqual(save.balls);
    const appearance = resumed.frame();
    expect(appearance.beams).toHaveLength(BEAM_FRAME_STRIDE);
    expect(appearance.balls[3]! & BallEffect.Fire).toBe(BallEffect.Fire);
    expect(appearance.balls[BALL_FRAME_STRIDE + 3]! & BallEffect.Frost).toBe(BallEffect.Frost);
    world.step();
    resumed.step();
    expect(resumed.snapshot()).toEqual(world.snapshot());
  });

  it("refroidit la lave sur le collant sans transformer le collant", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(20, 33, 22, 5, Material.Adhesive);
    world.paintSample(24, 31, 8, 2, Material.Lava, { grade: 0, heat: 161 });
    for (let tick = 0; tick < 40; tick++) world.step();
    expect(world.material.filter(material => material === Material.Adhesive)).toHaveLength(110);
    expect(world.material.some(material => material === Material.Rock)).toBe(true);
  });

  it("conduit la foudre vers les berges d’une poche voisine", () => {
    const world = new Simulation(TILE, TILE);
    world.paintSample(21, 21, 6, 1, Material.Water);
    world.paintSample(27, 21, 1, 1, Material.Rock, { grade: 1, heat: 30 });
    world.addSampleBall(21.5, 21.5, .5, 0, ["arc"]);
    world.step();
    expect(world.integrity[21 * TILE + 27]).toBe(1);
    expect(world.frame().reactions[0]).toBe(ReactionFlash.Arc);
  });

  it("combine la conduction avec le givre ou le venin en limitant la propagation", () => {
    const frosted = new Simulation(TILE, TILE);
    frosted.paintSample(21, 21, 6, 1, Material.Water);
    frosted.addSampleBall(21.5, 21.5, .5, 0, ["freeze", "arc"]);
    frosted["zap"](frosted.balls[0]!, 21, 21, Material.Water, 1);
    expect(frosted.material.filter(material => material === Material.Ice)).toHaveLength(1);
    const corrosive = new Simulation(TILE, TILE);
    corrosive.paintSample(24, 21, 2, 1, Material.Rock, { grade: 1, heat: 30 });
    corrosive.addSampleBall(21.5, 21.5, .5, 0, ["poison", "arc"]);
    corrosive["zap"](corrosive.balls[0]!, 21, 21, Material.Air, 1);
    expect(corrosive.snapshot().corrosion).toMatchObject([[21 * TILE + 24, { hops: 1 }]]);
  });

  it("arrête le laser sur le collant sain et le laisse passer dans le collant corrodé", () => {
    const run = (corroded: boolean) => {
      const world = new Simulation(TILE, TILE);
      world.paintSample(23, 24, 1, 1, Material.Adhesive);
      world.paintSample(25, 24, 1, 1, Material.Rock);
      if (corroded) world["scheduleCorrosion"](24 * TILE + 23, 1);
      world.addSampleBall(20.5, 24.5, .61, 0, ["laser"]);
      return world.material[24 * TILE + 25];
    };
    expect(run(false)).toBe(Material.Rock);
    expect(run(true)).toBe(Material.Air);
  });

  it("fait repousser le collant sans donner d’éclats et laisse le venin gagner les voisins", () => {
    const world = new Simulation(TILE, TILE);
    world.level = 1;
    world.paintSample(21, 21, 3, 1, Material.Adhesive);
    world["chip"](21, 21, 0, 6, false);
    for (let tick = 0; tick < 165; tick++) world.step();
    expect(world.material[21 * TILE + 21]).toBe(Material.Adhesive);
    world.addSampleBall(21.5, 21.5, .5, 0, ["poison"]);
    world.balls = [];
    for (let tick = 0; tick < 26; tick++) world.step();
    expect(world.integrity[21 * TILE + 22]).toBeLessThan(6);
    expect(world.destroyed).toBe(0);
    expect(world.currency).toBe(24);
  });
});
