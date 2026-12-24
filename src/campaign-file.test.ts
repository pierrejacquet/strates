import { describe, expect, it } from "vitest";
import { exportCampaignFile, readCampaignFile } from "./campaign-file.js";
import { Material, TILE } from "./rules.js";
import { Simulation } from "./simulation.js";

describe("fichiers Strates", () => {
  it("transporte la sauvegarde et ses grilles binaires sans modifier l’état", async () => {
    const world = new Simulation(TILE, TILE);
    world.load(342);
    world.addSampleBall(30.5, 28.5, .3, -.14, ["magnet"]);
    world.paintSample(23, 24, 1, 1, Material.Ice);
    const snapshot = world.snapshot();
    const file = await exportCampaignFile(snapshot);
    const reopened = new Simulation(TILE, TILE);
    reopened.restore(await readCampaignFile(await file.arrayBuffer()));
    expect(reopened.snapshot()).toEqual(snapshot);
  });
});
