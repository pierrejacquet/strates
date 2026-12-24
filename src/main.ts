import "./style.css";
import { SamplePreview, drawSampleGallery } from "./sample-gallery.js";
import { createCodex } from "./codex.js";
import { drawAlchemyBench, drawCoreLens, drawCrystalBall, drawStrataArt } from "./strata-art.js";
import type { CrystalFinish } from "./strata-art.js";
import { controlGlyph, materialGlyph } from "./material-glyphs.js";
import { createLensPainter } from "./lens-rim.js";
import { paintLaser, paintShockWave } from "./power-effects.js";
import { discoveryRarity } from "./nuggets.js";
import { CardFoil } from "./card-foil.js";
import { exportCampaignFile } from "./campaign-file.js";
import { readCampaign } from "./campaign-store.js";
import { readSettings, writeSettings } from "./settings.js";
import { Renderer } from "./renderer.js";
import type { Camera } from "./renderer.js";
import {
  BEAM_FRAME_STRIDE, DEFAULT_SETTINGS, HEART_CAVITY_RADIUS, HEART_IMPACT, HEART_REBUILD_MAX_RADIUS, HEART_REWARD, HEIGHT, MAX_GUIDE_LENGTH, MAX_ZOOM, MIN_DRAG, NUGGET_IMPACT, PIXEL_ZOOM, ReactionFlash, SHOCK_IMPACT, SHOT_COST, STARTING_CURRENCY, SURFACE_HEIGHT, WIDTH, Material, actions, heartRebuildRadius, initialLineage,
  actionMaterial, descentThreshold, impactRadius, isPower, layerProfile, launchRadius, launchSpeed, materialDensity, materials, powerEffects, powerVariants, rockGrades, shotBreakdown, shotRecoveryTicks, startingBuild, startingMaterials, upgrades,
} from "./rules.js";
import type { Action, Build, DevSpecialties, GameSettings, Lineage, PowerUpgrade, Stats, Terrain, WorkerInput, WorkerOutput } from "./rules.js";

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <main class="field" id="field" aria-label="Plateau">
    <canvas id="terrain" aria-label="Terrain de démolition"></canvas>
    <canvas id="overlay" aria-hidden="true"></canvas>
    <div id="field-message" class="field-message" role="status">Formation des strates…</div>
    <div id="inspect" class="inspect" hidden></div>
    <div class="victory" id="victory" hidden><div class="victory-card"><span class="victory-icon">✦</span><h2>Plateau terminé</h2><p>Tous les solides d’origine ont été déblayés.</p><button id="next" class="primary">Plateau suivant ↗</button></div></div>
  </main>
  <header class="masthead">
    <div class="brand"><div class="brand-symbol">✦</div><div><h1>STRATES</h1><p id="plateau">Plateau 01</p></div></div>
    <div class="mission-head">
      <div class="counter"><span class="eyebrow">Strates détruites</span><strong id="counter">0</strong><small id="score-target">sur …</small></div>
      <div class="percent"><strong id="percent">0,00 %</strong><progress id="progress" max="1" value="0" aria-label="Progression du plateau"></progress></div>
      <small id="descent-preview" class="descent-preview" hidden></small>
      <button id="descend" class="descend-control" hidden><span aria-hidden="true">↘</span> Descendre</button>
    </div>
    <div class="top-tools">
      <button class="icon round-control" id="open-menu" aria-label="Menu de partie" title="Menu de partie">${controlGlyph("menu")}</button>
      <button class="icon round-control" id="save" aria-label="Sauvegarder" title="Sauvegarder la partie">${controlGlyph("save")}</button>
      <button class="icon text-control" id="load-replay" hidden>${controlGlyph("save")} Ouvrir une sauvegarde</button>
      <input id="replay-file" type="file" accept=".strates" hidden>
      <button class="icon" id="dev-fog" aria-label="Dev · afficher le terrain caché" aria-pressed="false" title="Dev · basculer le brouillard">Dev</button>
      <button class="icon text-control" id="leave-dev-specialties" aria-pressed="true" hidden>Quitter l’essai Dev</button>
      <button class="icon round-control" id="locate-heart" aria-label="Dev · zone de repousse du cœur" title="Zone de repousse · recliquer pour zoomer sur le cœur" hidden>${controlGlyph("heart")}</button>
      <button class="icon round-control" id="pause" aria-label="Pause" aria-pressed="false" title="Pause">${controlGlyph("pause")}</button>
      <button class="icon round-control" id="fullscreen" aria-label="Plein écran" title="Plein écran [F]">${controlGlyph("fullscreen")}</button>
    </div>
  </header>
  <footer class="hud">
    <div class="radar">
      <div class="economy" id="economy">
        <div class="economy-stats">
          <div class="reserve" title="Chaque pixel d’objectif détruit rapporte un éclat"><i class="hud-crystal" aria-hidden="true"></i><span>Éclats en réserve</span><strong id="currency"></strong></div>
          <div class="shot-quote" id="shot-quote"><span>Prochain tir</span><strong><b id="shot-price"></b> <small id="shot-unit">éclat</small></strong></div>
        </div>
      </div>
      <strong id="ball-count">0 bille</strong><span><b id="fps">—</b> i/s</span><span id="sim-load"></span><span id="status" role="status"></span>
    </div>
    <div class="hud-tools">
      <button class="icon round-control" id="view-surface" aria-label="Voir la surface" title="Voir la surface">${controlGlyph("surface")}</button>
      <button class="icon round-control" id="locate" aria-label="Repérer un solide restant" title="Repérer un solide restant">${controlGlyph("locate")}</button>
      <button class="icon round-control" id="recenter" aria-label="Recentrer sur la cavité" title="Recentrer sur la cavité">${controlGlyph("center")}</button>
      <button class="icon round-control" id="pixel-zoom" aria-label="Zoom pixel" aria-pressed="false" title="Zoom pixel [Z]">${controlGlyph("grid")}</button>
      <button class="icon round-control" id="burst-fire" aria-label="Mode rafale" aria-pressed="false" title="Rafale [B] · maintenir la fronde tendue">${controlGlyph("burst")}</button>
      <button id="open-nuggets" class="icon nugget-control" hidden title="Choisir une découverte" aria-label="Pépites">
        <span class="nugget-balance" aria-hidden="true"><i>✦</i><strong id="nugget-count">0</strong><span id="nugget-target"></span></span>
      </button>
      <button id="open-codex" class="icon codex-trigger" title="Codex [C]">Codex</button>
      <button id="open-workshop" class="primary forge-trigger">Atelier <kbd>E</kbd></button>
    </div>
  </footer>
    <dialog id="nugget-menu" class="game-menu nugget-menu" aria-labelledby="nugget-heading">
      <div class="draft-heading"><h2 id="nugget-heading" tabindex="-1" autofocus>Découvertes</h2><span id="draft-balance"></span></div>
      <div id="nugget-choices" class="nugget-choices"></div>
      <div id="nugget-bind" class="nugget-bind" hidden></div>
      <p id="nugget-status" role="status"></p>
      <button id="close-nuggets" class="icon round-control draft-close" aria-label="Reprendre la partie" title="Reprendre [Échap]"><span class="cross-mark" aria-hidden="true"></span></button>
    </dialog>
    <dialog id="descent-menu" class="game-menu" aria-labelledby="descent-heading">
      <h2 id="descent-heading"></h2>
      <p>Cette couche sera refermée et les billes en vol seront perdues. Tu emportes ton build et tes éclats. Le tir d’arrivée est offert.</p>
      <div class="menu-buttons">
        <button id="stay-here" class="icon text-control" autofocus>Rester ici</button>
        <button id="confirm-descent" class="primary">Descendre ↘</button>
      </div>
    </dialog>
    <dialog id="game-menu" class="game-menu" aria-label="Menu de partie">
      <div id="game-menu-main">
        <h2>Partie</h2>
        <button id="resume-game" class="primary">Reprendre</button>
        <button id="open-settings" class="icon text-control">Paramètres</button>
        <button id="export-save" class="icon text-control">Exporter la sauvegarde</button>
        <button id="ask-restart" class="icon text-control">Recommencer</button>
      </div>
      <div id="settings-panel" hidden>
        <h2>Paramètres</h2>
        <label class="setting-toggle">
          <input id="setting-ball-collisions" type="checkbox">
          <span><strong>Collisions entre billes</strong><small>Les billes rebondissent les unes contre les autres au lieu de se traverser.</small></span>
        </label>
        <div class="confirm-actions">
          <button id="reset-settings" class="icon text-control">Par défaut</button>
          <button id="close-settings" class="primary">Retour</button>
        </div>
      </div>
      <div id="restart-confirmation" hidden>
        <h2>Recommencer la partie ?</h2>
        <p>Le plateau, les éclats et l’atelier seront remis à zéro.</p>
        <div class="confirm-actions">
          <button id="cancel-restart" class="icon text-control">Annuler</button>
          <button id="confirm-restart" class="primary">Confirmer</button>
        </div>
      </div>
      <p id="menu-status" role="status"></p>
    </dialog>
    <dialog id="workshop" class="workshop" aria-label="Atelier de la bille">
      <header class="workshop-title forge-title">
        <h2>Atelier</h2>
        <nav class="workshop-tabs" aria-label="Raccourcis de l’atelier">
          <button id="workshop-to-nuggets" class="section-choice"><span aria-hidden="true">✦</span> Découvertes</button>
          <button id="workshop-to-codex" class="section-choice">Codex <span aria-hidden="true">↗</span></button>
          <button class="icon" id="dev-materials" aria-pressed="false" aria-label="Mode dev" title="Révéler les matières">Dev</button>
        </nav>
        <button class="icon round-control" id="close-workshop" aria-label="Fermer l’atelier" title="Fermer [Échap]"><span class="cross-mark" aria-hidden="true"></span></button>
      </header>
      <div class="workshop-map">
        <canvas id="bench-art" aria-hidden="true"></canvas>
        <canvas id="workshop-minerals" width="1000" height="420" aria-hidden="true"></canvas>
        <section class="workshop-chain" aria-labelledby="reaction-title">
          <div class="map-heading"><h3 id="reaction-title">Réactions par matière</h3></div>
          <div id="chain" class="chains" tabindex="0" aria-label="Chaînes de réactions"></div>
        </section>
        <section class="workshop-actions" aria-labelledby="action-title">
          <div class="map-heading"><h3 id="action-title">Stats de la bille</h3></div>
          <div class="ball-specimen">
            <div class="ball-optic" aria-hidden="true">
              <canvas id="core-lens" width="384" height="384"></canvas>
              <canvas id="core-crystal" width="384" height="384"></canvas>
            </div>
            <dl id="ball-stats" class="ball-traits"></dl>
          </div>
          <h3 id="catalog-title" class="workshop-effects-title">Effets acquis</h3>
          <p id="effects-empty" class="effects-empty">Les effets choisis dans les Découvertes apparaissent ici.</p>
          <div id="catalog" class="catalog"></div>
        </section>
      </div>
      <p id="feedback" class="feedback workshop-status" aria-live="polite"></p>
      <canvas id="action-ghost" class="action-ghost" width="160" height="160" aria-hidden="true" hidden></canvas>
      <div id="action-detail" class="action-detail" role="tooltip" hidden></div>
    </dialog>
    <dialog id="codex" class="workshop codex" aria-label="Codex des strates">
      <header class="workshop-title forge-title">
        <canvas class="strata-art" width="760" height="280" aria-hidden="true"></canvas>
        <h2>Codex des strates</h2>
        <button class="icon round-control" id="close-codex" aria-label="Fermer le codex" title="Fermer [Échap]"><span class="cross-mark" aria-hidden="true"></span></button>
      </header>
      <div class="codex-body">
        <nav class="codex-tabs" aria-label="Sections du codex"></nav>
        <section class="codex-scene" id="codex-scene" aria-label="Démonstration de la réaction">
          <div class="codex-optic"><canvas width="288" height="204" aria-hidden="true"></canvas></div>
          <div class="codex-note" id="codex-note" aria-live="polite"></div>
        </section>
        <div class="codex-table-scroll" id="codex-matrix" tabindex="0" aria-label="Matrice des interactions"></div>
        <section class="codex-manual" id="codex-manual" aria-label="Règles et équilibrage"></section>
      </div>
    </dialog>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const number = new Intl.NumberFormat("fr-FR");
