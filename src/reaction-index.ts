import {
  ADHESIVE_MOBILITY, ICE_RESTITUTION, MIN_LAVA_SPEED,
  MIN_WATER_SPEED, Material as M, ROCK_RESTITUTION, ELASTIC_RESTITUTION, WET_ADHESIVE_MOBILITY, WATER_SHOCK_RANGE,
  actions, heatThresholds as heat,
  isSolid, materials, rockGrades,
} from "./rules.js";
import type { Action, Terrain } from "./rules.js";

export type BallState = "neutral" | "fire" | "frost" | Action;
export type Sample = "bounce" | "soft" | "adhesive" | "pass" | "rise" | "fall" | "steam" | "melt" | "ice" | "stone" | "heat" | "barrier" | "displace";
export type Reaction = { title: string; detail: string; sample: Sample | Action; matterEffect?: boolean; result?: M };

export const terrains = (Object.keys(materials).map(Number) as Terrain[]).filter(material => material !== M.Soft);
export const substances = [M.Air, ...terrains];
export const states: BallState[] = ["neutral", "fire", "frost", "pierce", "shock", "ricochet", "gravity", "poison", "arc", "laser", "vortex"];
export const materialName = (id: M) => id === M.Air ? "Air" : materials[id].name;
export const materialColor = (id: M) => id === M.Air ? "#acb4b0" : materials[id].color;
export const stateName = (id: BallState) => {
  if (id === "neutral") return "Bille simple";
  if (id === "fire") return "Feu";
  if (id === "frost") return "Givre";
  return actions[id].name;
};
export const stateColor = (id: BallState) => id === "fire" ? actions.ignite.color :
  id === "frost" ? actions.freeze.color : id === "neutral" ? "#d9ecc0" : actions[id].color;

const response = (title: string, detail: string, sample: Reaction["sample"], matterEffect = false, result?: M): Reaction =>
  ({ title, detail, sample, matterEffect, ...(result === undefined ? {} : { result }) });
const pct = (value: number) => `${Math.round(value * 100)} %`;
const minimumSpeed = (value: number) => value.toLocaleString("fr-FR");

export const baseContacts: Record<M, Reaction> = {
  [M.Air]: response("Trajectoire libre", "La bille avance sans gravité de base. L’air ne déclenche aucune chaîne.", "pass"),
  [M.Rock]: response("Rebond", `La composante normale conserve ${pct(ROCK_RESTITUTION)} de sa vitesse. La roche résiste ${rockGrades.map(grade => grade.hits).join(", ")} coups selon sa densité.`, "bounce"),
  [M.Ice]: response("Rebond froid", `Conserve ${pct(ICE_RESTITUTION)} de la vitesse normale et échange de la chaleur. Descendre à ${heat.coolBall} ou moins compte pour la découverte du givre.`, "bounce"),
  [M.Water]: response("Frein liquide", `L’eau freine la bille jusqu’à une vitesse minimale de ${minimumSpeed(MIN_WATER_SPEED)} cellule par pas.`, "fall"),
  [M.Lava]: response("Ignition", `La lave allume une bille neutre et la freine jusqu’à ${minimumSpeed(MIN_LAVA_SPEED)} cellule par pas. Ce contact compte pour la découverte du feu.`, "ignite", true),
  [M.Steam]: response("Vapeur d’eau", "La vapeur se condense au froid. Une poche suffisamment dense soulève la bille.", "rise"),
  [M.Adhesive]: response("Traversée visqueuse", `La bille avance à ${pct(ADHESIVE_MOBILITY)} de sa vitesse dans le collant. Un choc rapide arrache plus de matière.`, "adhesive"),
  [M.Elastic]: response("Rebond propulsé", `Le rebond restitue ${pct(ELASTIC_RESTITUTION)} de la vitesse normale. Ce contact compte pour Rebond sans perte.`, "bounce"),
  [M.Soft]: response("Roche dure", "Les anciennes zones molles deviennent de la roche dure.", "bounce"),
};

