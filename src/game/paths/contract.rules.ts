import type { IskSource, IskTags } from '@/types/history.types';
import { payIsk } from '@/game/history/ledger';
import type { GameState } from '@/types/game.types';
import type { Contract } from '@/types/paths.types';
import { pathsOf, withPaths } from '@/game/paths/ranks';

/** <summary>The contracts the corporation has taken and not finished.</summary> */
export function openContracts(state: GameState): readonly Contract[] {
  return pathsOf(state).contracts ?? [];
}

/** <summary>A taken contract by id, or null when it is finished or gone.</summary> */
export function contractById(state: GameState, contractId: string | undefined): Contract | null {
  return contractId ? openContracts(state).find(contract => contract.id === contractId) ?? null : null;
}

/** <summary>Units a delivery contract still needs.</summary> */
export function unitsLeft(contract: Contract): number {
  return Math.max(0, (contract.units ?? 0) - (contract.delivered ?? 0));
}

/** <summary>The state with one taken contract changed.</summary> */
export function withContract(state: GameState, contractId: string, change: Partial<Contract>): GameState {
  return withPaths(state, { contracts: openContracts(state).map(contract => contract.id === contractId ? { ...contract, ...change } : contract) });
}

/** <summary>What a contract's pay counts as: guarding as bounties, market deliveries as trade, ordered goods as industry.</summary> */
export function contractSource(contract: Contract): IskSource {
  if (contract.kind === 'protect') return 'bounties';
  return contract.kind === 'supply' ? 'trade' : 'industry';
}

/**
 * <summary>Hands goods over to a contract and pays for them. The caller takes the goods out of wherever they were.</summary>
 * <param name="units">Units on hand; no more than the contract needs are taken.</param>
 * <param name="tags">The fleet and route that brought them, for the record.</param>
 * <returns>The state with the marks added, and how many units were taken for how much.</returns>
 */
export function handOver(state: GameState, contract: Contract, units: number, tags: IskTags = {}): { state: GameState; units: number; pay: number } {
  const taken = Math.min(units, unitsLeft(contract));
  if (taken <= 0) return { state, units: 0, pay: 0 };
  const pay = Math.round(taken * (contract.unitPrice ?? 0));
  const paid = payIsk(state, contractSource(contract), pay, { systemId: contract.systemId, resourceId: contract.resourceId, ...tags });
  return { state: withContract(paid, contract.id, { delivered: (contract.delivered ?? 0) + taken, paid: (contract.paid ?? 0) + pay }), units: taken, pay };
}

/** <summary>Units of a good at HQ promised to contracts, which are never sold on their own.</summary> */
export function promisedUnits(state: GameState, resourceId: string): number {
  return openContracts(state)
    .filter(contract => contract.resourceId === resourceId && contract.kind !== 'supply' && contract.kind !== 'protect')
    .reduce((sum, contract) => sum + unitsLeft(contract), 0);
}