const percent = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 2, minimumFractionDigits: 2 });
const terrain = $<HTMLCanvasElement>("terrain");
const overlay = $<HTMLCanvasElement>("overlay");
const context = overlay.getContext("2d")!;
const field = $("field");
field.title = "Glisser depuis une cavité puis relâcher pour tirer à l’opposé du geste.";
const workshop = $<HTMLDialogElement>("workshop");
const gameMenu = $<HTMLDialogElement>("game-menu");
const descentMenu = $<HTMLDialogElement>("descent-menu");
const nuggetMenu = $<HTMLDialogElement>("nugget-menu");
const codex = $<HTMLDialogElement>("codex");
const reactionGuide = createCodex(codex, requestDevSpecialties);
const modalOpen = () => workshop.open || gameMenu.open || codex.open || descentMenu.open || nuggetMenu.open;
document.querySelectorAll<HTMLCanvasElement>(".strata-art").forEach((canvas, i) => drawStrataArt(canvas, 431 + i * 277));
const benchArt = $<HTMLCanvasElement>("bench-art");
drawStrataArt($<HTMLCanvasElement>("workshop-minerals"), 881);
const coreLens = $<HTMLCanvasElement>("core-lens");
const coreCrystal = $<HTMLCanvasElement>("core-crystal");
const coreOptic = coreLens.parentElement!;
drawCoreLens(coreLens);
new ResizeObserver(() => {
  const bounds = benchArt.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const dpr = Math.min(1.65, window.devicePixelRatio || 1);
  benchArt.width = Math.round(bounds.width * dpr);
  benchArt.height = Math.round(bounds.height * dpr);
  const divider = catalogPanel.getBoundingClientRect().left - bounds.left;
  drawAlchemyBench(benchArt, divider * dpr, dpr);
}).observe(benchArt);
const DEFAULT_ZOOM = 8.5;
const scene: Camera = { x: WIDTH / 2, y: HEIGHT / 2, zoom: DEFAULT_ZOOM };
const chain = $("chain");
const catalog = $("catalog");
const catalogPanel = catalog.closest<HTMLElement>(".workshop-actions")!;
const build: Build = structuredClone(startingBuild);
const lineage: Lineage = { ...initialLineage };
const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
const send = (payload: WorkerInput) => worker.postMessage(payload);
let gameSettings = readSettings();
const mode = new URLSearchParams(location.search);
const replay = mode.has("relecture");
const effectsPreview = mode.get("apercu") === "effets";
Renderer.classicLens = effectsPreview && mode.get("lentille") === "classique";
const benchCount = replay ? 0 : Number(mode.get("billes") ?? "0");
const frameSamples: number[] = [];
let sampleStart = Infinity;
let renderer: Renderer | undefined;
try { renderer = new Renderer(terrain); } catch (error) {
  $("field-message").textContent = error instanceof Error ? error.message : String(error);
}
let devMaterials = false;
let devSpecialties: DevSpecialties | undefined;
let configPending = false;
let marker: { x: number; y: number } | null = null;
let nuggetFlashes: { x: number; y: number; time: number; count: number }[] = [];
let reactionFlashes: { kind: ReactionFlash; x: number; y: number; ex: number; ey: number; time: number }[] = [];
let beams: Float32Array<ArrayBufferLike> = new Float32Array(0);
type Discovery = Action | keyof Lineage;
let nuggetPending: Discovery | null = null;
let draftSelection: Discovery | null = null;
let draftMaterial: Terrain | undefined;
let draftPreviews: SamplePreview[] = [];
let lastDraftFrame = -Infinity;
let draftFromWorkshop = false;
let draftRevealTimer = 0;
let pendingUpgrade: PowerUpgrade | undefined;
let unlockingDraft: "field" | "workshop" | undefined;
let draftAvailable = false;
let draftPresented = false;
const cardFoil = new CardFoil();
let corePointer: PointerEvent | undefined;
let lastCoreFrame = -Infinity;
let coreFinish: CrystalFinish = { diameter: launchRadius(0) * 2, tier: 0, hue: 75 };
coreOptic.onpointermove = event => {
  if (event.pointerType !== "touch" && !reduceMotion.matches) corePointer = event;
};
coreOptic.onpointerleave = () => {
  corePointer = undefined;
  cardFoil.dim(coreOptic);
};
let draftPointer: { slot: HTMLElement; card: HTMLButtonElement; face: HTMLElement; x: number; y: number } | undefined;
let ready = false;
let paused = replay;
let waiting = false;
let cursor: { x: number; y: number } | null = null;
let pull: { x: number; y: number; origin: { x: number; y: number }; pointer: number; burstAt: number; fired: boolean } | null = null;
let burstEnabled = false;
let shotPending = false;
let validOrigin = false;
let inspected: { x: number; y: number; request: number } | null = null;
let nextInspect = 0;
let inspectRequest = 0;
let overviewZoom = DEFAULT_ZOOM;
let restartWaiting = false;
let lastFrame = 0;
let impactBurst = new Float32Array(0) as Float32Array<ArrayBufferLike>;
let impactTime = -Infinity;
let vaporFlashes: { x: number; y: number; time: number }[] = [];
let nextRequest = 0;
let averageFrame = 16.7;
let lastLabel = 0;
let lastPreview = -Infinity;
let tooltipAnchor: HTMLElement | null = null;
type Lens = { button: HTMLElement; preview: SamplePreview };
const lenses = new Map<Action, Lens>();
let visibleLenses: Lens[] = [];
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
let lastStats: Stats = {
  level: 1, seed: 0, target: 0, destroyed: 0, total: 0, currency: STARTING_CURRENCY, shotCost: SHOT_COST,
  shotsFired: 0, descentReady: false, arrivalShot: false, nuggets: 0, nuggetOffers: [], powers: {}, trialShot: false,
  draft: { price: 8, opened: false, complete: false }, debt: 0,
  balls: 0, active: 0, tickMs: 0, ticks: 0, touched: [], earned: [], legacyActions: [],
};
let drag: { action: Action; from: number; fromMaterial: Terrain; pointer: number; x: number; y: number; active: boolean } | undefined;

const usable = (material: Terrain) => devMaterials || lastStats.touched.includes(material);
const isAction = (choice: Discovery): choice is Action => Object.hasOwn(actions, choice);
const setFeedback = (message: string) => { $("feedback").textContent = message; };

function submitBuild(next: Build) {
  if (!ready || configPending) return;
  configPending = true;
  send({ kind: "build", build: next });
}

function renderChain() {
  hideActionDetail();
  const railOffsets = new Map(Array.from(chain.querySelectorAll<HTMLElement>(".chain-row[data-material]"), row =>
    [row.dataset.material, row.querySelector<HTMLElement>(".chain-rail")!.scrollLeft]));
  const chainOffset = chain.scrollTop;
  const slot = (i: number, last = false) => `<div class="chain-link${last ? " chain-end" : ""}" data-slot="${i}" aria-hidden="true"><span></span></div>`;
  const known = startingMaterials.filter(id => usable(id) || build[id]?.length);
  const remaining = startingMaterials.length - known.length;
  const hidden = remaining ? `<p class="unexplored-matter" title="Une bille doit toucher une matière pour la révéler."><span class="sealed-specimen" aria-hidden="true"><i></i></span>${remaining} matière${remaining > 1 ? "s" : ""} à découvrir</p>` : "";
  chain.innerHTML = known.map(id => {
    const list = build[id] ?? [];
    const root = `<span class="chain-root"><span class="root-crystal">${materialGlyph(id)}</span><strong>${materials[id].name}</strong></span>`;
    const steps = list.map((name, i) => {
      const action = actions[name];
      return slot(i) + `<div class="step" data-index="${i}" data-preview="${name}" style="--action:${action.color}">
      <span class="action-glyph" aria-hidden="true">${action.glyph}</span>
      <strong>${action.name}</strong><div class="node-controls">
      <button data-up="${i}" title="Avancer ${action.name}" aria-label="Avancer ${action.name}" ${i === 0 ? "disabled" : ""}><span class="left-mark" aria-hidden="true"></span></button>
      <button data-down="${i}" title="Reculer ${action.name}" aria-label="Reculer ${action.name}" ${i === list.length - 1 ? "disabled" : ""}><span class="left-mark right-mark" aria-hidden="true"></span></button></div></div>`;
    }).join("");
    const rail = list.length
      ? `<div class="chain-rail" data-charged="true" tabindex="0" aria-label="Réaction sur ${materials[id].name.toLowerCase()}">${steps}${slot(list.length, true)}</div>`
      : `<div class="chain-rail" aria-label="Aucun effet sur ${materials[id].name.toLowerCase()}"></div>`;
    return `<div class="chain-row" data-material="${id}" style="--type:${materials[id].color}">${root}${rail}</div>`;
  }).join("") + hidden;
  chain.scrollTop = chainOffset;
  for (const row of chain.querySelectorAll<HTMLElement>(".chain-row[data-material]")) {
    row.querySelector<HTMLElement>(".chain-rail")!.scrollLeft = railOffsets.get(row.dataset.material) ?? 0;
  }
}

