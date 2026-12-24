// Cutaway illustration for the workshop and field guide.
export function drawStrataArt(canvas: HTMLCanvasElement, seed: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width, height } = canvas;
  let state = seed;
  function random() {
    state = Math.imul(state, 1664525) + 1013904223 | 0;
    return (state >>> 0) / 4294967296;
  }
  const plate = (points: [number, number][], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
    ctx.closePath();
    ctx.fill();
  };
  ctx.clearRect(0, 0, width, height);
  const x = width * .52;
  const y = height * .47;
  const light = ctx.createRadialGradient(x, y, 4, x, y, height * .72);
  light.addColorStop(0, "#253e36be");
  light.addColorStop(.59, "#22233572");
  light.addColorStop(1, "#10121b00");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 13; i++) {
    ctx.strokeStyle = i % 4 === 0 ? "#8faca053" : "#767b8535";
    ctx.lineWidth = i % 4 === 0 ? 1.15 : .7;
    ctx.beginPath();
    for (let j = 0; j <= 96; j++) {
      const a = j / 96 * Math.PI * 2;
      const radius = (37 + i * 14) * (1 + Math.cos(a * 3 + .7) * .10 + Math.sin(a * 5 + i * .12) * .07);
      const px = x + Math.cos(a) * radius * 2;
      const py = y + Math.sin(a) * radius * .62 + Math.cos(a) * radius * .24;
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 230; i++) {
    const dx = (random() - .5) * width;
    const dy = (random() - .5) * height;
    const strength = Math.max(0, 1 - Math.hypot(dx / (width * .53), dy / (height * .52)));
    ctx.fillStyle = `rgba(200,218,180,${strength * random() * .5})`;
    const size = i % 28 === 0 ? 2 : 1;
    ctx.fillRect(x + dx, y + dy, size, size);
  }
  for (let i = 0; i < 14; i++) {
    const sx = x + (random() - .5) * 246;
    const sy = y + 31 + (random() - .5) * 66;
    const h = 11 + random() ** 2 * 64;
    const w = h * (.19 + random() * .12);
    const lean = (random() - .5) * h * .69;
    const crown: [number, number] = [sx + lean, sy - h];
    const left: [number, number] = [sx - w + lean * .7, sy - h * .65];
    const right: [number, number] = [sx + w + lean * .6, sy - h * .67];
    const base: [number, number] = [sx + w * .16, sy + h * .1];
    const seam: [number, number] = [sx + lean * .65, sy - h * .49];
    plate([left, crown, seam, base, [sx - w * .8, sy]], i % 4 === 0 ? "#7c6488" : "#609383");
    plate([crown, right, [sx + w * .76, sy], base, seam], i % 4 === 0 ? "#453957" : "#315c57");
    plate([left, crown, seam], i % 4 === 0 ? "#bd96bc" : "#a8cfaa");
    if (i % 3 === 0) plate([crown, [right[0] - w * .35, right[1]], seam], "#dbe6b8");
  }
  const glow = ctx.createRadialGradient(x, y - 25, 1, x, y - 25, 83);
  glow.addColorStop(0, "#adffbd25");
  glow.addColorStop(1, "#adffbd00");
  ctx.fillStyle = glow;
  ctx.fillRect(x - 83, y - 108, 166, 166);
}

