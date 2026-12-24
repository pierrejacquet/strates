import { describe, expect, it, vi } from "vitest";
import { BALL_FRAME_STRIDE, BallEffect, Material, ReactionFlash, TILE } from "./rules.js";
import { drawSampleGallery, SamplePreview } from "./sample-gallery.js";

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock("./renderer.js", () => ({
  Renderer: class {
    update = upload;
    render() {}
  },
}));

const surface = () => ({ getContext: () => ({ imageSmoothingEnabled: false }) }) as unknown as HTMLCanvasElement;

function lowest(tiles: Uint8Array, material: Material) {
  for (let index = tiles.length - 2; index >= 0; index -= 2) {
    if ((tiles[index]! & 15) === material + 1) return Math.floor(index / (TILE * 2));
  }
  return -1;
}

describe("aperçus de Strates", () => {
  it("montre l’eau et la vapeur converger vers une lentille qui suit la bille", () => {
    const sample = new SamplePreview(surface(), { kind: "action", action: "vortex", upgrade: "range" });
    const initial = sample.frame(0);
    const ballX = initial.balls[0]!;
    const cell = (tiles: Uint8Array, x: number, y: number) => (tiles[(y * TILE + x) * 2]! & 15) - 1;
    expect(cell(initial.tiles, 33, 35)).toBe(Material.Water);
    expect(cell(initial.tiles, 27, 30)).toBe(Material.Steam);
    const first = sample.frame(1);
    expect(cell(first.tiles, 32, 35)).toBe(Material.Water);
    expect(cell(first.tiles, 28, 30)).toBe(Material.Steam);
    const routes = Array.from({ length: first.flow.length / 5 }, (_, i) => Array.from(first.flow.slice(i * 5, i * 5 + 5)));
    expect(routes).toEqual(expect.arrayContaining([[33, 35, 32, 35, Material.Water], [27, 30, 28, 30, Material.Steam]]));
    const moving = sample.frame(10);
    expect(moving.balls[0]).toBeGreaterThan(ballX + 1);
    expect(moving.balls[3]! & BallEffect.VortexWide).toBeTruthy();
  });

  it("interpole le centre de la lentille entre deux pas et atténue le retour de la boucle", () => {
    const sample = new SamplePreview(surface(), { kind: "action", action: "vortex", upgrade: "range" });
    const first = sample.interpolatedFrame(0);
    const second = sample.interpolatedFrame(50);
    const middle = sample.interpolatedFrame(75);
    const end = sample.interpolatedFrame(99);
    expect(second.balls[0]).toBe(first.balls[0]);
    expect(middle.balls[0]).toBeGreaterThan(second.balls[0]!);
    expect(end.balls[0]).toBeGreaterThan(middle.balls[0]!);
    for (let time = 100; time <= 2050; time += 50) sample.interpolatedFrame(time);
    expect(sample.interpolatedFrame(2099).opacity).toBeLessThan(.02);
    expect(sample.interpolatedFrame(2100).opacity).toBe(0);
  });

  it("montre le gain de portée et la décharge de Surtension", () => {
    const base = new SamplePreview(surface(), { kind: "action", action: "arc" });
    const range = new SamplePreview(surface(), { kind: "action", action: "arc", upgrade: "range" });
    const surge = new SamplePreview(surface(), { kind: "action", action: "arc", upgrade: "force" });
    const distance = (sample: SamplePreview) => Math.max(0, ...sample.frame(3).flashes.map(flash =>
      Math.hypot(flash.ex - flash.x, flash.ey - flash.y)));
    expect(distance(base)).toBeGreaterThan(0);
    expect(distance(range)).toBeGreaterThan(distance(base) + 5);
    expect(surge.frame(3).flashes.some(flash => flash.kind === ReactionFlash.ArcSurge)).toBe(true);
  });

  it("montre le déplacement réel de l’eau jusqu’au fond", () => {
    const sample = new SamplePreview(surface(), { kind: "matter", left: Material.Air, right: Material.Water });
    expect(lowest(sample.frame(0).tiles, Material.Water)).toBeLessThan(23);
    expect(lowest(sample.frame(20).tiles, Material.Water)).toBe(45);
  });

  it("montre la lave encore liquide pendant la chute dans l’air", () => {
    const sample = new SamplePreview(surface(), { kind: "matter", left: Material.Air, right: Material.Lava });
    expect(lowest(sample.frame(0).tiles, Material.Lava)).toBe(21);
    const halfway = lowest(sample.frame(14).tiles, Material.Lava);
    expect(halfway).toBeGreaterThan(26);
    expect(halfway).toBeLessThan(46);
  });

  it("produit de la vapeur dans la scène d’une bille en feu sur l’eau", () => {
    const sample = new SamplePreview(surface(), { kind: "ball", state: "fire", material: Material.Water });
    expect(lowest(sample.frame(0).tiles, Material.Steam)).toBe(-1);
    expect(lowest(sample.frame(24).tiles, Material.Steam)).toBeGreaterThan(0);
  });

  it("montre la vapeur du laser monter depuis le plan d’eau dans le cadrage", () => {
    const sample = new SamplePreview(surface(), { kind: "ball", state: "laser", material: Material.Water });
    const initial = lowest(sample.frame(0).tiles, Material.Steam);
    const lifted = lowest(sample.frame(15).tiles, Material.Steam);
    expect(initial).toBeGreaterThan(38);
    expect(lifted).toBeGreaterThanOrEqual(29);
    expect(lifted).toBeLessThan(initial);
  });

  it("part d’une dalle de glace intacte puis montre un rayon réfléchi et de l’eau de fonte", () => {
    const sample = new SamplePreview(surface(), { kind: "ball", state: "laser", material: Material.Ice });
    const initial = sample.frame(0);
    let intact = 0;
    for (let y = 26; y < 43; y++) for (let x = 30; x < 33; x++) {
      if ((initial.tiles[(y * TILE + x) * 2]! & 15) === Material.Ice + 1) intact++;
    }
    expect(intact).toBe(51);
    expect(initial.flashes).toHaveLength(0);
    const contact = sample.frame(11);
    expect(contact.flashes.filter(flash => flash.kind === ReactionFlash.Laser)).toHaveLength(3);
    expect(contact.flashes.some(flash => flash.kind === ReactionFlash.Melt)).toBe(false);
    expect(lowest(contact.tiles, Material.Water)).toBeGreaterThan(29);
  });

  it("montre une division réellement déclenchée par le contact", () => {
    const sample = new SamplePreview(surface(), { kind: "action", action: "split" });
    expect(sample.frame(0).balls).toHaveLength(BALL_FRAME_STRIDE);
    expect(sample.frame(24).balls).toHaveLength(2 * BALL_FRAME_STRIDE);
  });

  it("montre des billes voisines entraînées par le champ magnétique", () => {
    const sample = new SamplePreview(surface(), { kind: "action", action: "magnet" });
    const { balls } = sample.frame(14);
    expect(balls[3]! & BallEffect.Magnet).toBeTruthy();
    expect(balls[BALL_FRAME_STRIDE + 3]! & BallEffect.Spin).toBeTruthy();
  });

  it("dessine une onde qui part du lieu où la bille décharge son choc dans l’eau", () => {
    const sample = new SamplePreview(surface(), { kind: "ball", state: "shock", material: Material.Water });
    const initial = sample.frame(7).flashes.find(flash => flash.kind === ReactionFlash.WaterShock);
    const later = sample.frame(4).flashes.find(flash => flash.kind === ReactionFlash.WaterShock);
    expect(initial?.x).toBeGreaterThan(28);
    expect(initial?.y).toBeGreaterThanOrEqual(39);
    expect(later?.progress).toBeGreaterThan(initial?.progress ?? 0);
  });

  it("transmet la rotation de chaque bille au rendu groupé des cartes", () => {
    vi.stubGlobal("document", { createElement: surface });
    try {
      const sample = new SamplePreview(surface(), { kind: "action", action: "magnet" }, 0, () => {});
      drawSampleGallery([sample], 0, 14, "card");
      const balls = upload.mock.lastCall?.[2] as Float32Array;
      expect(balls).toHaveLength(3 * BALL_FRAME_STRIDE);
      expect(balls[BALL_FRAME_STRIDE + 6]).not.toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