function renderCatalog() {
  const visible = (Object.keys(actions) as Action[]).filter(id =>
    actionMaterial(build, id) !== undefined || lastStats.legacyActions.includes(id) || (isPower(id) && lastStats.powers[id]));
  $("effects-empty").hidden = visible.length > 0;
  catalog.hidden = visible.length === 0;
  if (!visible.length) {
    catalog.replaceChildren();
    visibleLenses = [];
    return;
  }
  const onBench = new Set(visible);
  for (const child of catalog.querySelectorAll<HTMLElement>("[data-action]")) {
    if (!onBench.has(child.dataset.action as Action)) child.remove();
  }
  const next = visible.map((id, index) => {
    let lens = lenses.get(id);
    if (!lens) {
      const action = actions[id];
      const button = document.createElement("div");
      button.className = "catalog-action";
      button.tabIndex = 0;
      button.dataset.action = button.dataset.preview = id;
      button.style.setProperty("--action", action.color);
      button.innerHTML = `<canvas class="action-lens" width="160" height="160" aria-hidden="true"></canvas><strong>${action.name}</strong>
        <small class="effect-binding"></small><small class="effect-variants" hidden></small>`;
      const canvas = button.querySelector("canvas")!;
      lens = {
        button,
        preview: new SamplePreview(canvas, { kind: "action", action: id }, index * 7 % 27, createLensPainter(canvas, id)),
      };
      lenses.set(id, lens);
    }
    const owner = actionMaterial(build, id);
    const power = isPower(id) ? lastStats.powers[id] : undefined;
    const variants = isPower(id) ? power?.upgrades?.map(key => powerVariants[id]?.[key]?.name).filter(Boolean).join(" · ") : undefined;
    const binding = owner === undefined ? "À lier" : materials[owner].name;
    lens.button.querySelector(".effect-binding")!.textContent = power ? `${binding} · Rang ${power.rank}` : binding;
    const specialization = lens.button.querySelector<HTMLElement>(".effect-variants")!;
    specialization.textContent = variants ?? "";
    specialization.hidden = !variants;
    if (catalog.children[index] !== lens.button) catalog.insertBefore(lens.button, catalog.children[index] ?? null);
    return lens;
  });
  if (next.length !== visibleLenses.length || next.some((lens, index) => lens !== visibleLenses[index])) lastPreview = -Infinity;
  visibleLenses = next;
}


function hideActionDetail() {
  tooltipAnchor?.removeAttribute("aria-describedby");
  tooltipAnchor = null;
  $("action-detail").hidden = true;
}

function showActionDetail(anchor: HTMLElement) {
  if (anchor === tooltipAnchor || drag?.active) return;
  hideActionDetail();
  const id = anchor.dataset.preview as Action;
  const panel = $("action-detail");
  tooltipAnchor = anchor;
  const action = actions[id];
  const owner = actionMaterial(build, id);
  const rank = isPower(id) ? lastStats.powers[id]?.rank ?? 1 : 0;
  const upgrades = isPower(id) ? lastStats.powers[id]?.upgrades?.map(upgrade => powerVariants[id]?.[upgrade]?.name).join(" · ") : undefined;
  const tier = isPower(id) ? `<small>Rang ${rank} · ${upgrades || powerEffects[id][rank - 1]}</small>` : "";
  panel.style.setProperty("--action", action.color);
  panel.innerHTML = `<strong>${action.name} ${tier}</strong><p>${action.detail}</p>${owner === undefined ? "" : `<span>${materials[owner].name}</span>`}`;
  panel.hidden = false;
  anchor.setAttribute("aria-describedby", "action-detail");
  const rect = anchor.getBoundingClientRect();
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left + (rect.width - w) / 2));
  const top = rect.bottom + h + 12 < window.innerHeight ? rect.bottom + 8 : Math.max(8, rect.top - h - 8);
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

function renderBallStats() {
  const diameter = launchRadius(lineage.diameter) * 2;
  const details: Record<keyof Lineage, [string, string?]> = {
    diameter: [number.format(diameter), "cellule"],
    speed: [number.format(launchSpeed(lineage.speed)), "cellule/pas"],
    cadence: [number.format(shotRecoveryTicks(lineage.cadence)), "pas entre tirs"],
    power: lineage.power ? [String(impactRadius(lineage.power)), "cell. de rayon"] : ["Ciblé"],
    thermalMass: [`×${number.format(1 + .5 * lineage.thermalMass)}`],
    conduction: [`+${number.format(lineage.conduction * 7.5)}`, "pts de transfert"],
  };
  $("ball-stats").innerHTML = (Object.keys(details) as (keyof Lineage)[]).map(key => {
    const stat = upgrades[key];
    const [value, unit] = details[key];
    return `<div class="ball-trait" data-earned="${lineage[key] > 0}" title="${stat.detail}">
      <dt><i aria-hidden="true">${stat.glyph}</i> ${key === "cadence" ? "Délai de tir" : key === "power" ? "Impact" : key === "diameter" ? "Diamètre" : stat.label}</dt>
      <dd><strong>${value}</strong>${unit ? ` <span>${unit}</span>` : ""}<small>${lineage[key] ? `Rang ${lineage[key]}` : "Base"}</small></dd>
    </div>`;
  }).join("");
  const equipped = new Set(Object.values(build).flat());
  const pigments: Partial<Record<Action, number>> = {
    ignite: 25, freeze: 193, poison: 110, arc: 220, laser: 319, magnet: 272, shock: 47, gravity: 246,
  };
  let toneX = 0;
  let toneY = 0;
  let strength = Object.values(lineage).reduce((total, rank) => total + rank, equipped.size);
  for (const effect of equipped) {
    const powerRank = isPower(effect) ? lastStats.powers[effect]?.rank ?? 1 : 1;
    strength += powerRank - 1;
    const hue = pigments[effect];
    if (hue === undefined) continue;
    const angle = hue * Math.PI / 180;
    toneX += Math.cos(angle) * powerRank;
    toneY += Math.sin(angle) * powerRank;
  }
  coreFinish = {
    diameter,
    tier: Math.min(3, Math.ceil(strength / 3)),
    hue: Math.hypot(toneX, toneY) > .3 ? Math.atan2(toneY, toneX) * 180 / Math.PI : 75 + Math.min(48, strength * 8),
  };
  drawCrystalBall(coreCrystal, coreFinish, reduceMotion.matches ? 0 : performance.now());
}

function dropTarget(x: number, y: number) {
  const hit = document.elementFromPoint(x, y);
  const target = hit?.closest<HTMLElement>("[data-index], [data-slot]") ??
    hit?.closest(".chain-row[data-material]")?.querySelector<HTMLElement>(".chain-end");
  return target && chain.contains(target) &&
    Number(target.closest<HTMLElement>("[data-material]")?.dataset.material) === drag?.fromMaterial ? target : null;
}

function finishDrag(event?: PointerEvent) {
  if (!drag || (event && drag.pointer !== event.pointerId)) return;
  const current = drag;
  $("action-ghost").hidden = true;
  chain.classList.remove("dragover");
  chain.querySelector(".drop-target")?.classList.remove("drop-target");
  const target = current.active && event?.type === "pointerup" ? dropTarget(event.clientX, event.clientY) : null;
  drag = undefined;
  if (!target) return;
  const index = Number(target.dataset.index ?? target.dataset.slot);
  const at = target.dataset.index !== undefined && event!.clientX > target.getBoundingClientRect().left + target.offsetWidth / 2 ? index + 1 : index;
  const ordered = [...(build[current.fromMaterial] ?? [])];
  const [action] = ordered.splice(current.from, 1);
  if (!action) return;
  ordered.splice(at > current.from ? at - 1 : at, 0, action);
  submitBuild({ ...build, [current.fromMaterial]: ordered });
}

function updateStats(stats: Stats) {
  const old = lastStats;
  lastStats = stats;
  $("locate-heart").hidden = !renderer?.fogDisabled || !stats.devHeart;
  const { draft, nuggets } = stats;
  const hasChoices = Boolean(stats.nuggetOffers.length || stats.passiveOffer);
  const waitingForDraft = !hasChoices && !draft.complete;
  const progressButton = $("open-nuggets");
  progressButton.hidden = !stats.level || !(waitingForDraft || hasChoices || nuggets);
  const requirements = draftRequirements(stats);
  draftAvailable = !requirements && !devSpecialties;
  if (!draftAvailable) draftPresented = false;
  for (const id of ["open-nuggets", "workshop-to-nuggets"]) {
    $(id).setAttribute("aria-disabled", String(Boolean(requirements)));
    $(id).title = requirements || (hasChoices ? "Choisir une découverte" : `Tirage · ✦ ${number.format(draft.price)}`);
  }
  const balance = number.format(nuggets);
  const target = number.format(draft.price);
  $("nugget-count").textContent = balance;
  $("nugget-target").textContent = waitingForDraft ? `/ ${target}` : "";
  progressButton.setAttribute("aria-label", `Pépites ${balance}${waitingForDraft ? ` sur ${target}` : ""} · ${requirements || "Tirage disponible"}`);
  if (nuggets > old.nuggets && old.seed === stats.seed) {
    progressButton.animate([
      { transform: "scale(1)", boxShadow: "0 0 0 #f6d78e00" },
      { transform: reduceMotion.matches ? "scale(1)" : "scale(1.13)", boxShadow: "0 0 14px #f6d78e8a" },
      { transform: "scale(1)", boxShadow: "0 0 0 #f6d78e00" },
    ], { duration: 540 });
  }
  const ratio = stats.target ? stats.destroyed / stats.target : 0;
  $("counter").textContent = number.format(stats.destroyed);
  $("score-target").textContent = `sur ${number.format(stats.target)}`;
  $("percent").textContent = percent.format(ratio);
  $<HTMLProgressElement>("progress").value = ratio;
  $("ball-count").textContent = `${number.format(stats.balls)} bille${stats.balls > 1 ? "s" : ""}`;
  if (old.shotCost !== stats.shotCost || old.currency !== stats.currency || old.debt !== stats.debt || old.shotsFired !== stats.shotsFired ||
      old.seed !== stats.seed || old.trialShot !== stats.trialShot || old.arrivalShot !== stats.arrivalShot) renderEconomy();
  if (stats.currency >= stats.shotCost && old.currency < old.shotCost && $("status").dataset.funds === "low") {
    $("status").textContent = "";
    delete $("status").dataset.funds;
  }
  $("sim-load").textContent = `${stats.active} blocs actifs · ${stats.tickMs.toFixed(1)} ms/pas`;
  $("plateau").textContent = `${String(stats.level).padStart(2, "0")} · ${layerProfile(stats.level).name}`;
  $("victory").hidden = !stats.target || stats.destroyed < stats.target;
  $("descend").hidden = !stats.descentReady || stats.destroyed >= stats.target;
  const preview = $("descent-preview");
  preview.hidden = stats.descentReady || (!stats.heart && stats.destroyed < 64);
  if (!preview.hidden) preview.textContent = stats.heart === "buried" ? "Trouver le cœur enfoui" : stats.heart === "revealed"
    ? "Briser le cœur" : `Descente · ${number.format(stats.destroyed)} / ${number.format(descentThreshold(stats.level, stats.target))}`;
  if (workshop.open && (old.touched.length !== stats.touched.length || old.level !== stats.level)) renderChain();
}

