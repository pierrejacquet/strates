export const WIDTH = 4096;
export const HEIGHT = 2560;
export const TILE = 64;
export const MAX_GUIDE_LENGTH = 115;
export const MIN_DRAG = 6;
export const MAX_SPEED = 5;
export const ACCELERATION_LIMIT = 1.75;
export const MIN_WATER_SPEED = 0.21;
export const MIN_LAVA_SPEED = 0.11;
export const ICE_RESTITUTION = 0.98;
export const rockGrades = [
  { name: "Roche", hits: 1 },
  { name: "Roche dure", hits: 3 },
  { name: "Roche super dure", hits: 6 },
] as const;
export const STANDARD_ROCK = 0;
export const START_ROCK_RADIUS = 7.5;
export const ADHESIVE_MOBILITY = 0.34;
export const WET_ADHESIVE_MOBILITY = 0.72;
export const FROZEN_ADHESIVE_HEAT = 14;
export const STEAM_HEAT_GAIN = 7;
export const STEAM_HEAT_CAP = 156;
export const ELASTIC_RESTITUTION = 1.11;
export const WATER_SHOCK_CELLS = 28;
export const WATER_SHOCK_RANGE = 6;
export const ROCK_STRESS_HOT = 84;
export const ROCK_STRESS_COLD = 14;
export const ROCK_RESTITUTION = 0.91;
export const BALL_RESTITUTION = 0.92;
export const FULL_BOUNCES = 3;
export const ADHESIVE_PIERCE_BASE = 1;
export const MAGNET_RANGE = 64;
export const VORTEX_RANGE = 8;
export const VORTEX_RANGE_BONUS = 4;
export const MAGNET_TICKS = 155;
export const GRAVITY_ACCELERATION = 0.020;
export const heatThresholds = { meltIce: 49, boilWater: 108, freezeWater: 11, hardenLava: 153, condenseSteam: 85, quenchLava: 42, coolBall: 28 } as const;
export const START_CAVITY_RADIUS = 3.2;
export const PIXEL_ZOOM = 24;
export const MAX_ZOOM = 96;
export const launchSpeed = (speedRank: number) => 0.38 + speedRank * 0.10;
export const INITIAL_RADIUS = 1 / 6;
export const launchRadius = (diameterRank: number) => INITIAL_RADIUS + diameterRank * .48;
export const shotRecoveryTicks = (cadenceRank: number) => Math.max(2, 9 - cadenceRank);
export const MIN_RADIUS = 0.12;
export const STARTING_CURRENCY = 24;
export const SHOT_COST = 8;
export const SHOT_COST_SLOPE = 6;
export const SHOT_COST_GROWTH = .017;
export const MAX_BALLS = 10_000;
export const DEFAULT_MATTER_BUDGET = 112;
export const SURFACE_HEIGHT = 18;
export const HEART_HITS = 10;
export const HEART_DIAMETER = 13;
export const HEART_CAVITY_RADIUS = 9;
export const minimumHeartDistance = (width: number, height: number) => Math.max(148, Math.floor(Math.min(width, height) * .34));
export const HEART_REWARD = 6;
export const HEART_REBUILD_RADIUS = 280;
export const HEART_REBUILD_MAX_RADIUS = Math.ceil(HEART_REBUILD_RADIUS * 1.34);
export function heartRebuildRadius(angle: number, seed: number) {
  const phase = (seed % 761) * Math.PI * 2 / 761;
  return HEART_REBUILD_RADIUS * (1 + .21 * Math.sin(angle * 3 + phase) + .09 * Math.cos(angle * 5 - phase) + .04 * Math.sin(angle * 9 + phase));
}
export const HEART_REBUILD_MIN_TICKS = 6;
export const HEART_REBUILD_PER_STEP = 80;
export const SURFACE_VENT_INTERVAL = 54;
export const HEART_TILE = 10;
export const BALL_FRAME_STRIDE = 7;
export const BEAM_FRAME_STRIDE = 5;

