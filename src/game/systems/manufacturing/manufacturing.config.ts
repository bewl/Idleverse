import type { ManufacturingRecipeDefinition } from '@/types/game.types';
import { MODULE_DEFINITIONS } from '@/game/systems/fleet/fleet.config';

// ─── Research constants ────────────────────────────────────────────────────

/** Base time in seconds for researching from level 0 → 1. Each subsequent level
 *  takes 50% longer: totalTime = BASE_RESEARCH_TIME × 1.5^currentLevel */
export const BASE_RESEARCH_TIME = 300; // 5 minutes

/** Base time in seconds for copying (same formula, 0.5× rate). */
export const BASE_COPY_TIME_MULTIPLIER = 0.5;

/** Default number of concurrent research/copy slots (with the first step of the Blueprint lab licence). */
export const DEFAULT_RESEARCH_SLOTS = 3;

// ─── Blueprint definitions ─────────────────────────────────────────────────
// One entry per T1 recipe: itemId → { researchDatacore, t2RecipeId }

export interface BlueprintDefinition {
  /** Which research core is consumed per research level-up (1 per level). */
  datacoreId: string;
  /** T2 recipe ID unlocked when this BPO reaches researchLevel 5. null = no T2 upgrade. */
  t2RecipeId: string | null;
}

function getModuleRecipeId(moduleId: string): string {
  return `recipe-module-${moduleId}`;
}

const BUILT_MODULES = Object.values(MODULE_DEFINITIONS).filter(module => !module.unique);

const T1_MODULE_RECIPE_IDS = BUILT_MODULES.map(module => getModuleRecipeId(module.id));

const MODULE_BLUEPRINT_DEFINITIONS: Record<string, BlueprintDefinition> = Object.fromEntries(
  BUILT_MODULES.map(module => [
    getModuleRecipeId(module.id),
    {
      datacoreId: module.slotType === 'high' || module.slotType === 'low'
        ? 'datacore-mechanical'
        : 'datacore-electronic',
      t2RecipeId: null,
    },
  ]),
);

const MODULE_RECIPES: Record<string, ManufacturingRecipeDefinition> = Object.fromEntries(
  BUILT_MODULES.map(module => {
    const baseTime = module.slotType === 'high' ? 80 : module.slotType === 'mid' ? 70 : 60;
    const timeCost = module.id.endsWith('-ii') ? baseTime + 35 : baseTime;
    return [
      getModuleRecipeId(module.id),
      {
        id: getModuleRecipeId(module.id),
        name: module.name,
        description: module.description,
        inputs: module.buildCost,
        outputs: { [module.id]: 1 },
        timeCost,
        category: 'module',
      } satisfies ManufacturingRecipeDefinition,
    ];
  }),
);

export const BLUEPRINT_DEFINITIONS: Record<string, BlueprintDefinition> = {
  'craft-hull-plate':       { datacoreId: 'datacore-mechanical', t2RecipeId: 'craft-advanced-hull-plate' },
  'craft-thruster-node':    { datacoreId: 'datacore-mechanical', t2RecipeId: 'craft-advanced-thruster-node' },
  'craft-condenser-coil':   { datacoreId: 'datacore-electronic', t2RecipeId: 'craft-advanced-condenser-coil' },
  'craft-sensor-cluster':   { datacoreId: 'datacore-electronic', t2RecipeId: null },
  'craft-mining-laser':     { datacoreId: 'datacore-mechanical', t2RecipeId: null },
  'craft-shield-emitter':   { datacoreId: 'datacore-electronic', t2RecipeId: null },
  'craft-armor-honeycomb':  { datacoreId: 'datacore-mechanical', t2RecipeId: null },
  'craft-reactor-lattice':  { datacoreId: 'datacore-electronic', t2RecipeId: null },
  'craft-targeting-bus':    { datacoreId: 'datacore-electronic', t2RecipeId: null },
  'recipe-ship-shuttle':    { datacoreId: 'datacore-mechanical', t2RecipeId: null },
  'recipe-ship-frigate':    { datacoreId: 'datacore-starship',   t2RecipeId: 'recipe-ship-assault-frigate' },
  'recipe-ship-mining-frigate': { datacoreId: 'datacore-mechanical', t2RecipeId: 'recipe-ship-covert-ops' },
  'recipe-ship-hauler':     { datacoreId: 'datacore-mechanical', t2RecipeId: null },
  'recipe-ship-destroyer':  { datacoreId: 'datacore-starship',   t2RecipeId: 'recipe-ship-command-destroyer' },
  'recipe-ship-cruiser':    { datacoreId: 'datacore-starship',   t2RecipeId: null },
  'recipe-ship-exhumer':    { datacoreId: 'datacore-mechanical', t2RecipeId: null },
  ...MODULE_BLUEPRINT_DEFINITIONS,
};

