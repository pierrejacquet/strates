import { SamplePreview, drawSampleGallery } from "./sample-gallery.js";
import {
  ballContact, materialColor, materialName, matterContact, stateColor, stateName, states, substances, terrains,
} from "./reaction-index.js";
import type { BallState } from "./reaction-index.js";
import { Material, heatThresholds as heat } from "./rules.js";
import { ballGlyph, materialGlyph } from "./material-glyphs.js";

type View = "ball" | "matter" | "balance";
const views = { ball: "Bille × matière", matter: "Matière × matière", balance: "Équilibrage" };
const arrows: Record<string, readonly [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
const substanceAxis = substances.map(id => ({ id, name: materialName(id), color: materialColor(id) }));
const ballAxis = states.map(state => ({ state, name: stateName(state), color: stateColor(state) }));
const tables = {
  ball: { rows: ballAxis, cols: substanceAxis, cell: (r: number, c: number) => ballContact(states[r]!, substances[c]!) },
  matter: { rows: substanceAxis, cols: substanceAxis, cell: (r: number, c: number) => matterContact(substances[r]!, substances[c]!) },
};
const axisLabel = ({ id, state, name, color }: { id?: Material; state?: BallState; name: string; color: string }) =>
  `<span class="axis-mark">${id !== undefined ? materialGlyph(id) : state ? ballGlyph(state, color) : ""}<span>${name}</span></span>`;
const balanceTitles = ["Couverture", "Contrastes", "Réactions", "Thermique"];

function balancePage(page: number) {
  if (page === 0) {
    const coverage = terrains.map(material => ({
      material, states: states.filter(id => id !== "neutral" && ballContact(id, material).matterEffect).length,
      neighbors: substances.filter(neighbor => neighbor !== material && neighbor !== Material.Air && matterContact(neighbor, material).matterEffect).length,
    })).sort((a, b) => b.states + b.neighbors - a.states - a.neighbors);
    return `<h3>Profondeur par matière</h3><div class="coverage-log">
      <div><span>Matière</span><span>États de bille</span><span>Matières voisines</span></div>
      ${coverage.map(({ material, states: ballStates, neighbors }) =>
        `<div>${axisLabel({ id: material, name: materialName(material), color: materialColor(material) })}<b>${ballStates}</b><b>${neighbors}</b></div>`).join("")}</div>`;
  }
  if (page === 1) return `<h3>Contrastes à jouer</h3><ul class="codex-findings">
    <li><strong>Vapeur.</strong> Elle monte, s’accumule sous les plafonds et se condense au froid. Il faut une poche assez dense autour de la bille pour la soulever.</li>
    <li><strong>Élastique.</strong> Il accélère au rebond mais concentre le Choc chargé sur la cellule touchée.</li>
    <li><strong>Feu et givre.</strong> Chaque état remplace l’autre. Le feu s’éteint dans l’eau. Le givre persiste après gel ou solidification.</li>
    <li><strong>Chaînes.</strong> La matière choisit quand l’action s’active. Diviser, accélérer, magnétiser et la gravité gardent leur effet quel que soit ce contact.</li>
    </ul>`;
  if (page === 2) return `<h3>Réactions ajoutées</h3><ul class="codex-findings">
    <li><strong>Collant rincé.</strong> L’eau voisine laisse la bille passer plus vite.</li>
    <li><strong>Collant gelé.</strong> Le givre le durcit. Il renvoie la bille et cède à un choc puissant.</li>
    <li><strong>Vapeur réchauffée.</strong> Une bille en feu réchauffe localement la vapeur. Près d’une poche chaude, la glace peut fondre lentement.</li>
    <li><strong>Choc aquatique.</strong> L’eau connectée porte le choc jusqu’aux parois proches.</li>
    <li><strong>Rotation magnétique.</strong> Une bille magnétisée courbe le trajet des billes voisines et les fait tourner dans le sens de leur orbite. Cette rotation infléchit légèrement leur rebond.</li>
    <li><strong>Roche dure et super dure.</strong> Alterner chaud et froid affaiblit le pixel sollicité.</li>
    <li><strong>Orage et Venin.</strong> L’éclair dépose le venin sur sa cible la plus proche.</li>
    <li><strong>Orage et Givre.</strong> Dans une poche conductrice, la décharge peut geler un pixel d’eau à proximité de la bille.</li>
    <li><strong>Venin et Laser.</strong> Le collant sain absorbe le laser. Un rail ou une décharge qui a transmis du venin y ouvre une percée.</li>
    <li><strong>Reconstruction.</strong> Le cœur enfoui rebâtit rapidement les parois autour de lui. Détruire le cœur arrête cette repousse et ouvre la descente. Le collant, la roche dense et la glace peuvent aussi repousser localement. Le venin interrompt la réparation sur les cellules touchées.</li>
    </ul>`;
  return `<h3>Seuils thermiques</h3><dl class="codex-thresholds">
    <dt>Glace → eau</dt><dd>≥ ${heat.meltIce}</dd>
    <dt>Eau → vapeur</dt><dd>≥ ${heat.boilWater}</dd>
    <dt>Eau → glace</dt><dd>≤ ${heat.freezeWater}</dd>
    <dt>Lave → roche</dt><dd>&lt; ${heat.hardenLava}</dd>
    <dt>Vapeur → eau</dt><dd>&lt; ${heat.condenseSteam}, avec contact froid</dd>
    </dl><p>Les températures sont des unités internes. Dans l’atelier, l’inertie thermique aide la bille à garder sa température et la conductivité augmente l’échange au contact. Les réactions programmées suivent le contact physique. Les nouveaux solides ne s’ajoutent pas à l’objectif.</p>`;
}

export function createCodex(dialog: HTMLDialogElement) {
  const tabs = dialog.querySelector<HTMLElement>(".codex-tabs")!;
  const note = dialog.querySelector<HTMLElement>("#codex-note")!;
  const matrix = dialog.querySelector<HTMLElement>("#codex-matrix")!;
  const scenePanel = dialog.querySelector<HTMLElement>("#codex-scene")!;
  const sceneCanvas = scenePanel.querySelector<HTMLCanvasElement>("canvas")!;
  const manual = dialog.querySelector<HTMLElement>("#codex-manual")!;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const activeCell: Record<"ball" | "matter", [number, number]> = {
    ball: [states.indexOf("fire"), substances.indexOf(Material.Ice)], matter: [0, substances.indexOf(Material.Water)],
  };
  let view: View = "ball";
  let scene: SamplePreview;
  const thumbnails = new Map<Element, SamplePreview>();
  const visible = new Set<SamplePreview>();
  const stills = new WeakSet<SamplePreview>();
  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const sample = thumbnails.get(entry.target);
      if (!sample) continue;
      if (entry.isIntersecting) visible.add(sample);
      else visible.delete(sample);
    }
  }, { root: matrix, rootMargin: "0px", threshold: .12 });
  let lastFrame = -Infinity;

  const recipe = (kind: "ball" | "matter", row: number, col: number) => kind === "ball"
    ? { kind, state: states[row]!, material: substances[col]! }
    : { kind, left: substances[row]!, right: substances[col]! };

  function displayCell(kind: "ball" | "matter", row: number, col: number) {
    const { rows, cols, cell } = tables[kind];
    activeCell[kind] = [row, col];
    const selected = matrix.querySelector<HTMLButtonElement>("[data-cell][aria-pressed='true']");
    if (selected) { selected.setAttribute("aria-pressed", "false"); selected.tabIndex = -1; }
    const button = matrix.querySelector<HTMLButtonElement>(`[data-cell="${row},${col}"]`);
    if (button) { button.setAttribute("aria-pressed", "true"); button.tabIndex = 0; }
    const reaction = cell(row, col);
    scenePanel.style.setProperty("--mineral", rows[row]!.color);
    note.innerHTML = `<p class="specimen-pair">${axisLabel(rows[row]!)} <span aria-hidden="true">×</span> ${axisLabel(cols[col]!)}</p><h3>${reaction.title}</h3><p>${reaction.detail}</p>`;
    scene = new SamplePreview(sceneCanvas, recipe(kind, row, col));
    lastFrame = -Infinity;
  }

  function render() {
    matrix.hidden = scenePanel.hidden = view === "balance";
    manual.hidden = view !== "balance";
    lastFrame = -Infinity;
    visibility.disconnect();
    thumbnails.clear();
    visible.clear();
    if (view === "balance") {
      manual.innerHTML = balanceTitles.map((title, index) =>
        `<details${index === 0 ? " open" : ""}><summary>${title}</summary><div>${balancePage(index)}</div></details>`).join("");
      return;
    }
    const { rows, cols, cell } = tables[view];
    matrix.innerHTML = `<table class="reaction-matrix" aria-label="${views[view]}"><thead><tr><th scope="col"><span aria-hidden="true">×</span><span class="sr-only">Contact</span></th>${cols.map(col =>
      `<th scope="col">${axisLabel(col)}</th>`).join("")}</tr></thead><tbody>${rows.map((label, row) =>
      `<tr><th scope="row">${axisLabel(label)}</th>${cols.map((colLabel, col) => {
        const reaction = cell(row, col);
        return `<td><button class="${reaction.matterEffect ? "distinct" : ""}" data-cell="${row},${col}" aria-label="${label.name}, ${colLabel.name}, ${reaction.title}" aria-pressed="false" tabindex="-1"><canvas width="144" height="102" aria-hidden="true"></canvas><span>${reaction.title}</span></button></td>`;
      }).join("")}</tr>`,
    ).join("")}</tbody></table>`;
    const kind = view;
    for (const canvas of matrix.querySelectorAll<HTMLCanvasElement>("canvas")) {
      const [row, col] = canvas.parentElement!.dataset.cell!.split(",").map(Number);
      thumbnails.set(canvas, new SamplePreview(canvas, recipe(kind, row!, col!)));
      visibility.observe(canvas);
    }
    const [row, col] = activeCell[kind];
    displayCell(kind, row, col);
  }

  tabs.innerHTML = Object.entries(views).map(([id, title]) =>
    `<button class="section-choice" data-view="${id}" aria-pressed="${id === view}">${title}</button>`).join("") +
    '<button id="codex-to-workshop" class="section-choice guide-shortcut">Atelier <span aria-hidden="true">↗</span></button>';
  tabs.onclick = event => {
    const next = (event.target as HTMLElement).closest<HTMLElement>("[data-view]")?.dataset.view as View | undefined;
    if (!next || next === view) return;
    view = next;
    for (const button of tabs.querySelectorAll("[data-view]")) button.setAttribute("aria-pressed", String(button.getAttribute("data-view") === view));
    render();
  };
  matrix.onclick = event => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-cell]")?.dataset.cell;
    if (!cell || view === "balance") return;
    const [row, col] = cell.split(",").map(Number);
    displayCell(view, row!, col!);
  };
  matrix.onkeydown = event => {
    const direction = arrows[event.key];
    const button = (event.target as HTMLElement).closest("[data-cell]");
    if (view === "balance" || !button || !direction) return;
    event.preventDefault();
    const [row, col] = activeCell[view];
    const table = tables[view];
    const y = Math.max(0, Math.min(table.rows.length - 1, row + direction[0]));
    const x = Math.max(0, Math.min(table.cols.length - 1, col + direction[1]));
    displayCell(view, y, x);
    const next = matrix.querySelector<HTMLButtonElement>(`[data-cell="${y},${x}"]`);
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  render();
  return {
    resize() { lastFrame = -Infinity; },
    paint(now: number) {
      if (!dialog.open || view === "balance" || now - lastFrame < 50) return;
      const previews = Array.from(visible).filter(preview => !reducedMotion.matches || !stills.has(preview));
      const drawScene = !reducedMotion.matches || !stills.has(scene);
      if (!drawScene && !previews.length) return;
      lastFrame = now;
      const steps = reducedMotion.matches ? 14 : 1;
      if (drawScene) {
        drawSampleGallery([scene], now, steps, "detail");
        stills.add(scene);
      }
      drawSampleGallery(previews, now, steps);
      for (const sample of previews) stills.add(sample);
    },
  };
}