export enum Material { Air, Rock, Ice, Water, Lava, Steam, Adhesive, Elastic, Soft }
export const SHOCK_IMPACT = 10;
export const NUGGET_IMPACT = SHOCK_IMPACT + 1;
export const HEART_IMPACT = NUGGET_IMPACT + 1;
export enum BallEffect { Fire = 1, Magnet = 2, Pierce = 4, Boost = 8, Split = 16, Water = 32, Frost = 64, Shock = 128, Ricochet = 256, Gravity = 512, Poison = 1024, Arc = 2048, Laser = 4096, Spin = 8192, Vortex = 16384, VortexWide = 32768 }
export enum ReactionFlash { Poison, Arc, Laser, Regrowth, Freeze, Melt, WaterShock, ArcSurge, Blast }

export const materials = {
  [Material.Rock]: { name: "Roche", color: "#68647e", solid: true, heat: 30, hits: rockGrades[STANDARD_ROCK].hits },
  [Material.Ice]: { name: "Glace", color: "#82d3e6", solid: true, heat: 5, hits: 3 },
  [Material.Water]: { name: "Eau", color: "#387bc8", solid: false, heat: 27, hits: 0 },
  [Material.Lava]: { name: "Lave", color: "#ff7851", solid: false, heat: 232, hits: 0 },
  [Material.Steam]: { name: "Vapeur", color: "#afc8cf", solid: false, heat: 124, hits: 0 },
  [Material.Adhesive]: { name: "Collant", color: "#a9c876", solid: true, heat: 30, hits: 6 },
  [Material.Elastic]: { name: "Élastique", color: "#d291b8", solid: true, heat: 30, hits: 4 },
  [Material.Soft]: { name: "Mou", color: "#d8aa7b", solid: true, heat: 30, hits: 3 },
} as const;

export type Terrain = keyof typeof materials;
export const materialDensity: Record<Terrain, string> = {
  [Material.Rock]: "Minérale", [Material.Ice]: "Légère", [Material.Water]: "Moyenne", [Material.Lava]: "Élevée",
  [Material.Steam]: "Très faible", [Material.Adhesive]: "Moyenne", [Material.Elastic]: "Légère",
  [Material.Soft]: "Légère",
};
export const startingMaterials: Terrain[] = [Material.Rock, Material.Ice, Material.Water, Material.Lava, Material.Steam, Material.Adhesive, Material.Elastic];
export const isSolid = (m: number) => m === Material.Rock || m === Material.Ice || m === Material.Adhesive || m === Material.Elastic || m === Material.Soft;

export const actions = {
  ignite: { name: "Enflammer", glyph: "◆", color: "#ff8b67", cost: 2, unlock: 3200, detail: "Remplace le givre par du feu. La bille fond la glace, réchauffe la vapeur et vaporise l’eau avant de s’éteindre." },
  split: { name: "Diviser", glyph: "✦", color: "#c5a5ff", cost: 3, unlock: 4500, detail: "Chaque bille assez grande se divise. Deux étapes successives peuvent donner quatre billes." },
  accelerate: { name: "Accélérer", glyph: "↗", color: "#aaf18e", cost: 2, unlock: 16, detail: "Accélère dans la direction courante, jusqu’à 175 % de la vitesse de lancement." },
  magnet: { name: "Magnétiser", glyph: "⊙", color: "#ffc46b", cost: 3, unlock: 18000, detail: "Courbe doucement les trajectoires des billes voisines et leur transmet une rotation dans le sens de leur orbite." },
  pierce: { name: "Percer", glyph: "⇢", color: "#81dcf2", cost: 3, unlock: 27000, detail: "Traverse les prochains pixels collants à pleine vitesse et les arrache." },
  freeze: { name: "Givrer", glyph: "❄", color: "#a1eaff", cost: 3, unlock: 2400, detail: "Remplace le feu par du givre. Gèle l’eau, durcit le collant et solidifie la lave." },
  shock: { name: "Choc chargé", glyph: "✹", color: "#f5d485", cost: 3, unlock: Infinity, detail: "Charge le prochain impact de la bille pour frapper plus fort et briser les blocs voisins." },
  ricochet: { name: "Rebond sans perte", glyph: "↶", color: "#a9e3af", cost: 2, unlock: Infinity, detail: "La bille conserve sa vitesse sur certains rebonds. Le nombre de rebonds protégés augmente avec le rang." },
  gravity: { name: "Gravité du tir", glyph: "⇣", color: "#cfafff", cost: 3, unlock: 13000, detail: "Applique une gravité dans la direction d’origine du tir, même après un rebond." },
  poison: { name: "Venin corrosif", glyph: "✣", color: "#a9f465", cost: 2, unlock: Infinity, detail: "Contamine le point d’impact. Le venin ronge le solide puis se transmet à ses voisins." },
  arc: { name: "Orage", glyph: "ϟ", color: "#8df1ff", cost: 2, unlock: Infinity, detail: "Foudroie régulièrement les parois proches. L’eau transmet la décharge à ses berges." },
  laser: { name: "Laser", glyph: "⇢", color: "#ff81bc", cost: 2, unlock: Infinity, detail: "Une fois activé, le rayon continu perce, vaporise l’eau et se réfléchit en partie sur la glace. Orage augmente sa portée et sa pénétration." },
  vortex: { name: "Trou noir", glyph: "◉", color: "#bd9cff", cost: 4, unlock: Infinity, detail: `Une fois activé, attire l’eau et la vapeur dans un rayon de ${VORTEX_RANGE} cellules tant que la bille est en jeu.` },
} as const;

