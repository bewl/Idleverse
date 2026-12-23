import type { HullDefinition, ModuleDefinition, PilotTrainingFocus, ShipRole, FleetDoctrine } from '@/types/game.types';

// ─── Hull definitions ──────────────────────────────────────────────────────

export const HULL_DEFINITIONS: Record<string, HullDefinition> = {

  'shuttle': {
    id: 'shuttle', name: 'Shuttle', shipClass: 'shuttle',
    description: 'A basic personal transport. Cheap to make, easy to fly, limited capability in all roles.',
    resourceId: 'ship-shuttle',
    baseMiningBonus: 0.5, baseCombatRating: 5,
    baseCargoMultiplier: 1.0, warpSpeedBonus: 0.0,
    moduleSlots: { high: 1, mid: 1, low: 1 },
    baseSensorStrength: 3,
  },

  'frigate': {
    id: 'frigate', name: 'Frigate', shipClass: 'frigate',
    description: 'A versatile light combat hull. Fast, nimble, and capable of light mining operations.',
    resourceId: 'ship-frigate',
    baseMiningBonus: 0.8, baseCombatRating: 15,
    baseCargoMultiplier: 1.0, warpSpeedBonus: 0.1,
    moduleSlots: { high: 2, mid: 2, low: 2 },
    requiredPilotSkill: { skillId: 'spaceship-command', minLevel: 1 },
    baseSensorStrength: 5,
  },

  'mining-frigate': {
    id: 'mining-frigate', name: 'Mining Frigate', shipClass: 'mining-frigate',
    description: 'A dedicated mining hull with enhanced yield systems and expanded ore hold.',
    resourceId: 'ship-mining-frigate',
    baseMiningBonus: 2.0, baseCombatRating: 3,
    baseCargoMultiplier: 1.5, warpSpeedBonus: 0.0,
    moduleSlots: { high: 2, mid: 1, low: 2 },
    requiredPilotSkill: { skillId: 'mining-frigate', minLevel: 1 },
    baseSensorStrength: 4,
  },

  'hauler': {
    id: 'hauler', name: 'Hauler', shipClass: 'hauler',
    description: 'A large-capacity industrial transport. The backbone of any supply chain.',
    resourceId: 'ship-hauler',
    baseMiningBonus: 0.5, baseCombatRating: 5,
    baseCargoMultiplier: 4.0, warpSpeedBonus: 0.0,
    moduleSlots: { high: 1, mid: 2, low: 3 },
    requiredPilotSkill: { skillId: 'industrial', minLevel: 1 },
    baseSensorStrength: 3,
  },

  'destroyer': {
    id: 'destroyer', name: 'Destroyer', shipClass: 'destroyer',
    description: 'A high-firepower combat hull bristling with weapon systems. Excellent for patrols and for stopping an escape.',
    resourceId: 'ship-destroyer',
    baseMiningBonus: 0.5, baseCombatRating: 30,
    baseCargoMultiplier: 1.0, warpSpeedBonus: 0.05,
    moduleSlots: { high: 4, mid: 2, low: 1 },
    requiredPilotSkill: { skillId: 'destroyer', minLevel: 1 },
    baseSensorStrength: 5,
  },

  'cruiser': {
    id: 'cruiser', name: 'Cruiser', shipClass: 'cruiser',
    description: 'A medium combat hull with durable armor bands and cruiser-grade fire-control systems.',
    resourceId: 'ship-cruiser',
    baseMiningBonus: 0.6, baseCombatRating: 52,
    baseCargoMultiplier: 1.4, warpSpeedBonus: 0.12,
    moduleSlots: { high: 3, mid: 4, low: 3 },
    requiredPilotSkill: { skillId: 'cruiser', minLevel: 1 },
    baseSensorStrength: 7,
  },

  'exhumer': {
    id: 'exhumer', name: 'Exhumer', shipClass: 'exhumer',
    description: 'A heavy mining ship. Strips entire asteroid fields single-handedly.',
    resourceId: 'ship-exhumer',
    baseMiningBonus: 4.0, baseCombatRating: 3,
    baseCargoMultiplier: 2.0, warpSpeedBonus: 0.0,
    moduleSlots: { high: 3, mid: 2, low: 3 },
    requiredPilotSkill: { skillId: 'mining-barge', minLevel: 3 },
    baseSensorStrength: 3,
  },

  // ─── T2 hulls ─────────────────────────────────────────────────────────────

  'assault-frigate': {
    id: 'assault-frigate', name: 'Assault Frigate', shipClass: 'frigate',
    description: 'An Advanced combat frigate with reinforced hull and advanced weapon systems. More firepower than a Frigate.',
    resourceId: 'ship-assault-frigate',
    baseMiningBonus: 0.8, baseCombatRating: 28,
    baseCargoMultiplier: 1.0, warpSpeedBonus: 0.15,
    moduleSlots: { high: 3, mid: 2, low: 2 },
    requiredPilotSkill: { skillId: 'frigate', minLevel: 3 },
    baseSensorStrength: 8,
  },

  'covert-ops': {
    id: 'covert-ops', name: 'Covert Ops', shipClass: 'frigate',
    description: 'An Advanced exploration and reconnaissance frigate. Exceptional sensor arrays make it the fastest scanner in the cluster.',
    resourceId: 'ship-covert-ops',
    baseMiningBonus: 0.5, baseCombatRating: 10,
    baseCargoMultiplier: 1.2, warpSpeedBonus: 0.2,
    moduleSlots: { high: 2, mid: 3, low: 2 },
    requiredPilotSkill: { skillId: 'frigate', minLevel: 4 },
    baseSensorStrength: 15,
  },

  'command-destroyer': {
    id: 'command-destroyer', name: 'Command Destroyer', shipClass: 'destroyer',
    description: 'An Advanced destroyer variant with fleet command capabilities. Coordinates fleet combat and passes on fleet orders.',
    resourceId: 'ship-command-destroyer',
    baseMiningBonus: 0.5, baseCombatRating: 40,
    baseCargoMultiplier: 1.2, warpSpeedBonus: 0.05,
    moduleSlots: { high: 4, mid: 3, low: 2 },
    requiredPilotSkill: { skillId: 'destroyer', minLevel: 3 },
    baseSensorStrength: 7,
  },
};