export function ballContact(state: BallState, target: M): Reaction {
  const fire = state === "fire" || state === "ignite";
  const frost = state === "frost" || state === "freeze";
  if (fire && target === M.Water) return response("Vapeur, puis extinction",
    "Le pixel d’eau touché devient vapeur et le feu s’éteint.", "steam", true, M.Steam);
  if (fire && target === M.Ice) return response("Fonte", "La glace devient eau. Si la glace comptait dans l’objectif, sa fonte crédite le pixel et un éclat.", "melt", true, M.Water);
  if (fire && target === M.Steam) return response("Vapeur réchauffée", "La flamme réchauffe la vapeur sans la consommer. La vapeur chaude peut ensuite faire fondre la glace à son contact.", "heat", true);
  if ((fire || frost) && target === M.Rock) return response("Choc thermique", "Dans la roche dure et super dure, une alternance de chaud et de froid retire deux points de résistance supplémentaires au pixel touché.", "heat", true);
  if (frost && target === M.Water) return response("Gel", "L’eau devient glace, sans ajouter de pixel à l’objectif.", "ice", true, M.Ice);
  if (frost && target === M.Adhesive) return response("Collant cassant", "Le givre froid durcit le collant. La bille rebondit dessus et un impact puissant peut le casser d’un coup.", "ice", true);
  if (frost && target === M.Lava) return response("Solidification", "La lave devient roche. La bille garde son givre.", "stone", true, M.Rock);
  if (frost && target === M.Steam) return response("Condensation possible",
    `Une bille à ${heat.freezeWater} ou moins peut condenser la vapeur si elle la refroidit sous ${heat.condenseSteam}. Le givre seul ne garantit pas ce résultat.`, "heat", true, M.Water);
  if (state === "pierce" && target === M.Adhesive) return response("Perforation",
    "Une charge arrache un pixel collant touché et évite le frein visqueux tant qu’une charge est disponible.", "pierce", true, M.Air);
  if (state === "ricochet" && isSolid(target) && target !== M.Adhesive) return target === M.Elastic
    ? response("Rebond propulsé", "L’élastique accélère la bille. La charge de rebond est conservée.", "ricochet")
    : response("Rebond sans perte", actions.ricochet.detail, "ricochet", true);
  if (state === "shock" && target === M.Elastic) return response("Choc concentré", "L’élastique absorbe l’onde de choc. L’énergie se concentre sur le pixel touché pour le fissurer ou le briser.", "shock", true);
  if (state === "shock" && isSolid(target)) return response("Choc de zone", "Au rang I, la cible directe prend deux dégâts. L’onde retire un point de résistance dans un rayon de deux cellules. Le choc est ensuite consommé.", "shock", true);
  if (state === "shock" && target === M.Water) return response("Onde dans l’eau", `Le choc se propage dans l’eau connectée et retire un point de résistance aux parois atteintes, jusqu’à ${WATER_SHOCK_RANGE} cellules du contact dans l’eau.`, "shock", true);
  if (state === "poison" && isSolid(target)) return response("Corrosion", "Le venin ronge le point touché et se propage dans les solides voisins. La matière peut se reconstruire après avoir été rongée.", "poison", true);
  if (state === "vortex" && (target === M.Water || target === M.Steam)) return response("Aspiration", "Le trou noir rapproche l’eau et la vapeur par petites pulsations. Les fluides restent dans le plateau.", "vortex", true);
  if (state === "arc" && target === M.Water) return response("Conduction", "La décharge traverse la poche d’eau et frappe les blocs qui la bordent. Une bille peut ainsi atteindre plusieurs berges sans les toucher.", "arc", true);
  if (state === "arc" && isSolid(target)) return response("Décharge", "Au rang I, la bille foudroie jusqu’à deux parois à 11 cellules. La cible la plus proche subit 2 dégâts, les autres 1. Surtension porte le premier impact à 4 dégâts.", "arc", true);
  if (state === "laser" && target === M.Air) return response("Rayon en attente", "Chaque rayon s’allume dès qu’il trouve un solide ou de l’eau dans sa direction, à portée.", "laser");
  if (state === "laser" && target === M.Water) return response("Vaporisation en ligne", "Le rayon vaporise l’eau à portée sur son trajet. La vapeur produite est plus chaude que celle créée au contact d’une bille en feu.", "steam", true, M.Steam);
  if (state === "laser" && target === M.Ice) return response("Réflexion et fonte", "Une partie du rayon se réfléchit à la surface. La glace chauffe et peut fondre le long du rayon transmis.", "laser", true, M.Water);
  if (state === "laser" && target === M.Adhesive) return response("Écran visqueux", "Le collant arrête le rayon et ne perd qu’un point de résistance. Le laser peut traverser les cellules atteintes par le venin.", "laser", true);
  if (state === "laser" && isSolid(target)) return response("Percée", "Le rayon suit la direction de la bille et retire un point de résistance aux premiers solides qu’il traverse. Orage augmente sa portée et sa pénétration.", "laser", true);
  if (target === M.Lava && fire) return response("Flamme maintenue", "La lave poursuit son freinage visqueux et l’échange de chaleur. Elle ne réarme pas une bille qui brûle déjà.", "fall");
  if (state === "gravity" && target === M.Steam) return response("Forces cumulées",
    "La poussée vers le haut du milieu se combine avec l’accélération selon le tir d’origine. Elles peuvent s’opposer.", "gravity", true);
  return baseContacts[target];
}