export type Action = keyof typeof actions;
export const nuggetPowers = ["poison", "arc", "laser"] as const satisfies readonly Action[];
export const powers = [...nuggetPowers, "shock", "ricochet", "vortex"] as const;
export type Power = typeof powers[number];
export type PowerUpgrade = "fan" | "range" | "force" | "branches" | "tempo" | "orbit" | "focus" | "reservoir" | "scour" | "seep" | "duration" | "relay" | "tide" | "eddy" | "ring" | "breaker" | "ripple" | "reserve" | "glance" | "spring";
export type NuggetOffer = { id: Action; upgrade?: PowerUpgrade };
export type Rarity = "common" | "rare" | "legendary";
export type DraftCard = { id: Action | keyof Lineage; upgrade?: PowerUpgrade; rarity: Rarity };
export type PowerLoadout = Partial<Record<Power, { rank: number; equipped: boolean; baseRank?: number; upgrades?: PowerUpgrade[] }>>;
export type DevSpecialties = Partial<Record<Power, PowerUpgrade[]>>;
export type PowerVariants = Partial<Record<PowerUpgrade, { name: string; detail: string }>>;
export const powerVariants: Partial<Record<Power, PowerVariants>> = {
  laser: {
    fan: { name: "Multiplication", detail: "Trois rayons espacés de 120°" },
    range: { name: "Portée", detail: "+6 cellules de portée" },
    force: { name: "Puissance", detail: "+1 dégât et +2 blocs traversés" },
    orbit: { name: "Danse des lames", detail: "Le faisceau pivote autour de la bille. Portée réduite." },
    focus: { name: "Focalisation", detail: "Un rayon plus long qui s’arrête au premier solide" },
  },
  arc: {
    range: { name: "Portée", detail: "+6 cellules de portée" },
    branches: { name: "Arcs multiples", detail: "+2 cibles par décharge" },
    tempo: { name: "Cadence", detail: "Éclairs 7 pas plus rapprochés" },
    force: { name: "Surtension", detail: "4 dégâts sur la cible la plus proche" },
    duration: { name: "Nuage d’orage", detail: "L’orage persiste deux fois plus longtemps après l’impact" },
    relay: { name: "Relais aquatique", detail: "La décharge atteint deux berges supplémentaires dans l’eau" },
  },
  poison: {
    scour: { name: "Morsure acide", detail: "2 dégâts par cellule contaminée, avec une propagation raccourcie" },
    seep: { name: "Veines toxiques", detail: "La corrosion progresse deux cellules plus loin" },
    reservoir: { name: "Réservoir de venin", detail: "La bille reste toxique deux fois plus longtemps" },
    tempo: { name: "Corrosion vive", detail: "Le venin agit deux fois plus vite" },
  },
  vortex: {
    range: { name: "Horizon élargi", detail: `+${VORTEX_RANGE_BONUS} cellules au rayon d’attraction` },
    tide: { name: "Marée noire", detail: "Attire davantage d’eau à chaque pulsation" },
    eddy: { name: "Aspiration de vapeur", detail: "Attire davantage de vapeur à chaque pulsation" },
  },
  shock: {
    ring: { name: "Anneau de fracture", detail: "+1 cellule de rayon sur le choc chargé" },
    breaker: { name: "Coin de rupture", detail: "+2 dégâts directs au prix d’une onde plus étroite" },
    ripple: { name: "Marée de choc", detail: "+2 cellules et jusqu’à 4 parois de plus dans l’eau" },
  },
  ricochet: {
    reserve: { name: "Réserve de rebonds", detail: "+3 rebonds protégés à l’activation" },
    glance: { name: "Rebond rasant", detail: "Un rebond rasant préserve une charge, au plus une fois tous les 12 pas" },
    spring: { name: "Ressort armé", detail: "L’élastique consomme une charge pour accélérer davantage la bille" },
  },
};
export const isPower = (action: Action): action is Power => (powers as readonly Action[]).includes(action);
export const MAX_POWER_RANK = 3;
export const arcProfile = (rank: number, upgrades: readonly PowerUpgrade[] = []) => ({
  range: 9 + rank * 2 + (upgrades.includes("range") ? 6 : 0),
  targets: rank + 1 + (upgrades.includes("branches") ? 2 : 0),
  interval: 25 - rank * 3 - (upgrades.includes("tempo") ? 7 : 0),
  primaryDamage: upgrades.includes("force") ? 4 : 2,
});
export const MAX_ARC_RANGE = arcProfile(MAX_POWER_RANK, ["range"]).range;
export const powerEffects: Record<Power, readonly string[]> = {
  poison: ["1 propagation", "2 propagations", "3 propagations"],
  arc: [1, 2, 3].map(rank => {
    const { range, targets } = arcProfile(rank);
    return `Portée ${range} · ${targets} cibles`;
  }),
  laser: ["Portée 13 · 3 blocs", "Portée 17 · 4 blocs", "Portée 21 · 5 blocs"],
  shock: ["Charge le choc suivant", "Rayon du choc +1", "Rayon du choc +2"],
  ricochet: [`${FULL_BOUNCES} rebonds protégés`, `${FULL_BOUNCES + 2} rebonds protégés`, `${FULL_BOUNCES + 4} rebonds protégés`],
  vortex: Array<string>(3).fill(`Attraction permanente · rayon ${VORTEX_RANGE}`),
};
export const nuggetPool = [...powers, "split", "pierce", "magnet", "ignite", "freeze", "gravity", "accelerate"] as const satisfies readonly Action[];
export const isRareDiscovery = (id: Action | keyof Lineage) =>
  id === "poison" || id === "arc" || id === "laser" || id === "magnet";
