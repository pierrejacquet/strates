import { Material, materials } from "./rules.js";
import type { BallState } from "./reaction-index.js";

const marks: Record<Material, string> = {
  [Material.Air]: "M4 10h13c4 0 5-5 1-5m-14 9h19c5 0 4 6 0 6m-15-2h10c3 0 3 6-1 6",
  [Material.Rock]: "M4 17 9 8l9-3 9 6 1 11-8 5-11-3-5-7Zm5-9 5 8-5 8m5-8 13-5m-13 5 6 11",
  [Material.Ice]: "M16 3 24 11l-2 12-6 6-6-6-2-12 8-8Zm0 0v26M8 11l8 5 8-5m-14 12 6-7 6 7",
  [Material.Water]: "M16 3c-3 6-9 12-9 17a9 9 0 0 0 18 0c0-5-6-11-9-17Zm-5 17c2 4 5 5 8 4",
  [Material.Lava]: "M5 25h22M8 22l3-6 4 2 3-4 3 3 3 5M16 13c-5-4 1-6 0-10 5 4 1 6 4 8m-8 1-2-3m13 3 2-3",
  [Material.Steam]: "M8 26c-4-4 5-6 5-11 0-3-4-4-4-8m8 19c-4-4 5-6 5-11 0-3-4-4-4-8m7 16c-1-3 4-5 4-8",
  [Material.Adhesive]: "M4 9c5 3 7 3 12 1s8-3 12 0l-2 5c-1 3-2 6-4 6-3 0 0-6-3-6-4 0-1 12-6 12-4 0-1-9-5-9l-4-3z",
  [Material.Elastic]: "M4 10v12m24-12v12M4 16h4l3-6 4 12 4-12 4 6h5M8 5l-3 2m19-2 3 2M8 27l-3-2m19 2 3-2",
  [Material.Soft]: "M6 17c2-3 5-2 7-5 2-3 4-3 6 0 2 3 5 2 7 5 3 5-2 9-6 9h-8c-4 0-9-4-6-9Zm10-9V3m-3 3 3 3 3-3M8 20c4 2 12 2 16 0",
};

const controls = {
  menu: "M5 8h22M5 16h22M5 24h22",
  save: "M16 5v16m-6-6 6 6 6-6M6 22v5h20v-5",
  pause: "M12 7v18m8-18v18",
  play: "M11 7l13 9-13 9z",
  fullscreen: "M5 12V5h7m8 0h7v7M5 20v7h7m8 0h7v-7",
  locate: "M16 5a11 11 0 1 1 0 22 11 11 0 0 1 0-22Zm0 7a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z",
  center: "M16 4v6m0 12v6M4 16h6m12 0h6M16 11l5 5-5 5-5-5z",
  surface: "M5 23h22M16 20V6m-5 5 5-5 5 5",
  heart: "M5 16q11-14 22 0Q16 30 5 16zm11-4v8M4 10V5h6m12 0h6v5M4 22v5h6m12 0h6v-5",
  grid: "M6 6h20v20H6zM13 6v20m6-20v20M6 13h20M6 19h20",
  burst: "M6 20l5-8m3 13 7-13m0 14 5-9M9 10l3-4m8 4 3-4m2 9 2-4",
};
const ballMarks: Record<BallState, string> = {
  neutral: "M12 13q1-3 4-3",
  fire: "M15 22c-4-1-4-6-1-9 0 3 2 3 2 1 1-3 1-4 0-5 5 3 8 10 1 13",
  frost: "M16 9v14m-6-10 12 6m-12 0 12-6",
  accelerate: "M10 19l10-7m-6 0h6v6",
  split: "M10 20l6-4m0 0 5-6m-5 6 6 4",
  shock: "M16 8v5m0 6v5m-8-8h5m6 0h5m-13-5 2 2m6 6 2 2m0-10-2 2m-6 6-2 2",
  magnet: "M10 14a6 6 0 1 1 12 0v5h-3v-5m-9 0v5h3v-5",
  pierce: "M9 17h13m-5-5 5 5-5 5",
  ignite: "M15 22c-4-1-4-6-1-9 0 3 2 3 2 1 1-3 1-4 0-5 5 3 8 10 1 13",
  freeze: "M16 9v14m-6-10 12 6m-12 0 12-6",
  ricochet: "M8 20h15m-12-3 5-6 5 6",
  gravity: "M16 9v13m-5-5 5 5 5-5",
  poison: "M16 8v16m-7-12 14 8m-14 0 14-8",
  arc: "M17 8l-7 10h6l-1 6 8-11h-7z",
  laser: "M7 16h18m-14-4-4 4 4 4m10-8 4 4-4 4",
  vortex: "M9 10c6-7 19-1 16 7s-14 10-17 3 6-12 11-7-2 8-5 5",
};
const icons = new Map<string, string>();

function rasterMark(id: string, path: string, color: string) {
  let url = icons.get(id);
  if (!url) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(3, 3);
    const metal = ctx.createLinearGradient(3, 0, 27, 30);
    metal.addColorStop(0, "#ffefd2");
    metal.addColorStop(.38, color);
    metal.addColorStop(1, "#e1c49b");
    ctx.lineWidth = 1.65;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const mark = new Path2D(path);
    ctx.strokeStyle = metal;
    ctx.shadowColor = color;
    ctx.shadowBlur = 4;
    ctx.stroke(mark);
    url = canvas.toDataURL();
    icons.set(id, url);
  }
  return url;
}

export function materialGlyph(material: Material) {
  const url = rasterMark(`matter:${material}`, marks[material], material === Material.Air ? "#b9d1c9" : materials[material].color);
  return `<img class="material-glyph" src="${url}" alt="" aria-hidden="true" draggable="false">`;
}

export function controlGlyph(mark: keyof typeof controls) {
  return `<img class="control-glyph" src="${rasterMark(mark, controls[mark], "#e7d5ad")}" alt="" aria-hidden="true" draggable="false">`;
}

export function ballGlyph(state: BallState, color: string) {
  const orb = "M16 4a12 12 0 1 1 0 24 12 12 0 0 1 0-24Z ";
  const url = rasterMark(`ball:${state}`, orb + ballMarks[state], color);
  return `<img class="material-glyph ball-glyph" src="${url}" alt="" aria-hidden="true" draggable="false">`;
}
