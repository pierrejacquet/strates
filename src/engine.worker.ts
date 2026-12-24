/// <reference lib="webworker" />

import { Simulation } from "./simulation.js";
import type { CampaignSnapshot } from "./simulation.js";
import { readCampaign, SaveConflict, writeCampaign } from "./campaign-store.js";
import { readCampaignFile } from "./campaign-file.js";
import { DEFAULT_MATTER_BUDGET, DEFAULT_SETTINGS, powerVariants, powers } from "./rules.js";
import type { DevSpecialties, GameSettings, WorkerInput, WorkerOutput } from "./rules.js";
import { normalizeSettings } from "./settings.js";

const START_SEED = 593417;
let engine = new Simulation();
const scope = self as unknown as DedicatedWorkerGlobalScope;
const output = (message: WorkerOutput, transfers?: Transferable[]) => scope.postMessage(message, transfers ?? []);
let paused = false;
let last = performance.now();
let elapsed = 0;
let matterBudget = DEFAULT_MATTER_BUDGET;
let initialized = false;
let persist = false;
let canLoadReplay = false;
let loadingReplay = false;
let startup: Promise<void> | undefined;
let running = false;
let dirty = false;
let revision = 0;
let saving = false;
let queuedSave: boolean | undefined;
let restarting = false;
let restartQueued = false;
let storageConflict = false;
let fogDisabled = false;
let devMaterials = false;
let devSpecialties: DevSpecialties | undefined;
let devCheckpoint: { snapshot: CampaignSnapshot; dirty: boolean } | undefined;
let gameSettings: GameSettings = { ...DEFAULT_SETTINGS };
const interval = 1000 / 60;

function ready(resumed = false, fromDevSpecialties = false) {
  last = performance.now();
  elapsed = 0;
  matterBudget = DEFAULT_MATTER_BUDGET;
  output({ kind: "ready", stats: engine.stats(), ...engine.configuration(), resumed,
    ...(devSpecialties ? { devSpecialties } : {}), ...(fromDevSpecialties ? { fromDevSpecialties: true } : {}) });
}

function setDevSpecialties(choices: DevSpecialties | null) {
  if (!choices && !devCheckpoint) return;
  if (devCheckpoint) {
    engine.setDevSpecialties();
    engine.restore(devCheckpoint.snapshot);
    dirty = devCheckpoint.dirty;
  } else devCheckpoint = { snapshot: engine.snapshot(), dirty };
  devSpecialties = choices ? {} : undefined;
  if (choices && devSpecialties) for (const power of powers) {
    const variants = powerVariants[power];
    if (!variants || !Array.isArray(choices[power])) continue;
    const selected = [...new Set(choices[power])].filter(id => Object.hasOwn(variants, id)).slice(0, 2);
    if (selected.length) devSpecialties[power] = selected;
  }
  engine.setDevSpecialties(devSpecialties);
  if (!devSpecialties) devCheckpoint = undefined;
  ready(false, true);
}

function applyGameSettings(settings: GameSettings) {
  gameSettings = normalizeSettings(settings);
  engine.setGameSettings(gameSettings);
}

async function initialize(storage: boolean, replay = false, settings: GameSettings = DEFAULT_SETTINGS) {
  if (initialized) return;
  initialized = true;
  persist = storage && !replay;
  canLoadReplay = replay;
  paused = replay;
  applyGameSettings(settings);
  let resumed = false;
  let warning = "";
  try {
    if (persist || replay) {
      try {
        const save = await readCampaign();
        revision = save.revision;
        if (save.snapshot) { engine.restore(save.snapshot); resumed = true; }
      } catch {
        persist = false;
        warning = "Sauvegarde locale indisponible.";
      }
    }
    if (replay && !resumed) throw new Error("Aucune sauvegarde disponible sur cette adresse.");
    if (!resumed) engine.load(START_SEED);
    ready(resumed);
    running = true;
    if (warning) output({ kind: "saved", ok: false, message: warning });
  } catch (error) {
    output({ kind: "error", message: error instanceof Error ? error.message : String(error) });
  }
}

async function loadReplay(file: ArrayBuffer) {
  if (!canLoadReplay || loadingReplay) return;
  loadingReplay = true;
  try {
    await startup;
    const snapshot = await readCampaignFile(file);
    const fresh = new Simulation();
    fresh.setGameSettings(gameSettings);
    fresh.restore(snapshot);
    devSpecialties = devCheckpoint = undefined;
    engine = fresh;
    paused = true;
    running = true;
    ready(true);
  } catch {
    output({ kind: "error", message: "Impossible de relire ce fichier Strates." });
  } finally {
    loadingReplay = false;
  }
}