export type Build = Partial<Record<Terrain, Action[]>>;
export type Lineage = { diameter: number; power: number; cadence: number; speed: number; thermalMass: number; conduction: number };
export const eventUnlockHints: Partial<Record<Action, string>> = {
  ignite: "Une bille doit s’enflammer dans la lave.",
  freeze: "Une bille doit se refroidir sur la glace.",
  gravity: "Une bille doit être soulevée par la vapeur.",
};
export const actionUnlocked = (action: Action, total: number, earned: readonly Action[], legacy: readonly Action[] = []) =>
  legacy.includes(action) || (total >= actions[action].unlock && (eventUnlockHints[action] === undefined || earned.includes(action)));
export const actionMaterial = (build: Build, action: Action) =>
  (Object.keys(build).map(Number) as Terrain[]).find(id => build[id]?.includes(action));
export type Shot = { x: number; y: number; dx: number; dy: number };
export const startingBuild: Build = {};
export const initialLineage: Lineage = { diameter: 0, power: 0, cadence: 0, speed: 0, thermalMass: 0, conduction: 0 };
export const passiveThresholds: Record<keyof Lineage, number> = {
  speed: 850, diameter: 64, power: 1200, cadence: 1600, thermalMass: 2600, conduction: 6200,
};
export const upgrades = {
  diameter: { label: "Grossir", glyph: "◉", detail: "Agrandit les nouvelles billes et facilite leur division. Les dégâts d’impact restent identiques." },
  power: { label: "Zone d’impact", glyph: "✦", detail: "Les premiers rangs ébrèchent les voisins directs. Le rayon augmente tous les trois rangs, jusqu’à quatre cellules." },
  cadence: { label: "Fronde vive", glyph: "↟", detail: "Réduit le délai entre deux tirs." },
  speed: { label: "Vitesse de base", glyph: "↠", detail: "Augmente la vitesse au lancement." },
  thermalMass: { label: "Inertie thermique", glyph: "◈", detail: "La bille conserve plus longtemps sa chaleur ou son froid." },
  conduction: { label: "Conductivité", glyph: "✧", detail: "Transmet davantage de chaleur ou de froid à la matière touchée." },
} as const;
export const passiveBranches = [
  { name: "Fronde", nodes: ["speed", "cadence"] },
  { name: "Noyau", nodes: ["diameter", "thermalMass", "conduction"] },
  { name: "Impact", nodes: ["power"] },
] as const satisfies readonly { name: string; nodes: readonly (keyof Lineage)[] }[];
export const passivePrerequisites: Partial<Record<keyof Lineage, keyof Lineage>> = {
  cadence: "speed", thermalMass: "diameter", conduction: "thermalMass",
};
export const passiveMaxRank = (key: keyof Lineage) => key === "diameter" ? 1 : key === "thermalMass" || key === "conduction" ? 3 : 12;
export const impactRadius = (rank: number) => rank > 0 ? Math.min(4, 1 + Math.floor((rank - 1) / 3)) : 0;
export const budget = (total: number) => 15 + Math.min(20, Math.floor(Math.sqrt(total / 350)));
export const pointsFor = (total: number) => Math.max(Number(total >= passiveThresholds.diameter), Math.floor(Math.sqrt(total / 160)));
export const descentThreshold = (level: number, target: number) => Math.min(target, 240 + Math.min(level - 1, 8) * 100);
export const layerProfile = (level: number) => {
  if (level <= 1) return { name: "Roche claire", ice: .035, adhesive: .079, elastic: .021, cavity: .018 };
  const strata = (level - 2) % 3;
  if (strata === 0) return { name: "Cavernes profondes", ice: .032, adhesive: .075, elastic: .02, cavity: .048 };
  if (strata === 1) return { name: "Veines froides", ice: .065, adhesive: .066, elastic: .023, cavity: .021 };
  return { name: "Strates visqueuses", ice: .03, adhesive: .127, elastic: .018, cavity: .02 };
};
export const lineageCost = (lineage: Lineage) => Object.values(lineage).reduce((sum, rank) => sum + rank * (rank + 1) / 2, 0);
export const costOf = (build: Build) => Object.values(build).flat().reduce((sum, action) => sum + actions[action].cost, 0);
export const liveBoostPrice = (build: Build, { power, thermalMass, conduction }: Lineage, loadout: PowerLoadout = {}) => {
  const cost = costOf(build);
  const ranks = powers.reduce((total, action) => {
    if (actionMaterial(build, action) === undefined) return total;
    const entry = loadout[action];
    return total + actions[action].cost * ((entry?.baseRank ?? entry?.rank ?? 1) - 1 + (entry?.upgrades?.length ?? 0));
  }, 0);
  return Math.ceil(cost * .65 + cost * cost / 55) + power * 2 + thermalMass + conduction + ranks;
};
export function shotBreakdown(build: Build, lineage: Lineage, shotsFired: number, loadout: PowerLoadout = {}) {
  const upgrades = liveBoostPrice(build, lineage, loadout) + lineage.diameter + lineage.speed + lineage.cadence;
  const escalation = Math.min(Number.MAX_SAFE_INTEGER - SHOT_COST - upgrades, Math.round(
    SHOT_COST_SLOPE * Math.expm1(shotsFired * Math.log1p(SHOT_COST_GROWTH)) / SHOT_COST_GROWTH,
  ));
  return { base: SHOT_COST, upgrades, escalation, total: SHOT_COST + upgrades + escalation };
}
export const shotCost = (build: Build, lineage: Lineage, shotsFired = 0, loadout: PowerLoadout = {}) => shotBreakdown(build, lineage, shotsFired, loadout).total;
export type ConfigurationResult = { ok: true; charge: number } | { ok: false; message: string };