// ─── Module definitions ────────────────────────────────────────────────────

export const MODULE_DEFINITIONS: Record<string, ModuleDefinition> = {

  // High-slot modules
  'mining-laser-i': {
    id: 'mining-laser-i', name: 'Cutting Beam',
    description: 'Cuts ore from a belt. Raises the ship\'s ore yield.',
    slotType: 'high',
    effects: { 'mining-yield': 0.10 },
    buildCost: { 'ferrite': 100, 'condenser-coil': 2 },
  },

  'mining-laser-ii': {
    id: 'mining-laser-ii', name: 'Heavy Cutting Beam',
    description: 'A stronger beam that cuts ore faster.',
    slotType: 'high',
    effects: { 'mining-yield': 0.18 },
    buildCost: { 'vexirite': 200, 'condenser-coil': 5, 'mining-laser': 1 },
  },

  'salvager-i': {
    id: 'salvager-i', name: 'Salvager',
    description: 'Recovers floating wreck material, generating bonus marks over time.',
    slotType: 'high',
    effects: { 'isk-yield': 0.05 },
    buildCost: { 'ferrite': 80, 'sensor-cluster': 1 },
  },

  'missile-launcher-i': {
    id: 'missile-launcher-i', name: 'Missile Launcher',
    description: 'Light missile launcher for offensive combat operations.',
    slotType: 'high',
    effects: { 'combat-rating': 0.15 },
    buildCost: { 'silite': 150, 'thruster-node': 2 },
  },

  // Mid-slot modules
  'shield-extender-i': {
    id: 'shield-extender-i', name: 'Reserve Shield',
    description: 'A second shield that takes over when the first one fails.',
    slotType: 'mid',
    effects: { 'combat-rating': 0.10 },
    buildCost: { 'ferrite': 200, 'shield-emitter': 2 },
  },

  'warp-scrambler-i': {
    id: 'warp-scrambler-i', name: 'Drive Jammer',
    description: 'Stops a nearby ship from warping away.',
    slotType: 'mid',
    effects: { 'combat-rating': 0.05 },
    buildCost: { 'silite': 100, 'sensor-cluster': 1 },
  },

  'survey-scanner-i': {
    id: 'survey-scanner-i', name: 'Survey Scanner',
    description: 'Improves belt ore detection and remaining pool estimates.',
    slotType: 'mid',
    effects: { 'belt-scan-quality': 0.30 },
    buildCost: { 'ferrite': 50, 'sensor-cluster': 1 },
  },

  'cargo-scanner-i': {
    id: 'cargo-scanner-i', name: 'Signal Filter',
    description: 'Clears noise from a scan. The ship scans signals 10% faster.',
    slotType: 'mid',
    effects: { 'scan-strength': 0.10 },
    buildCost: { 'ferrite': 40, 'sensor-cluster': 1 },
  },

  'scan-pinpointing-i': {
    id: 'scan-pinpointing-i', name: 'Narrow-Beam Array',
    description: 'Narrows the scan beam. The ship scans signals 20% faster.',
    slotType: 'mid',
    effects: { 'scan-strength': 0.20 },
    buildCost: { 'vexirite': 120, 'sensor-cluster': 2 },
  },

  'tracking-computer-i': {
    id: 'tracking-computer-i', name: 'Fire Control',
    description: 'Cruiser-grade targeting computer that sharpens firing solutions across the whole battery.',
    slotType: 'mid',
    effects: { 'combat-rating': 0.12 },
    buildCost: { 'isorium': 80, 'targeting-bus': 1, 'reactor-lattice': 1 },
  },

  'tracking-computer-ii': {
    id: 'tracking-computer-ii', name: 'Heavy Fire Control',
    description: 'Overclocked fire-control array with heavier signal routing and reactor demands.',
    slotType: 'mid',
    effects: { 'combat-rating': 0.20 },
    buildCost: { 'fluxite': 45, 'targeting-bus': 2, 'reactor-lattice': 2 },
  },

  'warp-tuner-i': {
    id: 'warp-tuner-i', name: 'Warp Tuner',
    description: 'Field-stability tuning package that shortens spool and transit time for long-haul navigation.',
    slotType: 'mid',
    effects: { 'warp-speed': 0.08 },
    buildCost: { 'silite': 120, 'thruster-node': 2, 'sensor-cluster': 1 },
  },

  // Low-slot modules
  'cargo-expander-i': {
    id: 'cargo-expander-i', name: 'Cargo Racks',
    description: 'Extra racks that make room for more cargo.',
    slotType: 'low',
    effects: { 'cargo-capacity': 0.20 },
    buildCost: { 'ferrite': 120, 'hull-plate': 1 },
  },

  'cargo-expander-ii': {
    id: 'cargo-expander-ii', name: 'Heavy Cargo Racks',
    description: 'Stronger racks that carry more.',
    slotType: 'low',
    effects: { 'cargo-capacity': 0.35 },
    buildCost: { 'vexirite': 200, 'hull-plate': 3 },
  },

  'mining-upgrade-i': {
    id: 'mining-upgrade-i', name: 'Ore Sorter',
    description: 'Sorts ore from rock as it comes aboard.',
    slotType: 'low',
    effects: { 'mining-yield': 0.05 },
    buildCost: { 'silite': 80, 'condenser-coil': 1 },
  },

  'hull-reinforcement-i': {
    id: 'hull-reinforcement-i', name: 'Hull Bracing',
    description: 'Nano-ceramic hull plates improve structural integrity under fire.',
    slotType: 'low',
    effects: { 'combat-rating': 0.08 },
    buildCost: { 'ferrite': 300, 'hull-plate': 2 },
  },

  'warlord-core': {
    id: 'warlord-core', name: 'Warlord Core',
    description: 'A fire-control core cut from a pirate leader\'s flagship. Never built, only taken.',
    slotType: 'high',
    effects: { 'combat-rating': 0.4 },
    buildCost: {},
    unique: true,
  },

  'dark-sky-lens': {
    id: 'dark-sky-lens', name: 'Dark Sky Lens',
    description: 'A sensor lens from before the star charts were drawn. Never built, only found.',
    slotType: 'mid',
    effects: { 'scan-strength': 0.4, 'combat-rating': 0.1 },
    buildCost: {},
    unique: true,
  },
};

