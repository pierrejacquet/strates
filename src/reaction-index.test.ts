import { describe, expect, it } from "vitest";
import { ballContact, matterContact, states, substances } from "./reaction-index.js";
import { Material } from "./rules.js";

describe("codex des strates", () => {
  it("couvre toutes les matières dans les deux sens et tous les états de bille", () => {
    for (const substance of substances) {
      for (const neighbor of substances) expect(matterContact(substance, neighbor)).toEqual(matterContact(neighbor, substance));
      for (const state of states) expect(ballContact(state, substance).detail.length).toBeGreaterThan(0);
    }
  });

  it("distingue les réactions du feu et du givre", () => {
    expect(ballContact("fire", Material.Water).result).toBe(Material.Steam);
    expect(ballContact("fire", Material.Ice).result).toBe(Material.Water);
    expect(ballContact("fire", Material.Steam)).toMatchObject({ sample: "heat" });
    expect(ballContact("fire", Material.Steam).result).toBeUndefined();
    expect(ballContact("frost", Material.Lava).result).toBe(Material.Rock);
    expect(ballContact("frost", Material.Water).result).toBe(Material.Ice);
  });

  it("distingue la chute d’un liquide, la montée de la vapeur et leur échange de place", () => {
    expect(matterContact(Material.Air, Material.Water).sample).toBe("fall");
    expect(matterContact(Material.Steam, Material.Air).sample).toBe("rise");
    expect(matterContact(Material.Steam, Material.Water).sample).toBe("displace");
  });
});