export type GameSettings = { ballCollisions: boolean };
export const DEFAULT_SETTINGS: GameSettings = { ballCollisions: true };

export type WorkerInput =
  | { kind: "init"; persist: boolean; replay?: boolean; settings?: GameSettings }
  | { kind: "settings"; settings: GameSettings }
  | { kind: "replay-file"; file: ArrayBuffer }
  | { kind: "restart" }
  | { kind: "save"; silent?: boolean }
  | { kind: "fog"; disabled: boolean }
  | { kind: "dev-materials"; enabled: boolean }
  | { kind: "dev-specialties"; choices: DevSpecialties | null }
  | ({ kind: "shoot" } & Shot)
  | { kind: "inspect"; x: number; y: number; request: number }
  | { kind: "build"; build: Build }
  | { kind: "nugget"; action: Action; material: Terrain; upgrade?: PowerUpgrade }
  | { kind: "open-draft" }
  | { kind: "nugget-passive"; stat: keyof Lineage }
  | { kind: "frame"; view?: FieldView }
  | { kind: "pause"; paused: boolean }
  | { kind: "next" }
  | { kind: "locate" }
  | { kind: "benchmark"; balls: number };

export type Stats = {
  level: number; seed: number; target: number; destroyed: number; total: number;
  currency: number; shotCost: number; shotsFired: number; balls: number; active: number; tickMs: number; ticks: number;
  touched: Terrain[]; earned: Action[]; legacyActions: Action[];
  descentReady: boolean;
  heart?: "buried" | "revealed" | "extracted";
  devHeart?: { x: number; y: number; seed: number };
  arrivalShot: boolean;
  nuggets: number;
  nuggetOffers: NuggetOffer[];
  passiveOffer?: keyof Lineage;
  draftCards?: DraftCard[];
  powers: PowerLoadout;
  trialShot: boolean;
  draft: { price: number; opened: boolean; complete: boolean };
  debt: number;
};
export type WorkerOutput =
  | { kind: "ready"; stats: Stats; build: Build; lineage: Lineage; resumed: boolean; devSpecialties?: DevSpecialties; fromDevSpecialties?: true }
  | { kind: "frame"; stats: Stats; coords: Uint16Array; tiles: Uint8Array; balls: Float32Array; impacts: Float32Array; flow: Float32Array; reactions: Float32Array; beams: Float32Array }
  | ({ kind: "inspect"; request: number } & PixelInspection)
  | { kind: "shot"; fired: boolean; stats: Stats; cost: number }
  | { kind: "configuration"; result: ConfigurationResult; stats: Stats; build: Build; lineage: Lineage }
  | { kind: "saved"; ok: boolean; message: string }
  | { kind: "restarted"; ok: boolean; message: string }
  | { kind: "locate"; x: number; y: number }
  | { kind: "error"; message: string };

export type PixelInspection = {
  material: Terrain | null; hits: number; maxHits: number; rockGrade?: number; temperature?: number;
  coating?: "wet" | "frozen"; nugget?: boolean; heart?: boolean; sealed?: boolean; available: boolean;
};
export type FieldView = { left: number; top: number; right: number; bottom: number };
