/** <summary>The bonuses every corporation has from its first day, before those of its skill trees, keyed by modifier.</summary> */
export const CORP_BASE_MODIFIERS: Readonly<Record<string, number>> = {
  'combat-bonus': 0.55,
  'warp-speed': 0.12,
  'haul-speed': 0.2,
  'hauler-cargo-bonus': 0.4,
  'cargo-transfer-speed': 0.16,
  'manufacturing-speed': 0.28,
  'reprocessing-efficiency': 0.18,
  'blueprint-research-speed': 0.12,
  'sell-price-bonus': 0.2,
  'scan-speed': 0.7,
  'mining-yield': 0.35,
  'mining-frigate-bonus': 0.12,
  'belt-pool-size': 0.4,
};