function renderEconomy() {
  const { currency, shotCost, shotsFired, arrivalShot, trialShot } = lastStats;
  const quote = shotBreakdown(build, lineage, shotsFired, lastStats.powers);
  $("currency").textContent = number.format(currency);
  $("shot-price").textContent = number.format(shotCost);
  $("shot-price").hidden = arrivalShot || trialShot;
  $("shot-unit").textContent = arrivalShot || trialShot ? "offert" : shotCost === 1 ? "éclat" : "éclats";
  $("shot-quote").title = arrivalShot ? "Tir d’arrivée offert" : trialShot ? "Tir d’essai de la découverte"
    : `Base ${quote.base} · Tirs effectués +${quote.escalation} · Améliorations +${quote.upgrades}`;
  $("economy").classList.toggle("unaffordable", currency < shotCost);
  $("economy").classList.toggle("free-shot", arrivalShot || trialShot);
  $("currency").parentElement!.title = lastStats.debt ?
    `Renforcement en vol · ${number.format(lastStats.debt)} éclats à rembourser en creusant` : "Chaque pixel d’objectif détruit rapporte un éclat";
}

const draftEffects: Record<Action, string> = {
  ignite: "Embrase la bille", split: "Deux billes si la taille le permet", accelerate: "Accélère la bille",
  magnet: "Attire et fait tourner les billes", pierce: "Traverse le collant", freeze: "Givre la bille",
  shock: "Charge le choc suivant", ricochet: "Conserve la vitesse au rebond", gravity: "Attire dans le sens du tir",
  poison: "Gagne les solides voisins", arc: "Frappe les parois proches", laser: "Perce, vaporise et se réfléchit",
  vortex: "Attire l’eau et la vapeur",
};
const rarityLabels = { common: "Commune", rare: "Rare", legendary: "Légendaire" };

function renderNuggetChoices() {
  const offers: { id: Discovery; upgrade?: PowerUpgrade }[] = [...lastStats.nuggetOffers];
  if (lastStats.passiveOffer) offers.push({ id: lastStats.passiveOffer });
  $("draft-balance").textContent = `✦ ${number.format(lastStats.nuggets)}`;
  const cards = lastStats.draftCards ?? offers.map(offer => ({ ...offer, rarity: discoveryRarity(offer.id, offer.upgrade) }));
  $("nugget-choices").innerHTML = cards.map(({ id, upgrade, rarity }) => {
    const effect = isAction(id) ? actions[id] : undefined;
    const stat = !isAction(id) ? upgrades[id] : undefined;
    const owner = isAction(id) ? actionMaterial(build, id) : undefined;
    const rank = isAction(id) && isPower(id) ? lastStats.powers[id]?.rank ?? 0 : 0;
    const nextRank = owner === undefined ? Math.max(rank, 1) : rank + 1;
    const variants = isAction(id) && isPower(id) ? powerVariants[id] : undefined;
    const variant = upgrade ? variants?.[upgrade] : undefined;
    const tier = isAction(id) && isPower(id) ? owner !== undefined && variants ? "Spécialisation" : powerEffects[id][nextRank - 1] : "";
    const color = effect?.color ?? "#bce4a0";
    const label = variant?.name ?? effect?.name ?? stat?.label;
    const category = stat ? "Passif" : variant ? "Spécialisation" : "Effet";
    return `<div class="draft-slot"><button class="nugget-choice" data-discovery="${id}" style="--power:${color}"
      ${upgrade ? `data-upgrade="${upgrade}"` : ""} data-rarity="${rarity}" aria-pressed="false" title="${variant?.detail ?? effect?.detail ?? stat?.detail}"><span class="draft-face">
      <span class="draft-art">${effect ? `<canvas width="170" height="152" data-draft-preview="${id}" ${upgrade ? `data-preview-upgrade="${upgrade}"` : ""} aria-hidden="true"></canvas>` : `<i aria-hidden="true">${stat?.glyph}</i>`}</span>
      <span class="draft-rune" aria-hidden="true">${owner !== undefined ? materialGlyph(owner) : stat ? '◉' : '◇'}</span>
      <span class="draft-copy"><span class="draft-kind">${category}</span><strong>${label}</strong>
      <small>${variant ? `${effect?.name} · ${variant.detail}` : tier || (isAction(id) ? draftEffects[id] : `Rang ${lineage[id] + 1}`)}</small></span>
      <span class="draft-rarity">${rarityLabels[rarity]}</span></span></button></div>`;
  }).join("");
  for (const [index, slot] of Array.from($("nugget-choices").querySelectorAll<HTMLElement>(".draft-slot")).entries()) {
    const card = slot.querySelector<HTMLButtonElement>(".nugget-choice")!;
    const face = card.querySelector<HTMLElement>(".draft-face")!;
    slot.style.setProperty("--deal-delay", `${index * 65}ms`);
    const tiltCard = (event: PointerEvent) => {
      if (event.pointerType === "touch" || card.disabled || reduceMotion.matches || draftRevealTimer) return;
      draftPointer = { slot, card, face, x: event.clientX, y: event.clientY };
    };
    slot.onpointerenter = slot.onpointermove = tiltCard;
    slot.onpointerleave = () => {
      if (draftPointer?.slot === slot) draftPointer = undefined;
      delete card.dataset.tracking;
      card.style.removeProperty("--tilt-x");
      card.style.removeProperty("--tilt-y");
      cardFoil.dim(face);
    };
  }
  draftPreviews = Array.from($("nugget-choices").querySelectorAll<HTMLCanvasElement>("canvas"), (canvas, index) =>
    new SamplePreview(canvas, { kind: "action", action: canvas.dataset.draftPreview as Action,
      ...(canvas.dataset.previewUpgrade ? { upgrade: canvas.dataset.previewUpgrade as PowerUpgrade } : {}) }, index * 6));
  lastDraftFrame = -Infinity;
  renderDraftBinding();
}

function draftRequirements(stats: Stats) {
  if (stats.nuggetOffers.length || stats.passiveOffer) return "";
  const gate = stats.draft;
  if (gate.complete) return "Découvertes épuisées pour les matières rencontrées";
  const missing = gate.price - stats.nuggets;
  if (missing <= 0) return "";
  return `${number.format(missing)} pépite${missing > 1 ? "s" : ""} à trouver`;
}

function paintDraftHover() {
  const pointer = draftPointer;
  draftPointer = undefined;
  if (!pointer || !pointer.slot.isConnected || draftRevealTimer) return;
  const bounds = pointer.slot.getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (pointer.x - bounds.left) / bounds.width));
  const y = Math.max(0, Math.min(1, (pointer.y - bounds.top) / bounds.height));
  pointer.card.dataset.tracking = "true";
  pointer.card.style.setProperty("--tilt-x", `${(0.5 - y) * 16}deg`);
  pointer.card.style.setProperty("--tilt-y", `${(x - 0.5) * 20}deg`);
  cardFoil.paint(pointer.face, x, y);
}

function renderDraftBinding() {
  const pane = $("nugget-bind");
  for (const button of $("nugget-choices").querySelectorAll<HTMLElement>("[data-discovery]")) {
    button.setAttribute("aria-pressed", String(button.dataset.discovery === draftSelection));
  }
  const selectingMaterial = draftSelection !== null && isAction(draftSelection);
  pane.hidden = !selectingMaterial;
  if (!selectingMaterial) { pane.replaceChildren(); return; }
  const action = draftSelection as Action;
  const targets = startingMaterials.filter(id => usable(id) && (build[id]?.length ?? 0) < 10);
  pane.innerHTML = targets.length ? `<small>Lier définitivement à</small><div class="draft-materials" role="group" aria-label="Lier ${actions[action].name} à une matière">
    ${targets.map(id => `<button data-bind="${id}" title="Lier définitivement à ${materials[id].name}" ${nuggetPending ? "disabled" : ""} style="--type:${materials[id].color}">${materialGlyph(id)}<span>${materials[id].name}</span></button>`).join("")}</div>`
    : "<small>Aucune matière disponible. Touche une nouvelle matière pour la découvrir.</small>";
}

function revealDiscovery(choice: Discovery, upgrade?: PowerUpgrade) {
  const card = $("nugget-choices").querySelector<HTMLButtonElement>(`[data-discovery="${choice}"]${upgrade ? `[data-upgrade="${upgrade}"]` : ""}`);
  const finish = () => {
    draftRevealTimer = 0;
    delete nuggetMenu.dataset.revealing;
    draftSelection = null;
    draftMaterial = undefined;
    if (!lastStats.nuggetOffers.length && !lastStats.passiveOffer && nuggetMenu.open) {
      if (!draftFromWorkshop) $("status").textContent = $("nugget-status").textContent;
      nuggetMenu.close();
      return;
    }
    renderNuggetChoices();
    if (nuggetMenu.open) $("nugget-heading").focus({ preventScroll: true });
  };
  if (!card || reduceMotion.matches || !nuggetMenu.open) { finish(); return; }
  nuggetMenu.dataset.revealing = "true";
  $("nugget-bind").hidden = true;
  card.dataset.revealed = "true";
  const particles = Array.from({ length: 14 }, (_, i) => {
    const angle = i * Math.PI * 2 / 14;
    const distance = 55 + (i % 5) * 11;
    return `<i style="--spark-x:${Math.cos(angle) * distance}px;--spark-y:${Math.sin(angle) * distance}px;--spark-delay:${i % 4 * 29}ms"></i>`;
  });
  card.querySelector(".draft-face")?.insertAdjacentHTML("beforeend", `<span class="draft-sparks" aria-hidden="true">${particles.join("")}</span>`);
  draftRevealTimer = window.setTimeout(finish, 690);
}

function world(clientX: number, clientY: number) {
  const rect = overlay.getBoundingClientRect();
  return {
    x: (clientX - rect.left - rect.width / 2) / scene.zoom + scene.x,
    y: (clientY - rect.top - rect.height / 2) / scene.zoom + scene.y,
  };
}

function screen(x: number, y: number) {
  return {
    x: (x - scene.x) * scene.zoom + overlay.clientWidth / 2,
    y: (y - scene.y) * scene.zoom + overlay.clientHeight / 2,
  };
}

function syncPause() {
  pull = null;
  $("inspect").hidden = true;
  send({ kind: "pause", paused: paused || modalOpen() });
}

function zoom(factor: number, cx?: number, cy?: number) {
  const anchor = cx === undefined || cy === undefined ? undefined : world(cx, cy);
  scene.zoom = Math.max(fitZoom(), Math.min(MAX_ZOOM, scene.zoom * factor));
  if (anchor && cx !== undefined && cy !== undefined) {
    const next = world(cx, cy);
    scene.x += anchor.x - next.x;
    scene.y += anchor.y - next.y;
  }
  boundCamera();
  $("pixel-zoom").setAttribute("aria-pressed", String(scene.zoom >= PIXEL_ZOOM));
}

function togglePixelZoom() {
  if (pull) return;
  if (scene.zoom >= PIXEL_ZOOM) {
    zoom(overviewZoom / scene.zoom);
  } else {
    overviewZoom = scene.zoom;
    if (inspected) {
      scene.x = inspected.x + 0.5;
      scene.y = inspected.y + 0.5;
    }
    zoom(PIXEL_ZOOM / scene.zoom);
  }
}