// ─── Component recipes ─────────────────────────────────────────────────────

export const MANUFACTURING_RECIPES: Record<string, ManufacturingRecipeDefinition> = {

  'craft-hull-plate': {
    id: 'craft-hull-plate', name: 'Hull Plate',
    description: 'Structural plating rolled from Ferrite and Silite minerals.',
    inputs: { 'ferrite': 40, 'silite': 20 },
    outputs: { 'hull-plate': 1 },
    timeCost: 30,
    category: 'component',
  },

  'craft-thruster-node': {
    id: 'craft-thruster-node', name: 'Thruster Node',
    description: 'Propulsion subassembly manufactured from Vexirite and Cindrium.',
    inputs: { 'vexirite': 30, 'noxium': 10 },
    outputs: { 'thruster-node': 1 },
    timeCost: 45,
    category: 'component',
  },

  'craft-condenser-coil': {
    id: 'craft-condenser-coil', name: 'Condenser Coil',
    description: 'Power-storage coil for capacitors and shield systems.',
    inputs: { 'isorium': 25, 'silite': 15 },
    outputs: { 'condenser-coil': 1 },
    timeCost: 40,
    category: 'component',
  },

  'craft-sensor-cluster': {
    id: 'craft-sensor-cluster', name: 'Sensor Cluster',
    description: 'Navigation and deep-space scanning module.',
    inputs: { 'isorium': 40, 'vexirite': 20 },
    outputs: { 'sensor-cluster': 1 },
    timeCost: 60,
    category: 'component',
    requiredLicence: { id: 'electronics', step: 1 },
  },

  'craft-mining-laser': {
    id: 'craft-mining-laser', name: 'Laser Core',
    description: 'The emitter at the heart of every cutting beam.',
    inputs: { 'ferrite': 30, 'vexirite': 20, 'isorium': 10 },
    outputs: { 'mining-laser': 1 },
    timeCost: 50,
    category: 'component',
  },

  'craft-shield-emitter': {
    id: 'craft-shield-emitter', name: 'Shield Emitter',
    description: 'Defensive shield projector for combat-capable vessels.',
    inputs: { 'isorium': 30, 'noxium': 15, 'silite': 20 },
    outputs: { 'shield-emitter': 1 },
    timeCost: 70,
    category: 'component',
    requiredLicence: { id: 'electronics', step: 1 },
  },

  'craft-armor-honeycomb': {
    id: 'craft-armor-honeycomb', name: 'Armor Honeycomb',
    description: 'Layered armor mesh used in cruiser hull bands and reinforced combat fittings.',
    inputs: { 'ferrite': 55, 'silite': 20, 'noxium': 10 },
    outputs: { 'armor-honeycomb': 1 },
    timeCost: 55,
    category: 'component',
  },

  'craft-reactor-lattice': {
    id: 'craft-reactor-lattice', name: 'Reactor Lattice',
    description: 'Power-distribution frame for cruiser reactors and high-draw combat systems.',
    inputs: { 'isorium': 35, 'noxium': 20, 'fluxite': 12 },
    outputs: { 'reactor-lattice': 1 },
    timeCost: 70,
    category: 'component',
    requiredLicence: { id: 'electronics', step: 1 },
  },

  'craft-targeting-bus': {
    id: 'craft-targeting-bus', name: 'Targeting Bus',
    description: 'Signal-routing backbone for cruiser targeting computers and fire-control systems.',
    inputs: { 'vexirite': 25, 'isorium': 20, 'fluxite': 10 },
    outputs: { 'targeting-bus': 1 },
    timeCost: 65,
    category: 'component',
    requiredLicence: { id: 'electronics', step: 1 },
  },

  ...MODULE_RECIPES,

  // ─── Ship recipes ──────────────────────────────────────────────────────────

  'recipe-ship-shuttle': {
    id: 'recipe-ship-shuttle', name: 'Shuttle',
    description: 'Entry-level hull. Fast to produce, ideal as first ship.',
    inputs: { 'hull-plate': 4, 'thruster-node': 2 },
    outputs: { 'ship-shuttle': 1 },
    timeCost: 120,
    category: 'ship',
  },

  'recipe-ship-frigate': {
    id: 'recipe-ship-frigate', name: 'Frigate',
    description: 'Standard all-purpose frigate hull.',
    inputs: { 'hull-plate': 8, 'thruster-node': 4, 'condenser-coil': 3 },
    outputs: { 'ship-frigate': 1 },
    timeCost: 300,
    category: 'ship',
    requiredLicence: { id: 'frigates', step: 1 },
  },

  'recipe-ship-mining-frigate': {
    id: 'recipe-ship-mining-frigate', name: 'Mining Frigate',
    description: 'Dedicated mining vessel with enhanced ore bays.',
    inputs: { 'hull-plate': 6, 'mining-laser': 4, 'thruster-node': 3, 'condenser-coil': 2 },
    outputs: { 'ship-mining-frigate': 1 },
    timeCost: 360,
    category: 'ship',
    requiredLicence: { id: 'mining-frigates', step: 1 },
  },

  'recipe-ship-hauler': {
    id: 'recipe-ship-hauler', name: 'Hauler',
    description: 'Industrial transport hull for bulk logistics runs.',
    inputs: { 'hull-plate': 12, 'thruster-node': 4, 'condenser-coil': 4 },
    outputs: { 'ship-hauler': 1 },
    timeCost: 480,
    category: 'ship',
    requiredLicence: { id: 'haulers', step: 1 },
  },

  'recipe-ship-destroyer': {
    id: 'recipe-ship-destroyer', name: 'Destroyer',
    description: 'Multi-launcher combat hull optimised for engagement at close range.',
    inputs: { 'hull-plate': 16, 'thruster-node': 6, 'condenser-coil': 5, 'shield-emitter': 4 },
    outputs: { 'ship-destroyer': 1 },
    timeCost: 600,
    category: 'ship',
    requiredLicence: { id: 'destroyers', step: 1 },
  },

  'recipe-ship-cruiser': {
    id: 'recipe-ship-cruiser', name: 'Cruiser',
    description: 'Medium combat hull with cruiser-grade armor, power routing, and targeting systems.',
    inputs: {
      'hull-plate': 24,
      'thruster-node': 8,
      'condenser-coil': 8,
      'shield-emitter': 6,
      'armor-honeycomb': 8,
      'reactor-lattice': 5,
      'targeting-bus': 5,
    },
    outputs: { 'ship-cruiser': 1 },
    timeCost: 1200,
    category: 'ship',
    requiredLicence: { id: 'cruisers', step: 1 },
  },

  'recipe-ship-exhumer': {
    id: 'recipe-ship-exhumer', name: 'Exhumer',
    description: 'Heavy mining ship for the dense ores of Dark space.',
    inputs: { 'hull-plate': 20, 'mining-laser': 10, 'thruster-node': 6, 'condenser-coil': 8, 'zyridium': 50 },
    outputs: { 'ship-exhumer': 1 },
    timeCost: 1800,
    category: 'ship',
    requiredLicence: { id: 'exhumers', step: 1 },
  },

  // ─── T2 Component recipes ──────────────────────────────────────────────────

  'craft-advanced-hull-plate': {
    id: 'craft-advanced-hull-plate', name: 'Advanced Hull Plate',
    description: 'High-grade structural plating reinforced with Shiftglass lattices. Made ten at a time from an Advanced blueprint copy.',
    inputs: { 'hull-plate': 40, 'morphite': 12, 'zydrine': 18 },
    outputs: { 'advanced-hull-plate': 10 },
    timeCost: 1200,
    category: 'component',
    requiredLicence: { id: 'tech-parts', step: 1 },
    isTech2: true,
  },

  'craft-advanced-thruster-node': {
    id: 'craft-advanced-thruster-node', name: 'Advanced Thruster Node',
    description: 'Overclocked propulsion assembly with Greenglass-cooled plasma chambers. Made ten at a time from an Advanced blueprint copy.',
    inputs: { 'thruster-node': 40, 'morphite': 14, 'zydrine': 20 },
    outputs: { 'advanced-thruster-node': 10 },
    timeCost: 1500,
    category: 'component',
    requiredLicence: { id: 'tech-parts', step: 1 },
    isTech2: true,
  },

  'craft-advanced-condenser-coil': {
    id: 'craft-advanced-condenser-coil', name: 'Advanced Condenser Coil',
    description: 'High-capacity power storage coil using Shiftglass superconductors. Made ten at a time from an Advanced blueprint copy.',
    inputs: { 'condenser-coil': 40, 'morphite': 13, 'zydrine': 17 },
    outputs: { 'advanced-condenser-coil': 10 },
    timeCost: 1300,
    category: 'component',
    requiredLicence: { id: 'tech-parts', step: 1 },
    isTech2: true,
  },

  'craft-pos-core': {
    id: 'craft-pos-core', name: 'Outpost Core',
    description: 'Deployable command spine for a player-owned outpost. Consumed when anchoring a new HQ structure.',
    inputs: {
      'advanced-hull-plate': 12,
      'advanced-thruster-node': 6,
      'advanced-condenser-coil': 8,
      'sensor-cluster': 10,
      'shield-emitter': 10,
      'morphite': 40,
      'zydrine': 30,
      'voidsteel': 25,
    },
    outputs: { 'pos-core': 1 },
    timeCost: 2400,
    category: 'component',
    requiredLicence: { id: 'tech-parts', step: 2 },
  },

  // ─── T2 Ship recipes ───────────────────────────────────────────────────────

  'recipe-ship-assault-frigate': {
    id: 'recipe-ship-assault-frigate', name: 'Assault Frigate',
    description: 'Advanced combat frigate with hardened systems and boosted weapons output. Needs an Advanced blueprint copy.',
    inputs: {
      'advanced-hull-plate': 6, 'advanced-thruster-node': 2, 'advanced-condenser-coil': 2,
      'shield-emitter': 4, 'morphite': 2, 'zydrine': 3,
    },
    outputs: { 'ship-assault-frigate': 1 },
    timeCost: 1800,
    category: 'ship',
    requiredLicence: { id: 'frigates', step: 2 },
    isTech2: true,
  },

  'recipe-ship-covert-ops': {
    id: 'recipe-ship-covert-ops', name: 'Covert Ops',
    description: 'Advanced stealth frigate specialised for deep-space scanning and infiltration. Needs an Advanced blueprint copy.',
    inputs: {
      'advanced-hull-plate': 6, 'sensor-cluster': 6, 'advanced-condenser-coil': 3,
      'morphite': 9, 'zydrine': 10,
    },
    outputs: { 'ship-covert-ops': 1 },
    timeCost: 2100,
    category: 'ship',
    requiredLicence: { id: 'frigates', step: 2 },
    isTech2: true,
  },

  'recipe-ship-command-destroyer': {
    id: 'recipe-ship-command-destroyer', name: 'Command Destroyer',
    description: 'Advanced destroyer with fleet coordination systems and enhanced combat modules. Needs an Advanced blueprint copy.',
    inputs: {
      'advanced-hull-plate': 16, 'advanced-thruster-node': 6, 'advanced-condenser-coil': 5,
      'shield-emitter': 8, 'morphite': 8, 'zydrine': 10,
    },
    outputs: { 'ship-command-destroyer': 1 },
    timeCost: 4800,
    category: 'ship',
    requiredLicence: { id: 'destroyers', step: 2 },
    isTech2: true,
  },
};