async function save(manual: boolean) {
  if (!running || restarting || restartQueued || (!manual && !dirty)) return;
  if (devCheckpoint) {
    if (manual) output({ kind: "saved", ok: false, message: "Quitte l’essai Dev pour sauvegarder la partie." });
    return;
  }
  if (!persist) {
    if (manual) output({ kind: "saved", ok: false, message: "Sauvegarde locale indisponible." });
    return;
  }
  if (saving) {
    queuedSave = (queuedSave ?? false) || manual;
    return;
  }
  saving = true;
  dirty = false;
  try {
    revision = await writeCampaign(engine.snapshot(), revision);
    if (manual && queuedSave !== true) output({ kind: "saved", ok: true, message: "Partie sauvegardée." });
  } catch (error) {
    dirty = true;
    if (error instanceof SaveConflict) { persist = false; storageConflict = true; }
    output({ kind: "saved", ok: false, message: error instanceof SaveConflict ? error.message : "La sauvegarde locale a échoué." });
  } finally {
    saving = false;
    const queued = queuedSave;
    queuedSave = undefined;
    if (restartQueued) {
      restartQueued = false;
      void restart();
    } else if (queued !== undefined && persist) void save(queued);
  }
}

async function restart() {
  if (restarting || restartQueued) return;
  if (storageConflict) {
    output({ kind: "restarted", ok: false, message: "La sauvegarde a changé dans un autre onglet. Recharge la page." });
    return;
  }
  if (saving) { restartQueued = true; return; }
  restarting = true;
  try {
    const fresh = new Simulation();
    const seed = Math.floor(Math.random() * 0xffff_ffff) + 1;
    fresh.load(seed === (engine.seed || 1) ? seed % 0xffff_ffff + 1 : seed);
    fresh.setFogDisabled(fogDisabled);
    fresh.setDevMaterials(devMaterials);
    fresh.setGameSettings(gameSettings);
    if (persist) revision = await writeCampaign(fresh.snapshot(), revision);
    engine = fresh;
    devSpecialties = devCheckpoint = undefined;
    dirty = false;
    ready();
    output({ kind: "restarted", ok: true, message: "Nouvelle partie." });
  } catch (error) {
    if (error instanceof SaveConflict) { persist = false; storageConflict = true; }
    output({ kind: "restarted", ok: false, message: "Le redémarrage a échoué. La partie en cours est conservée." });
  } finally {
    restarting = false;
  }
}

scope.onmessage = ({ data }: MessageEvent<WorkerInput>) => {
  if (data.kind === "init") { startup ??= initialize(data.persist, data.replay, data.settings); return; }
  if (data.kind === "settings") { applyGameSettings(data.settings); return; }
  if (data.kind === "replay-file") { void loadReplay(data.file); return; }
  if (!running) return;
  if ((restarting || restartQueued) && data.kind !== "pause" && data.kind !== "frame") return;
  switch (data.kind) {
    case "restart": void restart(); break;
    case "save": void save(!data.silent); break;
    case "fog": fogDisabled = data.disabled; engine.setFogDisabled(fogDisabled); break;
    case "shoot": {
      const cost = engine.launchPrice();
      const fired = !paused && engine.launch(data);
      if (fired) dirty = true;
      output({ kind: "shot", fired, stats: engine.stats(), cost });
      break;
    }
    case "inspect": output({ kind: "inspect", request: data.request, ...engine.inspect(data.x, data.y) }); break;
    case "dev-specialties":
      setDevSpecialties(data.choices);
      break;
    case "dev-materials":
      devMaterials = data.enabled;
      engine.setDevMaterials(devMaterials);
      output({ kind: "configuration", result: { ok: true, charge: 0 }, stats: engine.stats(), ...engine.configuration() });
      break;
    case "build":
    case "nugget":
    case "open-draft":
    case "nugget-passive": {
      const result = data.kind === "build" ? engine.reorderBuild(data.build)
        : data.kind === "open-draft" ? engine.openDraft()
        : data.kind === "nugget-passive" ? engine.redeemPassive(data.stat) : engine.redeemNugget(data.action, data.material, data.upgrade);
      if (result.ok) dirty = true;
      output({ kind: "configuration", result, stats: engine.stats(), ...engine.configuration() });
      break;
    }
    case "pause": paused = data.paused; break;
    case "locate": {
      const location = engine.locate();
      if (location) output({ kind: "locate", ...location });
      break;
    }
    case "next":
      if (engine.advance()) { dirty = true; ready(); void save(false); }
      break;
    case "frame": {
      const frame = engine.frame(data.view);
      const transfers = [frame.coords.buffer, frame.tiles.buffer, frame.balls.buffer, frame.impacts.buffer, frame.flow.buffer, frame.reactions.buffer, frame.beams.buffer];
      output({ kind: "frame", stats: engine.stats(), ...frame }, transfers as ArrayBuffer[]);
      break;
    }
    case "benchmark": engine.populateBenchmark(data.balls); break;
  }
};

setInterval(() => {
  if (!running) return;
  const now = performance.now();
  elapsed = paused || restarting || restartQueued ? 0 : Math.min(interval * 3, elapsed + now - last);
  last = now;
  while (elapsed >= interval) {
    const began = performance.now();
    if (engine.isMoving()) dirty = true;
    engine.step(matterBudget);
    const duration = performance.now() - began;
    if (duration > 12) matterBudget = Math.max(48, matterBudget - 10);
    else if (duration < 8) matterBudget = Math.min(140, matterBudget + 2);
    elapsed -= interval;
  }
}, 8);
setInterval(() => { void save(false); }, 30_000);