function fitZoom() {
  return Math.max(overlay.clientWidth / WIDTH, overlay.clientHeight / HEIGHT);
}

function boundCamera() {
  const halfW = Math.min(WIDTH / 2, overlay.clientWidth / scene.zoom / 2);
  const halfH = Math.min(HEIGHT / 2, overlay.clientHeight / scene.zoom / 2);
  const margin = 52 / scene.zoom;
  scene.x = Math.min(WIDTH - halfW + margin, Math.max(halfW - margin, scene.x));
  scene.y = Math.min(HEIGHT - halfH + margin, Math.max(halfH - Math.max(112, margin), scene.y));
  app.classList.toggle("surface-view", scene.y - halfH < 0);
}

function center() {
  scene.x = WIDTH / 2;
  scene.y = HEIGHT / 2;
  boundCamera();
}

function drawOverlay(time: number) {
  const w = overlay.clientWidth;
  const h = overlay.clientHeight;
  const ratio = Math.min(1.65, window.devicePixelRatio || 1);
  const pw = Math.max(1, Math.round(w * ratio));
  const ph = Math.max(1, Math.round(h * ratio));
  if (overlay.width !== pw || overlay.height !== ph) { overlay.width = pw; overlay.height = ph; }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, w, h);
  if (!ready) return;
  if (renderer?.fogDisabled && lastStats.devHeart) {
    const point = screen(lastStats.devHeart.x, lastStats.devHeart.y);
    if (scene.zoom < 6) {
      context.save();
      context.beginPath();
      for (let i = 0; i <= 144; i++) {
        const angle = i * Math.PI * 2 / 144;
        const reach = heartRebuildRadius(angle, lastStats.devHeart.seed) * scene.zoom;
        const x = point.x + Math.cos(angle) * reach;
        const y = point.y + Math.sin(angle) * reach;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.fillStyle = "#ff557f1c";
      context.fill();
      context.strokeStyle = "#ff8db0";
      context.lineWidth = 2;
      context.setLineDash([6, 5]);
      context.stroke();
      context.restore();
    }
    const size = Math.max(19, (HEART_CAVITY_RADIUS + 1) * scene.zoom);
    const x = Math.max(26, Math.min(w - 26, point.x));
    const y = Math.max(50, Math.min(h - 50, point.y));
    context.save();
    context.strokeStyle = "#ff8099";
    context.fillStyle = "#ffe1d8";
    context.lineWidth = 1.5;
    context.font = "700 13px Georgia, serif";
    context.textAlign = "center";
    context.beginPath();
    if (x === point.x && y === point.y) {
      const corner = Math.min(12, size / 3);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        context.moveTo(x + sx * (size - corner), y + sy * size);
        context.lineTo(x + sx * size, y + sy * size);
        context.lineTo(x + sx * size, y + sy * (size - corner));
      }
      context.fillText("Cœur", x, Math.max(15, y - size - 7));
    } else {
      const angle = Math.atan2(point.y - y, point.x - x);
      context.translate(x, y);
      context.rotate(angle);
      context.moveTo(-5, -6);
      context.lineTo(5, 0);
      context.lineTo(-5, 6);
    }
    context.stroke();
    context.restore();
  }
  if (cursor && !modalOpen()) {
    const { x, y } = cursor;
    context.strokeStyle = validOrigin || pull ? "#e7f2d4" : "#b8b2bc";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x - 9, y); context.lineTo(x - 3, y);
    context.moveTo(x + 3, y); context.lineTo(x + 9, y);
    context.moveTo(x, y - 9); context.lineTo(x, y - 3);
    context.moveTo(x, y + 3); context.lineTo(x, y + 9);
    context.stroke();
    if (!pull && scene.zoom >= PIXEL_ZOOM) {
      const position = world(x, y);
      const cell = screen(Math.floor(position.x), Math.floor(position.y));
      context.strokeStyle = "#e7f2d470";
      context.strokeRect(cell.x, cell.y, scene.zoom, scene.zoom);
    }
    if (pull) {
      const source = screen(pull.origin.x, pull.origin.y);
      const radius = Math.max(2, launchRadius(lineage.diameter) * scene.zoom);
      context.save();
      context.shadowColor = "#d1f6aa";
      context.shadowBlur = 12;
      context.fillStyle = "#edffd6";
      context.beginPath();
      context.arc(source.x, source.y, radius, 0, Math.PI * 2);
      context.fill();
      context.restore();
      const dx = x - pull.x;
      const dy = y - pull.y;
      const length = Math.hypot(dx, dy);
      if (length >= MIN_DRAG) {
        const ratio = Math.min(1, MAX_GUIDE_LENGTH / length);
        const speed = launchSpeed(lineage.speed) / length;
        const px = source.x + dx * ratio;
        const py = source.y + dy * ratio;
        context.strokeStyle = "#c8eb9f9e";
        context.beginPath();
        context.moveTo(source.x, source.y);
        context.lineTo(px, py);
        context.stroke();
        context.fillStyle = "#dcffc2";
        context.strokeRect(px - 2, py - 2, 4, 4);
        for (let i = 1; i <= 16; i++) {
          const t = i * 2.4;
          context.globalAlpha = 1 - i / 18;
          context.fillRect(source.x - dx * speed * t * scene.zoom,
            source.y - dy * speed * t * scene.zoom, 2, 2);
        }
        context.globalAlpha = 1;
      }
    }
  }
  const impactAge = (time - impactTime) / 140;
  if (impactAge < 1) {
    context.globalAlpha = 1 - Math.max(0, impactAge);
    for (let i = 0; i < impactBurst.length; i += 3) {
      const id = impactBurst[i + 2]!;
      if (id !== Material.Lava && id !== Material.Water && id !== SHOCK_IMPACT) continue;
      const point = screen(impactBurst[i]!, impactBurst[i + 1]!);
      if (point.x < -12 || point.x > w + 12 || point.y < -12 || point.y > h + 12) continue;
      if (id !== Material.Lava) {
        context.strokeStyle = id === SHOCK_IMPACT ? actions.shock.color : materials[id as Terrain].color;
        context.lineWidth = 1.4;
        context.beginPath();
        context.arc(point.x, point.y, 3 + 12 * Math.max(0, impactAge), 0, Math.PI * 2);
        context.stroke();
      }
      if (id === Material.Lava) {
        const age = Math.max(0, impactAge);
        for (let spark = 0; spark < 7; spark++) {
          context.fillStyle = spark % 2 ? "#ffc24c" : "#ff6434";
          const dx = (spark - 3) * (1.2 + age * 3);
          const dy = (3 + spark % 3 * 3) * age;
          context.fillRect(point.x + dx, point.y - dy, 2, 2 + age * 2);
        }
      }
    }
    context.globalAlpha = 1;
  }
  if (vaporFlashes.length) {
    vaporFlashes = vaporFlashes.filter(flash => time - flash.time < 420);
    for (const flash of vaporFlashes) {
      const age = Math.max(0, (time - flash.time) / 420);
      const point = screen(flash.x, flash.y);
      if (point.x < -18 || point.x > w + 18 || point.y < -18 || point.y > h + 18) continue;
      if (age < .24) {
        context.globalAlpha = 1 - age / .24;
        context.strokeStyle = "#ffca86";
        context.lineWidth = 1.5;
        context.beginPath();
        context.ellipse(point.x, point.y, 3 + age * 21, 1 + age * 8, 0, 0, Math.PI * 2);
        context.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const phase = age * 1.35 - i * .086;
        if (phase <= 0 || phase >= 1) continue;
        const x = point.x + Math.sin(i * 2.4 + phase * 7) * (2 + phase * 9);
        const y = point.y + Math.cos(i * 3.2) * phase * Math.min(5, scene.zoom * .42);
        const radius = 2.5 + phase * 10;
        const puff = context.createRadialGradient(x, y, 0, x, y, radius);
        puff.addColorStop(0, "#e5f4ed");
        puff.addColorStop(.52, "#b6c8cbd0");
        puff.addColorStop(1, "#8299b100");
        context.globalAlpha = (1 - phase) * (1 - age) * .87;
        context.fillStyle = puff;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    }
    context.globalAlpha = 1;
  }
  if (marker) {
    const point = screen(marker.x, marker.y);
    const r = 11 + Math.sin(time / 160) * 3;
    context.strokeStyle = "#f4cc85";
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(point.x, point.y, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = "#f4cc85";
    context.fillRect(point.x - 1, point.y - 1, 3, 3);
  }
  drawReactionFlashes(time, w, h);
}

function drawReactionFlashes(time: number, width: number, height: number) {
  const reduced = reduceMotion.matches;
  const colors = ["#b2f674", "#9aefff", "#ff8fc9", "#b8dc82", "#c0f1ff", "#83caff"];
  reactionFlashes = reactionFlashes.filter(flash => time - flash.time < (flash.kind === ReactionFlash.Regrowth ? 1250 : 360));
  nuggetFlashes = nuggetFlashes.filter(flash => time - flash.time < 1100);
  if (!reactionFlashes.length && !nuggetFlashes.length && !beams.length) return;
  context.save();
  for (let i = 0; i < beams.length; i += BEAM_FRAME_STRIDE) {
    const from = screen(beams[i]!, beams[i + 1]!);
    const to = screen(beams[i + 2]!, beams[i + 3]!);
    if (Math.max(from.x, to.x) >= -10 && Math.min(from.x, to.x) <= width + 10 &&
        Math.max(from.y, to.y) >= -10 && Math.min(from.y, to.y) <= height + 10) {
      paintLaser(context, from.x, from.y, to.x, to.y, scene.zoom, beams[i + 4]!);
    }
  }
  for (const flash of reactionFlashes) {
    const from = screen(flash.x, flash.y);
    const to = screen(flash.ex, flash.ey);
    if (Math.max(from.x, to.x) < -25 || Math.min(from.x, to.x) > width + 25 ||
        Math.max(from.y, to.y) < -25 || Math.min(from.y, to.y) > height + 25) continue;
    const life = flash.kind === ReactionFlash.Regrowth ? 1250 : 360;
    const age = Math.max(0, (time - flash.time) / life);
    context.globalAlpha = (1 - age) * .63;
    context.strokeStyle = colors[flash.kind]!;
    context.lineWidth = Math.min(3, Math.max(1, scene.zoom * .19));
    context.beginPath();
    if (flash.kind === ReactionFlash.Arc || flash.kind === ReactionFlash.ArcSurge || flash.kind === ReactionFlash.Poison) continue;
    if (flash.kind === ReactionFlash.WaterShock || flash.kind === ReactionFlash.Blast) {
      context.globalAlpha = 1;
      const water = flash.kind === ReactionFlash.WaterShock;
      paintShockWave(context, from.x, from.y, (water ? flash.ey : flash.ex - flash.x) * scene.zoom, reduced ? .55 : age, water);
      continue;
    }
    const size = Math.min(19, Math.max(3, scene.zoom * (reduced ? .68 : .55 + age * .44)));
    context.moveTo(from.x - size, from.y);
    context.lineTo(from.x, from.y - size);
    context.lineTo(from.x + size, from.y);
    context.lineTo(from.x, from.y + size);
    context.closePath();
    context.stroke();
  }
  for (const flash of nuggetFlashes) {
    const from = screen(flash.x, flash.y);
    if (from.x < -40 || from.x > width + 40 || from.y < -40 || from.y > height + 40) continue;
    const age = Math.max(0, (time - flash.time) / 1100);
    const spread = reduced ? 8 : 4 + 30 * Math.sin(age * Math.PI / 2);
    context.globalAlpha = 1 - age ** 2;
    context.fillStyle = "#ffda85";
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.4 + flash.x;
      const x = from.x + Math.cos(angle) * spread * (i % 3 + 2) / 4;
      const y = from.y + Math.sin(angle) * spread;
      context.fillRect(x, y, i % 2 + 1.5, i % 2 + 1.5);
    }
    context.font = "700 18px Georgia, serif";
    context.textAlign = "center";
    context.shadowColor = "#1c1413";
    context.shadowBlur = 5;
    context.fillText(`+${flash.count} ✦`, from.x, from.y - 12 - (reduced ? 0 : age * 23));
    context.shadowBlur = 0;
  }
  context.restore();
}