export const RECIPE_ORDER = [
  // T1 Components
  'craft-hull-plate', 'craft-thruster-node', 'craft-condenser-coil',
  'craft-sensor-cluster', 'craft-mining-laser', 'craft-shield-emitter',
  'craft-armor-honeycomb', 'craft-reactor-lattice', 'craft-targeting-bus',
  // T1 Modules
  ...T1_MODULE_RECIPE_IDS,
  // T1 Ships
  'recipe-ship-shuttle', 'recipe-ship-frigate', 'recipe-ship-mining-frigate',
  'recipe-ship-hauler', 'recipe-ship-destroyer', 'recipe-ship-cruiser', 'recipe-ship-exhumer',
  // T2 Components
  'craft-advanced-hull-plate', 'craft-advanced-thruster-node', 'craft-advanced-condenser-coil', 'craft-pos-core',
  // T2 Ships
  'recipe-ship-assault-frigate', 'recipe-ship-covert-ops', 'recipe-ship-command-destroyer',
];

export const STARTER_BLUEPRINT_RECIPE_IDS = [
  'craft-hull-plate', 'craft-thruster-node', 'craft-condenser-coil',
  'craft-sensor-cluster', 'craft-mining-laser', 'craft-shield-emitter',
  'craft-armor-honeycomb', 'craft-reactor-lattice', 'craft-targeting-bus',
  ...T1_MODULE_RECIPE_IDS,
  'recipe-ship-shuttle', 'recipe-ship-frigate', 'recipe-ship-mining-frigate',
  'recipe-ship-hauler', 'recipe-ship-destroyer', 'recipe-ship-cruiser', 'recipe-ship-exhumer',
];


