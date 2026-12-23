import type { LeadKind } from '@/game/selectors/leads';

/** <summary>The base score of each kind of lead; a lead adds a little to its kind's weight, and Next moves lists the highest scores first.</summary> */
export const KIND_WEIGHT: Record<LeadKind, number> = {
  haul: 400,
  mine: 300,
  licence: 290,
  ship: 270,
  produce: 250,
  sell: 230,
  patrol: 210,
  move: 200,
  explore: 120,
  trade: 100,
  hunt: 240,
  contract: 235,
  survey: 200,
  credit: 180,
  charter: 260,
};
