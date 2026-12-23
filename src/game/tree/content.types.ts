import type { TreeEffects } from '@/game/tree/keys';

/** <summary>A skill's name and what it does.</summary> */
export type SkillEntry = readonly [name: string, effects: TreeEffects];

/** <summary>One cluster: its ordinary skills, which repeat, its notable skills and its cornerstone if it has one.</summary> */
export interface ClusterContent {
  name: string;
  steps: readonly SkillEntry[];
  notables: readonly SkillEntry[];
  cornerstone?: SkillEntry;
}

/** <summary>One region: its name, what its start and the first stops of its ways do, and its six clusters.</summary> */
export interface RegionContent {
  name: string;
  travel: SkillEntry;
  clusters: readonly ClusterContent[];
}

/** <summary>The skills of a path, laid over the shape of its tree.</summary> */
export interface TreeContent {
  name: string;
  color: string;
  regions: readonly RegionContent[];
}
