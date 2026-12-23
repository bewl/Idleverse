import type { ResourceDefinition } from '@/types/game.types';
import { MONEY_NAME, MONEY_UNIT } from '@/game/words';

const RESOURCES: ResourceDefinition[] = [
  // ── Currency ──────────────────────────────────────────────────────────────
  { id: 'credits', name: MONEY_NAME, category: 'currency', tier: 1, precision: 0,
    description: 'Stamped by the first beacon crews to settle a cargo. Good at every dock since.' },

  // ── Highsec Ores (Tier 1) ──────────────────────────────────────────────────
  { id: 'ferrock',   name: 'Ferrock',   category: 'ore-highsec', tier: 1, precision: 0,
    description: 'Abundant iron-rich ore from belts in Lit space. Yields Ferrite and Silite.' },
  { id: 'corite',    name: 'Corite',    category: 'ore-highsec', tier: 1, precision: 0,
    description: 'Dense dark ore with high Ferrite yields and trace Vexirite content.' },
  { id: 'silisite',  name: 'Silisite',  category: 'ore-highsec', tier: 1, precision: 0,
    description: 'Crystalline whitish ore that refines into Silite and Galvium.' },
  { id: 'platonite', name: 'Platonite', category: 'ore-highsec', tier: 1, precision: 0,
    description: 'Mixed-composition ore with broad mineral yields across all common types.' },

  // ── Lowsec Ores (Tier 1) ───────────────────────────────────────────────────
  { id: 'darkstone', name: 'Darkstone', category: 'ore-lowsec', tier: 1, precision: 0,
    description: 'Dark reactive ore from contested regions. Rich in Galvium and trace Cindrium.' },
  { id: 'hematite',  name: 'Hematite',  category: 'ore-lowsec', tier: 1, precision: 0,
    description: 'Blood-red heavy ore from disputed belts. Notable Vexirite and Cindrium source.' },
  { id: 'voidite',   name: 'Voidite',   category: 'ore-lowsec', tier: 1, precision: 0,
    description: 'Semi-translucent pale ore. Uncommon source of Lucidite crystals.' },
  { id: 'ionite',    name: 'Ionite',    category: 'ore-lowsec', tier: 1, precision: 0,
    description: 'Charged cobalt ore from storm-lashed belts. Primary source of Fluxite conductors.' },

  // ── Nullsec Ores (Tier 1) ──────────────────────────────────────────────────
  { id: 'arkonite',  name: 'Brightspar',  category: 'ore-nullsec', tier: 1, precision: 0,
    description: 'Rare silvery ore from belts in Dark space. Yields Lucidite and Osmirite.' },
  { id: 'crokitite', name: 'Anvilstone', category: 'ore-nullsec', tier: 1, precision: 0,
    description: 'Extremely dense Dark space ore. The only natural source of Voidsteel.' },

  // ── Minerals (Tier 2) ─────────────────────────────────────────────────────
  { id: 'ferrite',   name: 'Ferrite',   category: 'mineral', tier: 2, precision: 0,
    description: 'The most common structural mineral. Foundation of every manufactured hull.' },
  { id: 'silite',    name: 'Silite',    category: 'mineral', tier: 2, precision: 0,
    description: 'Lightweight mineral prized for hull plating and structural components.' },
  { id: 'vexirite',  name: 'Vexirite',  category: 'mineral', tier: 2, precision: 0,
    description: 'Industrial-grade mineral used in medium-complexity manufacturing.' },
  { id: 'isorium',   name: 'Galvium',   category: 'mineral', tier: 2, precision: 0,
    description: 'Conductive mineral essential for electronics and shield systems.' },
  { id: 'noxium',    name: 'Cindrium',    category: 'mineral', tier: 2, precision: 0,
    description: 'Reactive mineral used in propulsion and advanced alloy production.' },
  { id: 'fluxite',   name: 'Fluxite',   category: 'mineral', tier: 2, precision: 0,
    description: 'High-energy conductive mineral used in cruiser reactor lattices and targeting buses.' },
  { id: 'zyridium',  name: 'Lucidite',  category: 'mineral', tier: 2, precision: 0,
    description: 'Rare crystalline mineral required for advanced components.' },
  { id: 'megacite',  name: 'Osmirite',  category: 'mineral', tier: 2, precision: 0,
    description: 'High-demand rare mineral at the heart of advanced ship manufacturing.' },
  { id: 'voidsteel', name: 'Voidsteel', category: 'mineral', tier: 2, precision: 0,
    description: 'Exotic ultra-rare mineral found only deep in Dark space.' },

  // ── Manufactured Components (Tier 3) ─────────────────────────────────────
  { id: 'hull-plate',      name: 'Hull Plate',      category: 'component', tier: 3, precision: 0,
    description: 'Structural hull plating rolled from Ferrite and Silite.' },
  { id: 'thruster-node',   name: 'Thruster Node',   category: 'component', tier: 3, precision: 0,
    description: 'Propulsion subassembly for frigate-class hulls and above.' },
  { id: 'condenser-coil',  name: 'Condenser Coil',  category: 'component', tier: 3, precision: 0,
    description: 'Power storage component for capacitors, shield arrays and drives.' },
  { id: 'sensor-cluster',  name: 'Sensor Cluster',  category: 'component', tier: 3, precision: 0,
    description: 'Navigation and scanning system for exploration-capable vessels.' },
  { id: 'mining-laser',    name: 'Laser Core',    category: 'component', tier: 3, precision: 0,
    description: 'The emitter at the heart of every cutting beam.' },
  { id: 'shield-emitter',  name: 'Shield Emitter',  category: 'component', tier: 3, precision: 0,
    description: 'Defensive shield projector for combat-capable vessels.' },
  { id: 'armor-honeycomb', name: 'Armor Honeycomb', category: 'component', tier: 3, precision: 0,
    description: 'Layered impact-absorption mesh used in cruiser armor bands and defensive fittings.' },
  { id: 'reactor-lattice', name: 'Reactor Lattice', category: 'component', tier: 3, precision: 0,
    description: 'Dense power-distribution frame for cruiser reactors and high-draw combat modules.' },
  { id: 'targeting-bus',   name: 'Targeting Bus',   category: 'component', tier: 3, precision: 0,
    description: 'Signal-routing backbone used by cruiser-grade fire control and sensor packages.' },

  // ── Manufactured Modules (Tier 3) ────────────────────────────────────────
  { id: 'mining-laser-i',       name: 'Cutting Beam',         category: 'module', tier: 3, precision: 0,
    description: 'Cuts ore from a belt. Fits any mining ship.' },
  { id: 'mining-laser-ii',      name: 'Heavy Cutting Beam',        category: 'module', tier: 3, precision: 0,
    description: 'Cuts ore faster than a Cutting Beam, and costs more to build.' },
  { id: 'salvager-i',           name: 'Salvager',             category: 'module', tier: 3, precision: 0,
    description: 'Recovers scrap and debris that carries a bounty.' },
  { id: 'missile-launcher-i',   name: 'Missile Launcher',     category: 'module', tier: 3, precision: 0,
    description: 'Baseline light missile rack for frigate and destroyer hulls.' },
  { id: 'shield-extender-i',    name: 'Reserve Shield',      category: 'module', tier: 3, precision: 0,
    description: 'A second shield that takes over when the first one fails.' },
  { id: 'warp-scrambler-i',     name: 'Drive Jammer',       category: 'module', tier: 3, precision: 0,
    description: 'Stops a nearby ship from warping away.' },
  { id: 'survey-scanner-i',     name: 'Survey Scanner',       category: 'module', tier: 3, precision: 0,
    description: 'Survey scanner that improves live belt composition reads.' },
  { id: 'cargo-scanner-i',      name: 'Signal Filter',        category: 'module', tier: 3, precision: 0,
    description: 'Clears noise from a scan, so signals are found sooner.' },
  { id: 'scan-pinpointing-i',   name: 'Narrow-Beam Array', category: 'module', tier: 3, precision: 0,
    description: 'Narrows the scan beam, so signals are found sooner.' },
  { id: 'warp-tuner-i',         name: 'Warp Tuner',           category: 'module', tier: 3, precision: 0,
    description: 'Transit-stability package that improves inter-system warp tempo.' },
  { id: 'tracking-computer-i',  name: 'Fire Control',    category: 'module', tier: 3, precision: 0,
    description: 'Cruiser-grade fire-control computer that improves target solutions.' },
  { id: 'tracking-computer-ii', name: 'Heavy Fire Control',   category: 'module', tier: 3, precision: 0,
    description: 'Stronger fire control that needs a heavier reactor and signal bus.' },
  { id: 'cargo-expander-i',     name: 'Cargo Racks',       category: 'module', tier: 3, precision: 0,
    description: 'Extra racks that make room for more cargo.' },
  { id: 'cargo-expander-ii',    name: 'Heavy Cargo Racks',      category: 'module', tier: 3, precision: 0,
    description: 'Stronger racks for ships that carry cargo for a living.' },
  { id: 'mining-upgrade-i',     name: 'Ore Sorter',       category: 'module', tier: 3, precision: 0,
    description: 'Sorts ore from rock as it comes aboard.' },
  { id: 'hull-reinforcement-i', name: 'Hull Bracing',   category: 'module', tier: 3, precision: 0,
    description: 'Hull-bracing package that increases survivability under fire.' },

  { id: 'warlord-core',         name: 'Warlord Core',           category: 'module', tier: 5, precision: 0,
    description: 'A fire-control core cut from a pirate leader\'s flagship. Never built, only taken.' },
  { id: 'dark-sky-lens',        name: 'Dark Sky Lens',          category: 'module', tier: 5, precision: 0,
    description: 'A sensor lens from before the star charts were drawn. Never built, only found.' },

  // ── Advanced Minerals (Tier 2 — nullsec sources) ─────────────────────────
  { id: 'morphite',  name: 'Shiftglass',  category: 'mineral', tier: 2, precision: 0,
    description: 'A glass that changes shape under load. Every Advanced part needs some.' },
  { id: 'zydrine',   name: 'Greenglass',   category: 'mineral', tier: 2, precision: 0,
    description: 'A green glass that carries heat away. Used in Advanced alloys and drives.' },

  // ── Datacores (Tier 3 — combat loot, used in T2 unlocking) ───────────────
  { id: 'datacore-mechanical',  name: 'Machine Core',  category: 'loot', tier: 3, precision: 0,
    description: 'Encrypted assembly data recovered from Dim space pirates. Used to research industrial ship blueprints.' },
  { id: 'datacore-electronic',  name: 'Signal Core',      category: 'loot', tier: 3, precision: 0,
    description: 'Dark space pirate tactical cores containing advanced electronics schematics.' },
  { id: 'datacore-starship',    name: 'Hull Core',    category: 'loot', tier: 3, precision: 0,
    description: 'Faction raid loot encoding advanced hull construction protocols.' },

  // ── T2 Components (Tier 3 — advanced manufactured parts) ─────────────────
  { id: 'advanced-hull-plate',    name: 'Advanced Hull Plate',    category: 'component', tier: 3, precision: 0,
    description: 'High-grade structural plating reinforced with Shiftglass lattices.' },
  { id: 'advanced-thruster-node', name: 'Advanced Thruster Node', category: 'component', tier: 3, precision: 0,
    description: 'Overclocked propulsion assembly with Greenglass-cooled plasma chambers.' },
  { id: 'advanced-condenser-coil',name: 'Advanced Condenser Coil',category: 'component', tier: 3, precision: 0,
    description: 'High-capacity power storage coil using Shiftglass superconductors.' },
  { id: 'pos-core', name: 'Outpost Core', category: 'component', tier: 5, precision: 0,
    description: 'Anchored station command core used to deploy a player-owned outpost and establish an independent HQ.' },

  // ── Ships (Tier 4 — T1 manufactured items) ────────────────────────────────
  { id: 'ship-shuttle',        name: 'Shuttle',        category: 'ship', tier: 4, precision: 0,
    description: 'Entry-level vessel with minimal systems. Fast to produce and replace.' },
  { id: 'ship-frigate',        name: 'Frigate',        category: 'ship', tier: 4, precision: 0,
    description: 'Standard combat and exploration frigate. Versatile all-rounder.' },
  { id: 'ship-mining-frigate', name: 'Mining Frigate', category: 'ship', tier: 4, precision: 0,
    description: 'Dedicated mining ship with wide beam mounts and ore bays.' },
  { id: 'ship-hauler',         name: 'Hauler',         category: 'ship', tier: 4, precision: 0,
    description: 'Industrial transport hull with expanded cargo hold for bulk logistics.' },
  { id: 'ship-destroyer',      name: 'Destroyer',      category: 'ship', tier: 4, precision: 0,
    description: 'Combat-focused multi-launcher hull bridging frigates and cruisers.' },
  { id: 'ship-cruiser',        name: 'Cruiser',        category: 'ship', tier: 4, precision: 0,
    description: 'Medium combat hull with cruiser-grade reactor, armor grid, and targeting systems.' },
  { id: 'ship-exhumer',        name: 'Exhumer',        category: 'ship', tier: 4, precision: 0,
    description: 'Heavy mining ship with the highest ore yield of any hull.' },

  // ── T2 Ships (Tier 5 — require T2 BPC + advanced minerals) ───────────────
  { id: 'ship-assault-frigate',   name: 'Assault Frigate',   category: 'ship', tier: 5, precision: 0,
    description: 'Advanced combat frigate with hardened systems and boosted weapons output.' },
  { id: 'ship-covert-ops',        name: 'Covert Ops',        category: 'ship', tier: 5, precision: 0,
    description: 'Advanced stealth frigate specialised for deep-space scanning and infiltration.' },
  { id: 'ship-command-destroyer', name: 'Command Destroyer', category: 'ship', tier: 5, precision: 0,
    description: 'Advanced destroyer with fleet coordination systems and enhanced combat modules.' },
];