worker.onmessage = ({ data }: MessageEvent<WorkerOutput>) => {
  switch (data.kind) {
    case "configuration":
      configPending = false;
      if (nuggetPending && data.result.ok && lastStats.draft.opened && !data.stats.draft.opened) draftPresented = false;
      for (const key of Object.keys(build)) delete build[Number(key) as Terrain];
      Object.assign(build, data.build);
      Object.assign(lineage, data.lineage);
      updateStats(data.stats);
      renderEconomy();
      renderChain();
      renderBallStats();
      renderCatalog();
      if (unlockingDraft) {
        const fromWorkshop = unlockingDraft === "workshop" && workshop.open;
        unlockingDraft = undefined;
        if (data.result.ok) {
          if (fromWorkshop) workshop.close();
          if (!modalOpen()) openDraft(fromWorkshop);
        } else $("status").textContent = data.result.message;
      }
      if (nuggetPending) {
        const choice = nuggetPending;
        const upgrade = pendingUpgrade;
        const name = isAction(choice) ? (isPower(choice) && upgrade ? powerVariants[choice]?.[upgrade]?.name : undefined) ??
          actions[choice].name : upgrades[choice].label;
        const charge = data.result.ok && data.result.charge ? ` · −${number.format(data.result.charge)} éclats pour les billes en vol` : "";
        $("nugget-status").textContent = data.result.ok
          ? `${name} · ${draftMaterial === undefined ? "Bille" : materials[draftMaterial].name}${charge}` : data.result.message;
        nuggetPending = null;
        pendingUpgrade = undefined;
        if (data.result.ok) revealDiscovery(choice, upgrade);
        else renderDraftBinding();
      }
      setFeedback(data.result.ok ? (data.result.charge ? `Billes en vol renforcées · −${number.format(data.result.charge)} éclats` : "") : data.result.message);
      break;
    case "ready":
      if (!renderer) break;
      if (ready) renderer.reset();
      ready = true;
      draftPresented = false;
      if (replay) {
        paused = true;
        paintPause();
      }
      waiting = false;
      shotPending = false;
      configPending = false;
      devSpecialties = data.devSpecialties;
      reactionGuide.setDevSpecialties(devSpecialties);
      $("leave-dev-specialties").hidden = !devSpecialties;
      setFeedback("");
      marker = null;
      nuggetFlashes = [];
      reactionFlashes = [];
      beams = new Float32Array(0);
      impactTime = -Infinity;
      vaporFlashes = [];
      for (const key of Object.keys(build)) delete build[Number(key) as Terrain];
      Object.assign(build, data.build);
      Object.assign(lineage, data.lineage);
      updateStats(data.stats);
      renderChain();
      renderBallStats();
      renderCatalog();
      if (!data.fromDevSpecialties) center();
      $("status").textContent = devSpecialties ? "Essai Dev · tirs gratuits" : replay ? "Relecture de la sauvegarde" : data.resumed ? "Partie reprise" : "";
      $("field-message").hidden = true;
      if (benchCount > 0 && data.stats.level === 1) {
        sampleStart = performance.now() + 1500;
        send({ kind: "benchmark", balls: benchCount });
      }
      break;
    case "frame":
      waiting = false;
      beams = data.beams;
      renderer?.update(data.coords, data.tiles, data.balls, reduceMotion.matches ? undefined : data.flow, data.stats.ticks);
      const flashTime = performance.now();
      for (let i = 0; i < data.reactions.length; i += 5) {
        reactionFlashes.push({ kind: data.reactions[i]!, x: data.reactions[i + 1]!, y: data.reactions[i + 2]!,
          ex: data.reactions[i + 3]!, ey: data.reactions[i + 4]!, time: flashTime });
      }
      if (reactionFlashes.length > 72) reactionFlashes.splice(0, reactionFlashes.length - 72);
      if (data.impacts.length) {
        impactBurst = data.impacts;
        impactTime = performance.now();
        for (let i = 0; i < impactBurst.length; i += 3) {
          const kind = impactBurst[i + 2]!;
          if (kind === NUGGET_IMPACT || kind === HEART_IMPACT) {
            nuggetFlashes.push({ x: impactBurst[i]!, y: impactBurst[i + 1]!, time: impactTime, count: kind === HEART_IMPACT ? HEART_REWARD : 1 });
          }
          if (kind === Material.Steam) vaporFlashes.push({ x: impactBurst[i]!, y: impactBurst[i + 1]!, time: impactTime });
        }
        if (vaporFlashes.length > 32) vaporFlashes.splice(0, vaporFlashes.length - 32);
        if (nuggetFlashes.length > 24) nuggetFlashes.splice(0, nuggetFlashes.length - 24);
      }
      if (data.stats.destroyed >= data.stats.target || performance.now() - lastLabel > 110) {
        updateStats(data.stats);
        lastLabel = performance.now();
      }
      break;
    case "locate":
      marker = { x: data.x, y: data.y };
      scene.x = data.x;
      scene.y = data.y;
      boundCamera();
      break;
    case "inspect": {
      const label = $("inspect");
      if (data.request !== inspected?.request || pull || !cursor || modalOpen()) break;
      validOrigin = data.available;
      label.hidden = data.material === null;
      if (data.material !== null) {
        const material = materials[data.material];
        label.style.setProperty("--type", material.color);
        const name = data.sealed ? "Surface poreuse" : data.heart ? "Cœur régénérant" : data.coating === "frozen" ? "Collant gelé" : data.coating === "wet" ? "Collant rincé" :
          data.rockGrade === undefined ? material.name : rockGrades[data.rockGrade]!.name;
        const density = data.rockGrade === undefined ? materialDensity[data.material] : `${data.rockGrade + 1}/${rockGrades.length}`;
        const description = name + (data.nugget ? " · pépite" : "") + (data.sealed ? " · Indestructible" : data.maxHits ? ` · ${data.hits}/${data.maxHits} coups` : "") +
          `\nDensité ${density}${data.temperature === undefined ? "" : ` · Temp. ${data.temperature} u.`}` +
          (data.coating === "frozen" ? "\nDur et cassant" : data.coating === "wet" ? "\nViscosité réduite" :
            data.material === Material.Elastic ? "\nAccélère au rebond" : data.material === Material.Ice ? "\nRebond avec très peu de perte" : "");
        if (label.dataset.specimen !== String(data.material) || label.dataset.description !== description) {
          label.innerHTML = materialGlyph(data.material);
          const caption = document.createElement("span");
          caption.textContent = description;
          label.append(caption);
          label.dataset.specimen = String(data.material);
          label.dataset.description = description;
        }
        label.style.left = `${Math.min(overlay.clientWidth - label.offsetWidth - 9, cursor.x + 17)}px`;
        label.style.top = `${Math.max(14, cursor.y - 36)}px`;
      }
      break;
    }
    case "shot":
      shotPending = false;
      updateStats(data.stats);
      if (data.fired) {
        $("status").textContent = "";
        delete $("status").dataset.funds;
      } else if (data.stats.currency < data.cost) {
        const missing = data.cost - data.stats.currency;
        $("status").textContent = `Il manque ${number.format(missing)} éclat${missing === 1 ? "" : "s"} pour tirer`;
        $("status").dataset.funds = "low";
      } else if (!validOrigin) {
        $("status").textContent = "Tire depuis une cavité révélée";
      }
      break;
    case "saved":
      $("status").textContent = data.message;
      break;
    case "restarted":
      restartWaiting = false;
      $<HTMLButtonElement>("confirm-restart").disabled = false;
      $<HTMLButtonElement>("cancel-restart").disabled = false;
      if (data.ok) {
        marker = null;
        scene.zoom = Math.max(DEFAULT_ZOOM, fitZoom());
        $("pixel-zoom").setAttribute("aria-pressed", "false");
        center();
        gameMenu.close();
        $("status").textContent = data.message;
      } else $("menu-status").textContent = data.message;
      break;
    case "error":
      $("field-message").hidden = false;
      $("field-message").textContent = data.message;
      $("status").textContent = "Simulation interrompue";
      break;
  }
};

worker.onerror = () => {
  $("field-message").hidden = false;
  $("field-message").textContent = "La simulation s’est arrêtée. Recharge la page pour relancer le plateau.";
  $("status").textContent = "Simulation interrompue";
};

