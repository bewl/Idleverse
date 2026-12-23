import type { SkillDefinition } from '@/types/game.types';

/** <summary>Every skill a pilot can train, keyed by id. A pilot's skills count for the ship they fly.</summary> */
export const PILOT_SKILLS: Readonly<Record<string, SkillDefinition>> = {
  'mining': {
    id: 'mining', name: 'Mining', description: 'Each level raises the ore this pilot mines from any belt.',
    category: 'mining', rank: 2,
    effects: [{ modifier: 'mining-yield', valuePerLevel: 0.05 }],
  },
  'astrogeology': {
    id: 'astrogeology', name: 'Belt Geology', description: 'Each level raises the ore this pilot mines from any belt.',
    category: 'mining', rank: 3,
    effects: [{ modifier: 'mining-yield', valuePerLevel: 0.05 }],
    prerequisiteSkills: { 'mining': 3 },
  },
  'advanced-mining': {
    id: 'advanced-mining', name: 'Advanced Mining', description: 'Each level raises the ore this pilot mines from any belt.',
    category: 'mining', rank: 4,
    effects: [{ modifier: 'mining-yield', valuePerLevel: 0.08 }],
    prerequisiteSkills: { 'mining': 4 },
  },
  'mining-barge': {
    id: 'mining-barge', name: 'Exhumers', description: 'Lets the pilot fly Exhumers from level 3. Each level raises the ore they mine in one and the ore hold of the mining ship they fly.',
    category: 'mining', rank: 4,
    effects: [
      { modifier: 'mining-barge-bonus',  valuePerLevel: 0.08 },
      { modifier: 'ore-hold-capacity',   valuePerLevel: 0.15 },
    ],
    prerequisiteSkills: { 'advanced-mining': 3 },
  },
  'spaceship-command': {
    id: 'spaceship-command', name: 'Ship Handling', description: 'Lets the pilot fly Frigates. Each level improves how any ship they fly fights.',
    category: 'spaceship', rank: 1,
    effects: [{ modifier: 'ship-bonus', valuePerLevel: 0.02 }],
  },
  'navigation': {
    id: 'navigation', name: 'Navigation', description: 'Each level makes the ship this pilot flies faster between systems.',
    category: 'spaceship', rank: 2,
    effects: [{ modifier: 'warp-speed', valuePerLevel: 0.03 }],
    prerequisiteSkills: { 'spaceship-command': 1 },
  },
  'frigate': {
    id: 'frigate', name: 'Frigate', description: 'Each level improves how a Frigate fights under this pilot. Opens Assault Frigates at level 3 and Covert Ops at level 4.',
    category: 'spaceship', rank: 2,
    effects: [{ modifier: 'frigate-bonus', valuePerLevel: 0.05 }],
    prerequisiteSkills: { 'spaceship-command': 1 },
  },
  'mining-frigate': {
    id: 'mining-frigate', name: 'Mining Frigate', description: 'Lets the pilot fly Mining Frigates. Each level raises the ore they mine in one.',
    category: 'spaceship', rank: 4,
    effects: [{ modifier: 'mining-frigate-bonus', valuePerLevel: 0.12 }],
    prerequisiteSkills: { 'frigate': 3, 'mining': 3 },
  },
  'industrial': {
    id: 'industrial', name: 'Haulers', description: 'Lets the pilot fly Haulers. Each level enlarges the hold and raises the speed of the Hauler they fly.',
    category: 'spaceship', rank: 2,
    effects: [
      { modifier: 'hauler-cargo-bonus', valuePerLevel: 0.10 },
      { modifier: 'haul-speed',        valuePerLevel: 0.05 },
    ],
    prerequisiteSkills: { 'spaceship-command': 1 },
  },
  'destroyer': {
    id: 'destroyer', name: 'Destroyer', description: 'Lets the pilot fly Destroyers, and Command Destroyers from level 3. Each level improves how one fights under them.',
    category: 'spaceship', rank: 3,
    effects: [{ modifier: 'destroyer-bonus', valuePerLevel: 0.05 }],
    prerequisiteSkills: { 'frigate': 3 },
  },
  'cruiser': {
    id: 'cruiser', name: 'Cruiser', description: 'Lets the pilot fly Cruisers. Each level improves how one fights under them.',
    category: 'spaceship', rank: 5,
    effects: [{ modifier: 'cruiser-bonus', valuePerLevel: 0.05 }],
    prerequisiteSkills: { 'destroyer': 3 },
  },
  'gunnery': {
    id: 'gunnery', name: 'Gunnery',
    description: 'Each level improves how any ship this pilot flies fights.',
    category: 'spaceship', rank: 2,
    effects: [{ modifier: 'gunnery-bonus', valuePerLevel: 0.05 }],
    prerequisiteSkills: { 'spaceship-command': 1 },
  },
  'military-operations': {
    id: 'military-operations', name: 'Combat Drill',
    description: 'Each level improves how any ship this pilot flies fights.',
    category: 'spaceship', rank: 3,
    effects: [{ modifier: 'combat-bonus', valuePerLevel: 0.03 }],
    prerequisiteSkills: { 'spaceship-command': 2 },
  },
  'survey': {
    id: 'survey', name: 'Hard Rock Mining', description: 'Each level raises the ore this pilot mines from belts outside Lit space.',
    category: 'science', rank: 1,
    effects: [{ modifier: 'deep-ore-yield', valuePerLevel: 0.04 }],
  },
  'astrometrics': {
    id: 'astrometrics', name: 'Signal Scanning',
    description: 'Each level makes the ship this pilot flies scan faster.',
    category: 'science', rank: 2,
    effects: [{ modifier: 'scan-speed', valuePerLevel: 0.10 }],
  },
  'electronics': {
    id: 'electronics', name: 'Sensor Tuning', description: 'Each level makes the ship this pilot flies scan faster.',
    category: 'electronics', rank: 1,
    effects: [{ modifier: 'sensor-strength', valuePerLevel: 0.05 }],
  },
  'cpu-management': {
    id: 'cpu-management', name: 'Module Tuning', description: 'Each level raises what the modules fitted to this pilot\'s ship do: mining, combat, scanning and speed.',
    category: 'electronics', rank: 1,
    effects: [{ modifier: 'cpu-capacity', valuePerLevel: 0.05 }],
    prerequisiteSkills: { 'electronics': 1 },
  },
  'ladar-sensing': {
    id: 'ladar-sensing', name: 'Deep Scanning', description: 'Each level makes the ship this pilot flies scan faster.',
    category: 'electronics', rank: 4,
    effects: [{ modifier: 'scan-strength', valuePerLevel: 0.10 }],
    prerequisiteSkills: { 'electronics': 3 },
  },
};