export function matterContact(a: M, b: M): Reaction {
  if (a === M.Air && b === M.Air) return response("Vide", "Aucun échange entre deux cellules vides.", "pass");
  if (a === M.Air || b === M.Air) {
    const material = a === M.Air ? b : a;
    if (isSolid(material)) return response("Solide en place", "La gravité des fluides ne fait pas tomber les solides.", "barrier");
    const rises = material === M.Steam;
    return response(rises ? "Monte" : "S’écoule", rises
      ? "La vapeur monte et s’accumule sous les plafonds fermés. Une fissure ouverte jusqu’au ciel lui permet de quitter le plateau."
      : "Le liquide descend dans l’air, se décale sur les côtés s’il rencontre un obstacle et s’accumule dans les creux.", rises ? "rise" : "fall", true);
  }
  const pair = (first: M, second: M) => a === first && b === second || a === second && b === first;
  if (pair(M.Water, M.Lava)) return response("Bouillonnement",
    `L’eau devient vapeur et la lave perd ${heat.quenchLava} unités thermiques. À ${heat.hardenLava} ou moins, elle devient roche.`, "steam", true, M.Steam);
  if (pair(M.Water, M.Steam)) return response("Déplacement",
    "L’eau peut descendre à travers ce fluide en échangeant sa place avec lui. La chaleur continue de circuler.", "displace", true);
  if (pair(M.Lava, M.Steam)) return response("Traversée visqueuse",
    "La lave descend à travers le fluide montant et le déplace, avec un écoulement plus lent que celui de l’eau.", "displace", true);
  if (pair(M.Water, M.Adhesive)) return response("Collant rincé", `Au bord de l’eau, le collant laisse passer la bille à ${pct(WET_ADHESIVE_MOBILITY)} de sa vitesse. Le frein redevient normal lorsque l’eau s’éloigne.`, "barrier", true);
  if (pair(M.Lava, M.Adhesive)) return response("Croûte de lave", "Le collant absorbe une partie de la chaleur. La lave qui refroidit assez forme une croûte de roche sur le collant, qui garde sa nature.", "stone", true, M.Rock);
  if (pair(M.Ice, M.Lava)) return response("Fonte et refroidissement",
    "La glace reçoit de la chaleur et peut fondre. La lave qui refroidit assez devient roche. L’eau produite peut ensuite bouillir avec la lave restante.", "melt", true, M.Water);
  if (pair(M.Ice, M.Steam)) return response("Condensation et fonte",
    "La glace peut fondre par transfert thermique. La vapeur directement refroidie sous son seuil par la glace condense.", "melt", true, M.Water);
  if (pair(M.Ice, M.Water)) return response("Gel ou fonte", "Le transfert peut geler l’eau ou faire fondre la glace selon la température atteinte par chaque cellule.", "ice", true, M.Ice);
  if (isSolid(a) !== isSolid(b)) return response("Paroi et chaleur",
    "Le solide bloque le déplacement du fluide et peut échanger de la chaleur. Toute transition éventuelle suit les seuils thermiques.", "barrier");
  return response(a === b ? "Même matière" : "Échange thermique",
    "Un écart thermique peut transférer de la chaleur s’il suffit à réveiller l’échange. Les transitions éventuelles suivent les seuils. Aucune règle propre à cette paire.", "heat");
}