export function drawAlchemyBench(canvas: HTMLCanvasElement, divider: number, dpr: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const width = canvas.width / dpr;
  const height = canvas.height / dpr;
  ctx.clearRect(0, 0, width, height);
  const split = divider / dpr;
  const margin = Math.min(24, width * .034);
  const bottom = height - margin;
  const brass = ctx.createLinearGradient(0, 0, width * .84, height);
  brass.addColorStop(0, "#b9854a");
  brass.addColorStop(.19, "#634047");
  brass.addColorStop(.46, "#e1b779");
  brass.addColorStop(.77, "#5b3b40");
  brass.addColorStop(1, "#a47955");
  ctx.strokeStyle = brass;
  for (const inset of [0, 5]) {
    ctx.globalAlpha = inset ? .37 : .7;
    ctx.lineWidth = inset ? .7 : 1.2;
    const side = margin - inset;
    const edge = bottom + inset;
    const corner = Math.min(29, width * .055);
    ctx.beginPath();
    ctx.moveTo(side, 0);
    ctx.lineTo(side, edge - corner);
    ctx.quadraticCurveTo(side, edge, side + corner, edge);
    ctx.lineTo(width - side - corner, edge);
    ctx.quadraticCurveTo(width - side, edge, width - side, edge - corner);
    ctx.lineTo(width - side, 0);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (split > width * .25) {
    const spine = split - Math.min(35, width * .019);
    const joint = height * .4;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(spine, 0);
    ctx.lineTo(spine, joint - 24);
    ctx.lineTo(spine + 9, joint);
    ctx.lineTo(spine, joint + 24);
    ctx.lineTo(spine, bottom);
    ctx.stroke();
    ctx.fillStyle = "#e3b578";
    ctx.beginPath();
    ctx.moveTo(spine, joint - 9);
    ctx.lineTo(spine + 4, joint);
    ctx.lineTo(spine, joint + 9);
    ctx.lineTo(spine - 4, joint);
    ctx.fill();
  }

  // Keep the tooling in the lacquer stable across redraws.
  let grain = 907;
  for (let i = 0; i < width * height / 190; i++) {
    grain = Math.imul(grain, 1664525) + 1013904223 | 0;
    const x = (grain >>> 0) / 4294967296 * width;
    grain = Math.imul(grain, 1664525) + 1013904223 | 0;
    const y = (grain >>> 0) / 4294967296 * height;
    ctx.fillStyle = i % 3 ? "#ffe4b00d" : "#01010830";
    ctx.fillRect(x, y, i % 11 ? 1 : 3, 1);
  }

  ctx.save();
  const radius = Math.min(width * .16, height * .31);
  ctx.translate(width * .25, bottom - radius * .42);
  ctx.scale(1, .61);
  ctx.rotate(-.16);
  ctx.strokeStyle = brass;
  ctx.lineWidth = 1;
  ctx.globalAlpha = .25;
  for (const ring of [.69, .79, .93, 1, 1.09]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius * ring, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * .58, 0);
    ctx.lineTo(0, radius);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCoreLens(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = canvas.width;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 384, size / 384);
  const circle = (radius: number, fill: CanvasGradient | string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  const mount = ctx.createConicGradient(-.7, 0, 0);
  for (const [stop, color] of [
    [0, "#eac793"], [.13, "#5c333b"], [.29, "#b08266"], [.45, "#542f39"],
    [.62, "#dcac70"], [.81, "#f7e0af"], [.94, "#886052"], [1, "#eac793"],
  ] as const) mount.addColorStop(stop, color);
  circle(182, "#100b14");
  circle(178, mount);
  circle(173, "#301f2a");
  circle(166, mount);
  circle(160, "#210e28");

  const glass = ctx.createRadialGradient(-45, -74, 3, 0, 0, 158);
  glass.addColorStop(0, "#443256");
  glass.addColorStop(.45, "#251d39");
  glass.addColorStop(.77, "#151826");
  glass.addColorStop(.93, "#191326");
  glass.addColorStop(1, "#755655");
  circle(158, glass);
  for (let i = 0; i < 72; i++) {
    const angle = i * Math.PI / 36;
    const major = i % 6 === 0;
    const radius = major ? 135 : 147;
    ctx.strokeStyle = major ? "#e1b986a8" : "#c99e6d62";
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    ctx.lineTo(Math.cos(angle) * 153, Math.sin(angle) * 153);
    ctx.stroke();
  }
  const orbitColors = ["#c894bf68", "#e7b77d58", "#95e0c65e"];
  for (const [index, color] of orbitColors.entries()) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(0, 0, 126, 62, index * Math.PI / 3 + .28, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

type CrystalVertex = [number, number, number];
const crystalSlices = 20;
const crystalBands = 11;
const crystalMesh: CrystalVertex[] = [];
const crystalFaces: [number, number, number][] = [];
for (let band = 0; band <= crystalBands; band++) {
  const pitch = band * Math.PI / crystalBands;
  for (let slice = 0; slice < crystalSlices; slice++) {
    const yaw = (slice + .5 * (band % 2)) * Math.PI * 2 / crystalSlices;
    crystalMesh.push([Math.cos(yaw) * Math.sin(pitch), Math.cos(pitch), Math.sin(yaw) * Math.sin(pitch)]);
    if (band === crystalBands) continue;
    const a = band * crystalSlices + slice;
    const b = band * crystalSlices + (slice + 1) % crystalSlices;
    if (band > 0) crystalFaces.push([a, b, a + crystalSlices]);
    if (band < crystalBands - 1) crystalFaces.push([b, b + crystalSlices, a + crystalSlices]);
  }
}

export type CrystalFinish = { diameter: number; hue: number; tier: number };

export function drawCrystalBall(canvas: HTMLCanvasElement, { diameter, hue, tier }: CrystalFinish, time: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = canvas.width;
  const center = size / 2;
  const radius = Math.min(87, 35 + diameter * 30) * size / 384;
  const animation = time / 1900;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(center, center);

  const halo = ctx.createRadialGradient(0, 0, radius * .57, 0, 0, radius * 2.4);
  halo.addColorStop(0, `hsl(${hue} 90% 78% / ${.33 + .07 * tier})`);
  halo.addColorStop(.58, `hsl(${hue + 29} 70% 73% / ${.11 + .045 * tier})`);
  halo.addColorStop(1, "transparent");
  ctx.fillStyle = halo;
  ctx.fillRect(-radius * 2.4, -radius * 2.4, radius * 4.8, radius * 4.8);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();
  const extent = radius * 1.09;
  ctx.fillStyle = `hsl(${hue + 42} 52% 34%)`;
  ctx.fillRect(-extent, -extent, 2 * extent, 2 * extent);

  const sine = Math.sin(animation);
  const cosine = Math.cos(animation);
  const vertices = crystalMesh.map(([x, y, z]) => {
    const depth = z * cosine - x * sine;
    return [x * cosine + z * sine, y * .955 + depth * .296, depth * .955 - y * .296] as const;
  });
  const facets = crystalFaces.map(([a, b, c], index) => {
    const first = vertices[a]!;
    const second = vertices[b]!;
    const third = vertices[c]!;
    return { first, second, third, depth: first[2] + second[2] + third[2], index };
  }).filter(facet => facet.depth > -.24).sort((a, b) => a.depth - b.depth);

  const sizeOnGlass = radius * 1.025;
  for (const { first, second, third, depth, index } of facets) {
    const normalX = (first[0] + second[0] + third[0]) / 3;
    const normalY = (first[1] + second[1] + third[1]) / 3;
    const normalZ = depth / 3;
    const length = Math.hypot(normalX, normalY, normalZ);
    const tint = Math.sin(index * 2.39) * (16 + tier * 8);
    const light = Math.max(0, (-.44 * normalX - .59 * normalY + .61 * normalZ) / length);
    const glint = Math.max(0, (-.34 * normalX - .24 * normalY + .91 * normalZ) / length) ** (4 + tier);
    const lightness = Math.min(95, 22 + light * 40 + glint * (34 + tier * 3) + Math.cos(index * 1.72) * 8);
    ctx.fillStyle = ctx.strokeStyle = `hsl(${hue + 43 + tint - light * 57}, ${54 + light * 20}%, ${lightness}%)`;
    ctx.lineWidth = .65;
    ctx.beginPath();
    ctx.moveTo(first[0] * sizeOnGlass, first[1] * sizeOnGlass);
    ctx.lineTo(second[0] * sizeOnGlass, second[1] * sizeOnGlass);
    ctx.lineTo(third[0] * sizeOnGlass, third[1] * sizeOnGlass);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const gleam = ctx.createRadialGradient(-radius * .34, -radius * .43, 0, 0, 0, extent);
  gleam.addColorStop(0, "#fffde6c9");
  gleam.addColorStop(.12, "#fffcd052");
  gleam.addColorStop(.62, "transparent");
  gleam.addColorStop(.87, "#1a254e46");
  gleam.addColorStop(1, `hsl(${hue + 89} 100% 83% / .56)`);
  ctx.fillStyle = gleam;
  ctx.fillRect(-extent, -extent, 2 * extent, 2 * extent);
  const highlight = ctx.createLinearGradient(-radius, -radius * .46, radius, radius * .36);
  const sweep = .4 + Math.sin(animation * 1.8) * .2;
  highlight.addColorStop(sweep - .13, "transparent");
  highlight.addColorStop(sweep - .022, `hsl(${hue + 113} 96% 87% / .24)`);
  highlight.addColorStop(sweep, `hsl(${hue + 172} 100% 95% / ${.3 + .08 * tier})`);
  highlight.addColorStop(sweep + .06, "transparent");
  ctx.fillStyle = highlight;
  ctx.fillRect(-extent, -extent, 2 * extent, 2 * extent);
  ctx.restore();
}