function animate(now: number) {
  if (draftAvailable && !draftPresented && !paused && !modalOpen() && !pull && !shotPending && !document.hidden) {
    requestDraft("field");
  }
  reactionGuide.paint(now);
  if (nuggetMenu.open) paintDraftHover();
  if (workshop.open && !reduceMotion.matches && now - lastCoreFrame >= 1000 / 30) {
    drawCrystalBall(coreCrystal, coreFinish, now);
    lastCoreFrame = now;
  }
  if (workshop.open && corePointer) {
    const rect = coreOptic.getBoundingClientRect();
    cardFoil.paint(coreOptic, (corePointer.clientX - rect.left) / rect.width, (corePointer.clientY - rect.top) / rect.height);
    corePointer = undefined;
  }
  if (workshop.open && now - lastPreview >= 1000 / 20 && (!reduceMotion.matches || lastPreview === -Infinity)) {
    drawSampleGallery(visibleLenses.map(lens => lens.preview), now, reduceMotion.matches ? 17 : 1, "lens");
    lastPreview = now;
  }
  if (nuggetMenu.open && now - lastDraftFrame >= 1000 / 24 && (!reduceMotion.matches || lastDraftFrame === -Infinity)) {
    drawSampleGallery(draftPreviews, now, reduceMotion.matches ? 14 : 1, "card");
    lastDraftFrame = now;
  }
  if (drag?.active) paintDragLens();
  if (burstEnabled && pull && cursor && !shotPending && !paused && !modalOpen()) {
    const dx = pull.x - cursor.x;
    const dy = pull.y - cursor.y;
    if (Math.hypot(dx, dy) < MIN_DRAG) pull.burstAt = now + 240;
    else if (now >= pull.burstAt && lastStats.currency >= lastStats.shotCost) {
      pull.burstAt = now + Math.max(80, 145 - lineage.cadence * 7);
      pull.fired = true;
      shoot(pull.origin, dx, dy);
    }
  }
  if (lastFrame && !document.hidden && now >= sampleStart && frameSamples.length < 600) {
    frameSamples.push(now - lastFrame);
    if (frameSamples.length === 600) {
      frameSamples.sort((a, b) => a - b);
      const p95 = frameSamples[569]!.toFixed(1);
      const p99 = frameSamples[593]!.toFixed(1);
      $("status").textContent = `Image p95 ${p95} ms · p99 ${p99} ms`;
    }
  }
  if (lastFrame && !document.hidden) averageFrame += (Math.min(90, now - lastFrame) - averageFrame) * 0.07;
  lastFrame = now;
  if (ready && cursor && !pull && !modalOpen() && now >= nextInspect) {
    nextInspect = now + 65;
    const pos = world(cursor.x, cursor.y);
    const x = Math.floor(pos.x);
    const y = Math.floor(pos.y);
    const request = ++inspectRequest;
    inspected = { x, y, request };
    send({ kind: "inspect", ...inspected });
  }
  if (ready && !waiting && now >= nextRequest) {
    const interval = paused || modalOpen() ? 180 : 1000 / 60;
    waiting = true;
    nextRequest = Math.max(now - interval / 2, nextRequest) + interval;
    const halfWidth = overlay.clientWidth / (2 * scene.zoom) + 32;
    const halfHeight = overlay.clientHeight / (2 * scene.zoom) + 32;
    send({ kind: "frame", view: { left: scene.x - halfWidth, right: scene.x + halfWidth, top: scene.y - halfHeight, bottom: scene.y + halfHeight } });
  }
  if (!workshop.open && !codex.open) {
    const flashes = reactionFlashes.flatMap(flash => {
      if (flash.kind !== ReactionFlash.Arc && flash.kind !== ReactionFlash.ArcSurge && flash.kind !== ReactionFlash.Poison) return [];
      const age = Math.max(0, (now - flash.time) / 360);
      return age >= 1 ? [] : [{ ...flash, progress: reduceMotion.matches ? .28 + age * .65 : age }];
    });
    renderer?.render(scene, now, undefined, flashes);
    drawOverlay(now);
  }
  if (Math.floor(now / 250) !== Math.floor((now - averageFrame) / 250)) {
    $("fps").textContent = String(Math.round(1000 / averageFrame));
  }
  requestAnimationFrame(animate);
}

$("dev-materials").onclick = () => {
  if (!ready || configPending) return;
  configPending = true;
  devMaterials = !devMaterials;
  $("dev-materials").setAttribute("aria-pressed", String(devMaterials));
  send({ kind: "dev-materials", enabled: devMaterials });
  renderChain();
};
$("next").onclick = () => { pull = null; send({ kind: "next" }); };
$("descend").onclick = () => {
  if (!lastStats.descentReady || modalOpen()) return;
  $("descent-heading").textContent = layerProfile(lastStats.level + 1).name;
  descentMenu.showModal();
  syncPause();
};
$("stay-here").onclick = () => descentMenu.close();
$("confirm-descent").onclick = () => {
  pull = null;
  send({ kind: "next" });
  descentMenu.close();
};
descentMenu.onclose = syncPause;
$("locate").onclick = () => send({ kind: "locate" });
$("recenter").onclick = center;
$("pixel-zoom").onclick = togglePixelZoom;
function showMenuPanel(panel: "main" | "restart" | "settings") {
  $("game-menu-main").hidden = panel !== "main";
  $("restart-confirmation").hidden = panel !== "restart";
  $("settings-panel").hidden = panel !== "settings";
  $("menu-status").textContent = "";
  if (panel === "restart") $("cancel-restart").focus();
  else if (panel === "settings") $<HTMLInputElement>("setting-ball-collisions").focus();
  else $("resume-game").focus();
}
function showRestartConfirmation(confirm: boolean) {
  showMenuPanel(confirm ? "restart" : "main");
}
function syncSettingsUI() {
  $<HTMLInputElement>("setting-ball-collisions").checked = gameSettings.ballCollisions;
}
function updateSettings(next: GameSettings) {
  gameSettings = { ...next };
  writeSettings(gameSettings);
  syncSettingsUI();
  send({ kind: "settings", settings: gameSettings });
}
$("open-menu").onclick = () => {
  if (!ready || gameMenu.open) return;
  gameMenu.showModal();
  syncSettingsUI();
  showMenuPanel("main");
  syncPause();
};
$("resume-game").onclick = () => gameMenu.close();
$("open-settings").onclick = () => {
  syncSettingsUI();
  showMenuPanel("settings");
};
$("close-settings").onclick = () => showMenuPanel("main");
$("reset-settings").onclick = () => updateSettings(DEFAULT_SETTINGS);
$<HTMLInputElement>("setting-ball-collisions").onchange = event => {
  updateSettings({ ...gameSettings, ballCollisions: (event.target as HTMLInputElement).checked });
};
$("export-save").onclick = async () => {
  const button = $<HTMLButtonElement>("export-save");
  button.disabled = true;
  try {
    const { snapshot } = await readCampaign();
    if (!snapshot) throw new Error("Aucune sauvegarde disponible.");
    const file = await exportCampaignFile(snapshot);
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `strates-${snapshot.seed}-plateau-${snapshot.level}.strates`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    $("menu-status").textContent = "Sauvegarde exportée.";
  } catch {
    $("menu-status").textContent = "Aucune sauvegarde accessible. Sauvegarde la partie puis réessaie.";
  } finally {
    button.disabled = false;
  }
};
$("ask-restart").onclick = () => showRestartConfirmation(true);
$("cancel-restart").onclick = () => showRestartConfirmation(false);
$("confirm-restart").onclick = () => {
  if (restartWaiting) return;
  restartWaiting = true;
  $<HTMLButtonElement>("confirm-restart").disabled = true;
  $<HTMLButtonElement>("cancel-restart").disabled = true;
  $("menu-status").textContent = "Préparation du plateau…";
  send({ kind: "restart" });
};
gameMenu.oncancel = event => {
  if (restartWaiting) event.preventDefault();
  else if (!$("settings-panel").hidden) { event.preventDefault(); showMenuPanel("main"); }
  else if (!$("restart-confirmation").hidden) { event.preventDefault(); showRestartConfirmation(false); }
};
gameMenu.onclose = syncPause;
$("dev-fog").onclick = () => {
  if (!renderer) return;
  renderer.fogDisabled = !renderer.fogDisabled;
  $("dev-fog").setAttribute("aria-pressed", String(renderer.fogDisabled));
  $("locate-heart").hidden = !renderer.fogDisabled || !lastStats.devHeart;
  send({ kind: "fog", disabled: renderer.fogDisabled });
};
$("locate-heart").onclick = () => {
  const heart = lastStats.devHeart;
  if (!renderer?.fogDisabled || !heart) return;
  const regionZoom = Math.max(fitZoom(), Math.min(overlay.clientWidth, overlay.clientHeight) / (HEART_REBUILD_MAX_RADIUS * 2.45));
  const viewingRegion = Math.abs(scene.zoom - regionZoom) < .001 &&
    Math.hypot(scene.x - heart.x, scene.y - heart.y) < Math.min(overlay.clientWidth, overlay.clientHeight) / regionZoom / 3;
  scene.x = heart.x;
  scene.y = heart.y;
  scene.zoom = viewingRegion ? Math.max(fitZoom(), 16) : regionZoom;
  $("pixel-zoom").setAttribute("aria-pressed", "false");
  boundCamera();
};
$("save").onclick = () => {
  if (!ready) return;
  $("status").textContent = "Sauvegarde en cours…";
  send({ kind: "save" });
};
document.addEventListener("visibilitychange", () => {
  if (ready && document.hidden && !benchCount && !replay) send({ kind: "save", silent: true });
});
$("pause").onclick = () => {
  paused = !paused;
  syncPause();
  paintPause();
  $("status").textContent = paused ? "En pause" : "";
};
function paintPause() {
  $("pause").setAttribute("aria-pressed", String(paused));
  $("pause").innerHTML = controlGlyph(paused ? "play" : "pause");
  $("pause").setAttribute("aria-label", paused ? "Reprendre" : "Pause");
}
$("fullscreen").onclick = () => {
  const transition = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  if (!transition) $("status").textContent = "Plein écran natif disponible dans un navigateur externe";
  void transition?.catch(() => { $("status").textContent = "Plein écran natif disponible dans un navigateur externe"; });
};
document.addEventListener("fullscreenchange", () => {
  $("fullscreen").setAttribute("aria-label", document.fullscreenElement ? "Quitter le plein écran" : "Plein écran");
  $("status").textContent = paused ? "En pause" : "";
});
function openWorkshop() {
  if (!workshop.open) workshop.showModal();
  if (!reduceMotion.matches) cardFoil.prepare();
  setFeedback("");
  renderChain();
  renderBallStats();
  renderCatalog();
  syncPause();
}
$("open-workshop").onclick = () => {
  if (!modalOpen()) openWorkshop();
};
function openDraft(fromWorkshop = false) {
  draftPresented = true;
  draftFromWorkshop = fromWorkshop;
  draftSelection = null;
  draftMaterial = undefined;
  renderNuggetChoices();
  $("nugget-status").textContent = "";
  if (!reduceMotion.matches) cardFoil.prepare();
  nuggetMenu.showModal();
  $("nugget-heading").focus({ preventScroll: true });
  syncPause();
}
$("open-nuggets").onclick = () => {
  if (!modalOpen()) requestDraft("field");
};
$("workshop-to-nuggets").onclick = () => {
  requestDraft("workshop");
};
function requestDraft(source: "field" | "workshop") {
  if (!ready || configPending || nuggetMenu.open) return;
  const requirements = draftRequirements(lastStats);
  if (requirements) {
    if (source === "workshop") setFeedback(requirements);
    else $("status").textContent = requirements;
    return;
  }
  if (lastStats.nuggetOffers.length || lastStats.passiveOffer) {
    if (source === "workshop") workshop.close();
    openDraft(source === "workshop");
    return;
  }
  unlockingDraft = source;
  configPending = true;
  send({ kind: "open-draft" });
}
$("nugget-choices").onclick = event => {
  const card = (event.target as HTMLElement).closest<HTMLElement>("[data-discovery]");
  const choice = card?.dataset.discovery as Discovery | undefined;
  const upgrade = card?.dataset.upgrade as PowerUpgrade | undefined;
  if (!choice || nuggetPending || configPending || draftRevealTimer) return;
  $("nugget-status").textContent = "";
  const owner = isAction(choice) ? actionMaterial(build, choice) : undefined;
  if (!isAction(choice) || owner !== undefined) {
    draftSelection = null;
    submitDiscovery(choice, owner, upgrade);
    return;
  }
  draftSelection = draftSelection === choice ? null : choice;
  renderDraftBinding();
  $("nugget-bind").querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
};
$("nugget-bind").onclick = event => {
  const button = (event.target as HTMLElement).closest<HTMLElement>("[data-bind]");
  if (!button || draftSelection === null) return;
  submitDiscovery(draftSelection, Number(button.dataset.bind) as Terrain);
};
function submitDiscovery(choice: Discovery, material?: Terrain, upgrade?: PowerUpgrade) {
  if (nuggetPending || configPending || draftRevealTimer || (isAction(choice) && material === undefined)) return;
  nuggetPending = choice;
  pendingUpgrade = upgrade;
  draftMaterial = material;
  configPending = true;
  renderDraftBinding();
  if (isAction(choice)) send({ kind: "nugget", action: choice, material: material!, ...(upgrade ? { upgrade } : {}) });
  else send({ kind: "nugget-passive", stat: choice });
}
$("close-nuggets").onclick = () => { if (!nuggetPending) nuggetMenu.close(); };
nuggetMenu.oncancel = event => { if (nuggetPending) event.preventDefault(); };
nuggetMenu.onclose = () => {
  window.clearTimeout(draftRevealTimer);
  draftRevealTimer = 0;
  delete nuggetMenu.dataset.revealing;
  if (draftFromWorkshop) { draftFromWorkshop = false; openWorkshop(); }
  else syncPause();
};
function openCodex() {
  codex.showModal();
  reactionGuide.resize();
  syncPause();
}
function requestDevSpecialties(choices: DevSpecialties | null) {
  if (!ready || configPending) return;
  configPending = true;
  send({ kind: "dev-specialties", choices });
}
$("leave-dev-specialties").onclick = () => requestDevSpecialties(null);
$("open-codex").onclick = () => {
  if (!modalOpen()) openCodex();
};
$("workshop-to-codex").onclick = () => {
  workshop.close();
  openCodex();
};
$("codex-to-workshop").onclick = () => {
  codex.close();
  openWorkshop();
};
$("close-codex").onclick = () => codex.close();
codex.onclose = syncPause;
$("close-workshop").onclick = () => workshop.close();
workshop.onclose = () => {
  corePointer = undefined;
  cardFoil.dim(coreOptic);
  hideActionDetail();
  finishDrag();
  syncPause();
};
workshop.addEventListener("scroll", hideActionDetail, { capture: true, passive: true });
for (const area of [catalog, chain]) {
  const inspectAction = (event: Event) => {
    const anchor = (event.target as HTMLElement).closest<HTMLElement>("[data-preview]");
    if (anchor) showActionDetail(anchor);
  };
  area.addEventListener("pointerover", inspectAction);
  area.addEventListener("focusin", inspectAction);
  const clear = (event: PointerEvent | FocusEvent) => {
    if (tooltipAnchor && (!(event.relatedTarget instanceof Node) || !tooltipAnchor.contains(event.relatedTarget))) hideActionDetail();
  };
  area.addEventListener("pointerout", clear);
  area.addEventListener("focusout", clear);
}
chain.onclick = event => {
  const button = (event.target as HTMLElement).closest<HTMLElement>("button");
  if (!button) return;
  const row = button.closest<HTMLElement>("[data-material]");
  if (!row) return;
  const material = Number(row.dataset.material) as Terrain;
  const copy = [...(build[material] ?? [])];
  if (button.dataset.up === undefined && button.dataset.down === undefined) return;
  const i = Number(button.dataset.up ?? button.dataset.down);
  const next = i + (button.dataset.up !== undefined ? -1 : 1);
  if (next < 0 || next >= copy.length) return;
  [copy[next], copy[i]] = [copy[i]!, copy[next]!];
  submitBuild({ ...build, [material]: copy });
};
workshop.onpointerdown = event => {
  if (event.button !== 0 || drag) return;
  const element = event.target as HTMLElement;
  const node = element.closest<HTMLElement>("[data-index]");
  const from = node && !element.closest("button") ? Number(node.dataset.index) : undefined;
  const fromMaterial = Number(node?.closest<HTMLElement>("[data-material]")?.dataset.material) as Terrain;
  const action = from === undefined ? undefined : build[fromMaterial]?.[from];
  if (action && from !== undefined) {
    drag = {
    action, from, fromMaterial, pointer: event.pointerId,
    x: event.clientX, y: event.clientY, active: false,
    };
  }
};
workshop.onpointermove = event => {
  if (!drag || drag.pointer !== event.pointerId) return;
  const ghost = $("action-ghost");
  if (!drag.active) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
    hideActionDetail();
    drag.active = true;
    workshop.setPointerCapture(event.pointerId);
    ghost.style.setProperty("--action", actions[drag.action].color);
    ghost.hidden = false;
    chain.classList.add("dragover");
  }
  ghost.style.left = `${event.clientX}px`;
  ghost.style.top = `${event.clientY}px`;
  paintDragLens();
  const rail = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(".chain-rail");
  const bounds = chain.getBoundingClientRect();
  if (event.clientX > bounds.left && event.clientX < bounds.right) {
    if (event.clientY > bounds.bottom - 24 && event.clientY < bounds.bottom) chain.scrollTop += 12;
    else if (event.clientY < bounds.top + 24 && event.clientY > bounds.top) chain.scrollTop -= 12;
  }
  if (rail && rail.scrollWidth > rail.clientWidth) {
    const rect = rail.getBoundingClientRect();
    if (event.clientX > rect.right - 28) rail.scrollLeft += 13;
    else if (event.clientX < rect.left + 28) rail.scrollLeft -= 13;
  }
  chain.querySelector(".drop-target")?.classList.remove("drop-target");
  dropTarget(event.clientX, event.clientY)?.classList.add("drop-target");
};
workshop.onpointerup = finishDrag;
workshop.onpointercancel = finishDrag;
workshop.onlostpointercapture = finishDrag;