// ─── Pilot skill focus trees ───────────────────────────────────────────────
// Order matters: earliest entry = highest auto-training priority

export const PILOT_SKILL_FOCUS_TREES: Record<PilotTrainingFocus, string[]> = {
  mining:      ['mining', 'astrogeology', 'mining-frigate', 'mining-barge', 'advanced-mining', 'survey'],
  combat:      ['spaceship-command', 'navigation', 'frigate', 'destroyer', 'cruiser', 'gunnery', 'military-operations', 'electronics', 'ladar-sensing'],
  hauling:     ['spaceship-command', 'navigation', 'industrial', 'frigate', 'cpu-management'],
  exploration: ['astrometrics', 'survey', 'electronics', 'ladar-sensing', 'spaceship-command', 'navigation', 'frigate'],
  balanced:    ['spaceship-command', 'navigation', 'mining', 'frigate', 'survey', 'electronics'],
};

// ─── Doctrine definitions ─────────────────────────────────────────────────

export interface DoctrineDefinition {
  label: string;
  color: string;
  dpsMult: number;
  tankMult: number;
  lootMult: number;
  /** Fractional variance range, e.g. 0.2 = ±20% randomness on combat outcome */
  varianceRange: number;
  /** Role that must be present in the fleet to activate this doctrine */
  requires: ShipRole | null;
  description: string;
}

export const DOCTRINE_DEFINITIONS: Record<FleetDoctrine, DoctrineDefinition> = {
  'balanced':     { label: 'Balanced',     color: '#94a3b8', dpsMult: 1.00, tankMult: 1.00, lootMult: 1.0,  varianceRange: 0.20, requires: null,      description: 'No specialization. Flexible but unoptimized.' },
  'brawl':        { label: 'Brawl',        color: '#f87171', dpsMult: 1.25, tankMult: 0.70, lootMult: 1.0,  varianceRange: 0.15, requires: 'dps',     description: 'Go in hard and fast. High firepower, fragile.' },
  'sniper':       { label: 'Sniper',       color: '#60a5fa', dpsMult: 1.15, tankMult: 0.85, lootMult: 1.0,  varianceRange: 0.10, requires: 'scout',   description: 'Precision strike backed by scout intel.' },
  'shield-wall':  { label: 'Shield Wall',  color: '#4ade80', dpsMult: 0.85, tankMult: 1.40, lootMult: 0.9,  varianceRange: 0.25, requires: 'tank',    description: 'Heavy defense formation. Grinds down enemies.' },
  'stealth-raid': { label: 'Stealth Raid', color: '#a78bfa', dpsMult: 0.75, tankMult: 1.00, lootMult: 1.5,  varianceRange: 0.10, requires: 'scout',   description: 'Ghost in, maximize loot recovery.' },
};