export const RESOURCE_REGISTRY: Record<string, ResourceDefinition> = Object.fromEntries(
  RESOURCES.map(r => [r.id, r]),
);

export const RESOURCE_IDS: string[] = RESOURCES.map(r => r.id);

export const RESOURCES_BY_TIER: Record<number, ResourceDefinition[]> = {};
for (const r of RESOURCES) {
  if (!RESOURCES_BY_TIER[r.tier]) RESOURCES_BY_TIER[r.tier] = [];
  RESOURCES_BY_TIER[r.tier].push(r);
}

export const ORE_IDS = [
  'ferrock', 'corite', 'silisite', 'platonite',
  'darkstone', 'hematite', 'voidite', 'ionite',
  'arkonite', 'crokitite',
];

export const MINERAL_IDS = [
  'ferrite', 'silite', 'vexirite', 'isorium',
  'noxium', 'fluxite', 'zyridium', 'megacite', 'voidsteel',
  'morphite', 'zydrine',
];

export const COMPONENT_RESOURCE_IDS = [
  'hull-plate', 'thruster-node', 'condenser-coil',
  'sensor-cluster', 'mining-laser', 'shield-emitter',
  'armor-honeycomb', 'reactor-lattice', 'targeting-bus',
  'advanced-hull-plate', 'advanced-thruster-node', 'advanced-condenser-coil',
  'pos-core',
];