function paintDragLens() {
  if (!drag?.active) return;
  const source = lenses.get(drag.action)?.button.querySelector("canvas");
  if (!source) return;
  const ghost = $<HTMLCanvasElement>("action-ghost");
  const ctx = ghost.getContext("2d")!;
  ctx.clearRect(0, 0, ghost.width, ghost.height);
  ctx.drawImage(source, 0, 0, ghost.width, ghost.height);
}

$("view-surface").onclick = () => {
  scene.y = SURFACE_HEIGHT;
  scene.zoom = Math.max(fitZoom(), Math.min(5, scene.zoom));
  $("pixel-zoom").setAttribute("aria-pressed", "false");
  boundCamera();
};

$("burst-fire").onclick = () => {
  burstEnabled = !burstEnabled;
  $("burst-fire").setAttribute("aria-pressed", String(burstEnabled));
};

function shoot(origin: { x: number; y: number }, dx: number, dy: number) {
  shotPending = true;
  send({ kind: "shoot", ...origin, dx, dy });
}

overlay.onpointermove = event => {
  if (event.buttons === 4) {
    scene.x -= event.movementX / scene.zoom;
    scene.y -= event.movementY / scene.zoom;
    boundCamera();
    return;
  }
  cursor = { x: event.clientX, y: event.clientY };
};
overlay.onpointerleave = () => {
  if (!pull) cursor = null;
  $("inspect").hidden = true;
};
overlay.onpointerdown = event => {
  if (event.button === 1) { event.preventDefault(); overlay.setPointerCapture(event.pointerId); return; }
  if (event.button !== 0 || !ready || paused || modalOpen()) return;
  cursor = { x: event.clientX, y: event.clientY };
  pull = { ...cursor, origin: world(event.clientX, event.clientY), pointer: event.pointerId, burstAt: performance.now() + 240, fired: false };
  $("inspect").hidden = true;
  overlay.setPointerCapture(event.pointerId);
};
overlay.onpointerup = event => {
  const start = pull;
  if (start?.pointer !== event.pointerId) return;
  pull = null;
  const dx = start.x - event.clientX;
  const dy = start.y - event.clientY;
  if (start.fired || shotPending || Math.hypot(dx, dy) < MIN_DRAG) return;
  shoot(start.origin, dx, dy);
};
overlay.onlostpointercapture = () => { pull = null; };
field.addEventListener("wheel", event => {
  event.preventDefault();
  if (pull) return;
  zoom(Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * 0.0016), event.clientX, event.clientY);
}, { passive: false });
window.addEventListener("resize", () => {
  scene.zoom = Math.max(scene.zoom, fitZoom());
  boundCamera();
  renderChain();
  reactionGuide.resize();
});
window.addEventListener("blur", () => { pull = null; cursor = null; $("inspect").hidden = true; });
window.addEventListener("keydown", event => {
  if (gameMenu.open || descentMenu.open || nuggetMenu.open) return;
  if (event.repeat && ["b", "c", "e", "f", "z"].includes(event.key.toLowerCase())) return;
  if (event.key.toLowerCase() === "c" && !workshop.open) {
    if (codex.open) codex.close();
    else $("open-codex").click();
    return;
  }
  if (codex.open) return;
  if (event.key.toLowerCase() === "e" && !(event.target as HTMLElement).matches("input, select")) {
    if (workshop.open) workshop.close();
    else $("open-workshop").click();
    return;
  }
  if (event.key.toLowerCase() === "f" && !workshop.open) { $("fullscreen").click(); return; }
  if (event.key.toLowerCase() === "z" && !workshop.open) { togglePixelZoom(); return; }
  if (event.key.toLowerCase() === "b" && !workshop.open) { $("burst-fire").click(); return; }
  if (workshop.open || pull) return;
  if ((event.target as HTMLElement).matches("input, select, button")) return;
  const step = 75 / scene.zoom;
  switch (event.key) {
    case "ArrowUp": scene.y -= step; break;
    case "ArrowDown": scene.y += step; break;
    case "ArrowLeft": scene.x -= step; break;
    case "ArrowRight": scene.x += step; break;
    default: return;
  }
  boundCamera();
  event.preventDefault();
});

renderChain();
renderBallStats();
renderCatalog();
renderEconomy();
if (replay) {
  $("save").hidden = true;
  $("ask-restart").hidden = true;
  $("export-save").hidden = true;
  $("load-replay").hidden = false;
  const file = $<HTMLInputElement>("replay-file");
  $("load-replay").onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    try { send({ kind: "replay-file", file: await selected.arrayBuffer() }); }
    catch { $("field-message").hidden = false; $("field-message").textContent = "Fichier de sauvegarde illisible."; }
    finally { file.value = ""; }
  };
  paintPause();
}
send({ kind: "init", persist: !benchCount && !replay && !effectsPreview, settings: gameSettings, ...(replay ? { replay: true } : {}) });
if (effectsPreview) {
  codex.dataset.effectPreview = "";
  reactionGuide.showSpecialty("vortex", "range");
  openCodex();
}
requestAnimationFrame(animate);