export const MODULE_RESOURCE_IDS = [
  'mining-laser-i', 'mining-laser-ii', 'salvager-i', 'missile-launcher-i',
  'shield-extender-i', 'warp-scrambler-i', 'survey-scanner-i', 'cargo-scanner-i',
  'scan-pinpointing-i', 'warp-tuner-i', 'tracking-computer-i', 'tracking-computer-ii',
  'cargo-expander-i', 'cargo-expander-ii', 'mining-upgrade-i', 'hull-reinforcement-i',
];

export const DATACORE_IDS = [
  'datacore-mechanical', 'datacore-electronic', 'datacore-starship',
];

export const SHIP_RESOURCE_IDS = [
  'ship-shuttle', 'ship-frigate', 'ship-mining-frigate',
  'ship-hauler', 'ship-destroyer', 'ship-cruiser', 'ship-exhumer',
  'ship-assault-frigate', 'ship-covert-ops', 'ship-command-destroyer',
];

export function formatResourceAmount(amount: number, _precision = 0): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(1)}K`;
  return Math.floor(amount).toString();
}

export function formatCredits(amount: number): string {
  if (amount >= 1_000_000_000_000) return `${(amount / 1_000_000_000_000).toFixed(2)}T ${MONEY_UNIT}`;
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(2)}B ${MONEY_UNIT}`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(2)}M ${MONEY_UNIT}`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(1)}K ${MONEY_UNIT}`;
  if (amount < 100 && !Number.isInteger(amount)) return `${amount.toFixed(2)} ${MONEY_UNIT}`;
  return `${Math.floor(amount).toLocaleString()} ${MONEY_UNIT}`;
}
