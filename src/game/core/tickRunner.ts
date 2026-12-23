import type { CopyJob, GameState, ResearchJob } from '@/types/game.types';
import { noteAmounts, noteIsk, saleSource } from '@/game/history/ledger';
import { payWages, recordTick } from '@/game/history/history.tick';
import { BLUEPRINT_DEFINITIONS, MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { bindOre, refineBound, spendBound } from '@/game/paths/bound';
import { openFirstMarkets } from '@/game/paths/pairs';
import { countDesignSales } from '@/game/paths/designs';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import { tickMining } from '@/game/systems/mining/mining.logic';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { tickManufacturing, tickResearch, unitsMade } from '@/game/systems/manufacturing/manufacturing.logic';
import { tickReprocessing } from '@/game/systems/reprocessing/reprocessing.logic';
import { tickMarket } from '@/game/systems/market/market.logic';
import { recordMarketTrade, tickMarketStock, tickTradeRoutes } from '@/game/systems/market/market.logic';
import { creditEventRelief, type MarketEventReliefCredit } from '@/game/systems/market/eventRelief';
import { tickNpcTrade, type NpcLaneNews } from '@/game/systems/market/npcTrade';
import { tickNpcCorps, type NpcCorpNews } from '@/game/systems/corporations/npcCorpLife';
import { tickPostRaids } from '@/game/systems/factions/posts';
import type { OutpostState } from '@/types/faction.types';
import { tickTravel } from '@/game/galaxy/travel.logic';
import { tickFleet } from '@/game/systems/fleet/fleet.tick';
import { advanceFleetOrders } from '@/game/systems/fleet/fleet.orders';
import { tickCombat } from '@/game/systems/combat/combat.logic';
import { settleHaulAmbushes, tickMiningRaids } from '@/game/systems/combat/piracy.logic';
import { tickExploration } from '@/game/systems/fleet/exploration.logic';
import { tickSiteWork } from '@/game/systems/fleet/sites.logic';
import { tickSurveyReports } from '@/game/systems/fleet/survey.logic';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { tickPaths } from '@/game/paths/paths.tick';
import { nearestUncharted } from '@/game/paths/charts';
import { addShares, jobExtras, type Goods } from '@/game/tree/industrialistRules';
import { treeValue } from '@/game/tree/effects';
import { CHARTED_XP, earnXp } from '@/game/tree/build';
import type { PathNews } from '@/types/paths.types';
import { tickRoaming } from '@/game/systems/fleet/roaming.logic';
import { tickArrivalTasks } from '@/game/systems/fleet/arrival.logic';
import { tickCouriers, tickFreight } from '@/game/systems/market/freight.logic';
import { computeFleetCargoCapacity, tickFleetJoins } from '@/game/systems/fleet/fleet.logic';
import { issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { getCombinedCommanderBonus } from '@/game/systems/fleet/commander.logic';
import { applyCargoTransferStep, dispatchHaulerWing, getFleetCargoTransferSeconds, getFleetStoredCargo, getHaulingWings, getWingCargoCapacity, getWingCargoUsed, processWingArrivalAtHQ, processWingReturn } from '@/game/systems/fleet/wings.logic';
import { getBeltsForSystem } from '@/game/systems/mining/mining.logic';
import { parseBeltKey, shipMiningSystemId } from '@/game/systems/mining/beltKeys';
import { shouldSendIdleOreHome } from '@/game/systems/fleet/idleOre';

export interface TickResult {
  newState: GameState;
  completedManufacturing: Record<string, number>;
  completedResearch: ResearchJob[];
  completedCopies: CopyJob[];
  completedReprocessing: Array<{ oreId: string; amount: number }>;
  /** <summary>Rewards paid this tick for market events the player ended.</summary> */
  relievedEvents: MarketEventReliefCredit[];
  /** <summary>Posts raiders damaged during the tick.</summary> */
  raidedPosts?: OutpostState[];
  /** <summary>What happened during the tick to NPC trade routes the player also trades on.</summary> */
  npcNews?: NpcLaneNews[];
  /** <summary>What happened during the tick to NPC corporations the player knows, including ones just identified.</summary> */
  npcCorpNews?: NpcCorpNews[];
  /** <summary>What ranks, loans, contracts and the rest of the four paths did during the tick.</summary> */
  pathNews?: PathNews[];
}

function getEffectiveWingCargoCapacity(state: GameState, fleet: GameState['systems']['fleet']['fleets'][string], wing: GameState['systems']['fleet']['fleets'][string]['wings'][number]): number {
  const cargoBonus = getCombinedCommanderBonus(state.systems.fleet.pilots, fleet, wing, 'commander-cargo-capacity');
  return getWingCargoCapacity(wing, state.systems.fleet.ships, cargoBonus, cargoSkillsOf(state));
}

function distributeCargoAcrossHaulingWings(
  state: GameState,
  fleet: GameState['systems']['fleet']['fleets'][string],
  cargoSource: Record<string, number>,
): {
  nextWings: GameState['systems']['fleet']['fleets'][string]['wings'];
  remainingCargo: Record<string, number>;
} {
  const remainingCargo = { ...cargoSource };
  const nextWings = [...(fleet.wings ?? [])];

  for (const haulingWing of getHaulingWings(fleet).filter(wing => !wing.isDispatched)) {
    const wingIndex = nextWings.findIndex(wing => wing.id === haulingWing.id);
    if (wingIndex < 0) continue;

    const wing = nextWings[wingIndex];
    const wingCapacity = getEffectiveWingCargoCapacity(state, fleet, wing);
    let spaceLeft = Math.max(0, wingCapacity - getWingCargoUsed(wing));
    if (spaceLeft <= 0) continue;

    const nextCargoHold = { ...(wing.cargoHold ?? {}) };
    for (const [resourceId, amount] of Object.entries(remainingCargo)) {
      if (amount <= 0 || spaceLeft <= 0) continue;
      const moved = Math.min(amount, spaceLeft);
      nextCargoHold[resourceId] = (nextCargoHold[resourceId] ?? 0) + moved;
      remainingCargo[resourceId] -= moved;
      spaceLeft -= moved;
    }

    nextWings[wingIndex] = { ...wing, cargoHold: nextCargoHold };
  }

  const compactRemainingCargo: Record<string, number> = {};
  for (const [resourceId, amount] of Object.entries(remainingCargo)) {
    if (amount > 0) compactRemainingCargo[resourceId] = amount;
  }

  return { nextWings, remainingCargo: compactRemainingCargo };
}

function getSystemBeltSet(seed: number, systemId: string, cache: Map<string, Set<string>>): Set<string> {
  let beltSet = cache.get(systemId);
  if (!beltSet) {
    beltSet = new Set(getBeltsForSystem(systemId, seed));
    cache.set(systemId, beltSet);
  }
  return beltSet;
}

function takeExtras(state: GameState, extras: Goods): GameState {
  const { state: next, added } = addShares(state, extras);
  return Object.keys(added).length > 0 ? noteAmounts(next, Object.fromEntries(Object.entries(added).map(([id, amount]) => [`m:${id}`, amount]))) : next;
}

function giveCoreBack(state: GameState, blueprintId: string): GameState {
  const share = treeValue(state, 'coreBack');
  const core = BLUEPRINT_DEFINITIONS[state.systems.manufacturing.blueprints.find(entry => entry.id === blueprintId)?.itemId ?? '']?.datacoreId;
  return share > 0 && core ? addShares(state, { [core]: share }).state : state;
}

/** <summary>Advances the whole game by some seconds, charges pilots' wages and records what happened in the corporation's history.</summary> */
export function runTick(state: GameState, deltaSeconds: number): TickResult {
  const result = advance(state, deltaSeconds);
  return { ...result, newState: recordTick(state, result, deltaSeconds) };
}

function advance(state: GameState, deltaSeconds: number): TickResult {
  const completedManufacturing: Record<string, number> = {};
  let jobsFinished = 0;
  let factorySeconds = 0;
  const completedResearch: ResearchJob[] = [];
  const completedCopies: CopyJob[] = [];
  const completedReprocessing: Array<{ oreId: string; amount: number }> = [];

  let s: GameState = state;

  // ── 2. Mining: tick belt pool respawn timers ─────────────────────────────────
  // Ore production is now handled by fleet.tick.ts (step 8) → fleet cargoHolds.
  // This step only restores depleted belt pools when their respawn timer expires.
  {
    const miningResult = tickMining(s, deltaSeconds);
    if (Object.keys(miningResult.newBeltPool).length > 0 || Object.keys(miningResult.newBeltRespawnAt).length > 0) {
      const newBeltPool      = { ...s.systems.mining.beltPool ?? {},     ...miningResult.newBeltPool };
      const newBeltRespawnAt = { ...s.systems.mining.beltRespawnAt ?? {}, ...miningResult.newBeltRespawnAt };
      s = {
        ...s,
        systems: {
          ...s.systems,
          mining: { ...s.systems.mining, beltPool: newBeltPool, beltRespawnAt: newBeltRespawnAt },
        },
      };
    }
  }

  // ── 3. Reprocessing: auto-queue and advance active batch ───────────────
  if (s.unlocks['system-reprocessing']) {
    const reprResult = tickReprocessing(s, deltaSeconds);
    const activeBatch = s.systems.reprocessing.queue[0];

    // Apply ore consumed by auto-batching
    const newResAfterOre = { ...s.resources };
    for (const [oreId, consumed] of Object.entries(reprResult.oreConsumed)) {
      newResAfterOre[oreId] = Math.max(0, (newResAfterOre[oreId] ?? 0) - consumed);
    }
    // Apply mineral deltas from completed batches
    for (const [mineralId, gained] of Object.entries(reprResult.mineralDeltas)) {
      newResAfterOre[mineralId] = (newResAfterOre[mineralId] ?? 0) + gained;
    }
    if (activeBatch && Object.keys(reprResult.mineralDeltas).length > 0) {
      completedReprocessing.push({ oreId: activeBatch.oreId, amount: activeBatch.amount });
    }

    s = {
      ...s,
      resources: newResAfterOre,
      systems: {
        ...s.systems,
        reprocessing: { ...s.systems.reprocessing, queue: reprResult.newQueue },
      },
    };
    s = noteAmounts(s, Object.fromEntries([...Object.entries(reprResult.mineralDeltas).map(([id, amount]) => [`m:${id}`, amount]), ...Object.entries(reprResult.refined).map(([id, amount]) => [`u:${id}`, amount])]));
    if (activeBatch && Object.keys(reprResult.mineralDeltas).length > 0) s = refineBound(s, activeBatch.oreId, activeBatch.amount, reprResult.mineralDeltas);
    s = takeExtras(s, reprResult.extras);
  }

  // ── 4. Manufacturing: advance active job ───────────────────────────────
  const mfgResult = tickManufacturing(s, deltaSeconds);
  if (mfgResult.completedJobs.length > 0) {
    const newQueue          = mfgResult.queue;
    const newCompletedCount = { ...s.systems.manufacturing.completedCount };
    const newResources      = { ...s.resources };
    let blueprints = [...s.systems.manufacturing.blueprints];
    jobsFinished += mfgResult.completedJobs.length;
    factorySeconds += mfgResult.completedJobs.reduce((sum, job) => sum + (MANUFACTURING_RECIPES[job.recipeId]?.timeCost ?? 0) * job.qty, 0);
    for (const job of mfgResult.completedJobs) {
      newCompletedCount[job.recipeId] = (newCompletedCount[job.recipeId] ?? 0) + job.qty;
      completedManufacturing[job.recipeId] = (completedManufacturing[job.recipeId] ?? 0) + unitsMade(job.recipeId, job.qty);
      // Consume BPC run if applicable
      if (job.blueprintId) {
        blueprints = blueprints.reduce<typeof blueprints>((acc, bp) => {
          if (bp.id !== job.blueprintId) { acc.push(bp); return acc; }
          const remaining = bp.copiesRemaining !== null ? bp.copiesRemaining - job.qty : null;
          if (remaining === null || remaining > 0) {
            acc.push({ ...bp, copiesRemaining: remaining });
          }
          // remaining === 0 → BPC deleted (not pushed)
          return acc;
        }, []);
      }
    }
    for (const [id, amount] of Object.entries(mfgResult.resourceProduced)) {
      newResources[id] = (newResources[id] ?? 0) + amount;
    }
    s = {
      ...s,
      resources: newResources,
      systems: {
        ...s.systems,
        manufacturing: { ...s.systems.manufacturing, queue: newQueue, completedCount: newCompletedCount, blueprints },
      },
    };
    s = noteAmounts(s, Object.fromEntries(Object.entries(mfgResult.resourceProduced).map(([id, amount]) => [`m:${id}`, amount])));
    for (const job of mfgResult.completedJobs) {
      s = spendBound(s, Object.fromEntries(Object.entries(MANUFACTURING_RECIPES[job.recipeId]?.inputs ?? {}).map(([id, amount]) => [id, amount * job.qty])));
      if (MANUFACTURING_RECIPES[job.recipeId]) s = takeExtras(s, jobExtras(s, MANUFACTURING_RECIPES[job.recipeId], job.qty));
    }
  } else if (s.systems.manufacturing.queue.length > 0) {
    s = {
      ...s,
      systems: { ...s.systems, manufacturing: { ...s.systems.manufacturing, queue: mfgResult.queue } },
    };
  }

  // ── 4a. Research & Copy: advance blueprint research/copy jobs ─────────
  if (s.unlocks['system-manufacturing']) {
    const researchResult = tickResearch(s, deltaSeconds);

    if (
      researchResult.completedResearch.length > 0 ||
      researchResult.completedCopies.length > 0 ||
      researchResult.newBlueprints.length > 0
    ) {
      completedResearch.push(...researchResult.completedResearch);
      completedCopies.push(...researchResult.completedCopies);
      for (const job of researchResult.completedResearch) s = giveCoreBack(s, job.blueprintId);
      const completedResearchIds = new Set(researchResult.completedResearch.map(j => j.id));
      const completedCopyIds     = new Set(researchResult.completedCopies.map(j => j.id));
      const unlockIds            = new Set(researchResult.unlockBlueprintIds);

      // Apply blueprint updates (level-ups + unlocks)
      const blueprintUpdateMap = new Map(researchResult.blueprintUpdates.map(b => [b.id, b]));
      let updatedBlueprints = s.systems.manufacturing.blueprints.map(b => {
        if (blueprintUpdateMap.has(b.id))    return blueprintUpdateMap.get(b.id)!;
        if (unlockIds.has(b.id))             return { ...b, isLocked: false };
        return b;
      });

      // Add newly created T2 BPOs and BPCs
      updatedBlueprints = [...updatedBlueprints, ...researchResult.newBlueprints];

      const updatedResearchJobs = s.systems.manufacturing.researchJobs
        .filter(j => !completedResearchIds.has(j.id));
      const updatedCopyJobs = s.systems.manufacturing.copyJobs
        .filter(j => !completedCopyIds.has(j.id));

      s = {
        ...s,
        systems: {
          ...s.systems,
          manufacturing: {
            ...s.systems.manufacturing,
            blueprints: updatedBlueprints,
            researchJobs: updatedResearchJobs,
            copyJobs: updatedCopyJobs,
          },
        },
      };
    } else {
      // Just advance progress on all running research/copy jobs
      const mfgSys = s.systems.manufacturing;
      const completedResearchIds = new Set(researchResult.completedResearch.map(j => j.id));
      const completedCopyIds     = new Set(researchResult.completedCopies.map(j => j.id));
      const speedMult = 1 + (s.modifiers['blueprint-research-speed'] ?? 0);
      const effectiveDelta = deltaSeconds * speedMult;

      if (mfgSys.researchJobs.length > 0 || mfgSys.copyJobs.length > 0) {
        const updatedResearch = mfgSys.researchJobs
          .filter(j => !completedResearchIds.has(j.id))
          .map(j => ({ ...j, progress: j.progress + effectiveDelta }));
        const updatedCopies = mfgSys.copyJobs
          .filter(j => !completedCopyIds.has(j.id))
          .map(j => ({ ...j, progress: j.progress + effectiveDelta }));
        s = {
          ...s,
          systems: {
            ...s.systems,
            manufacturing: { ...s.systems.manufacturing, researchJobs: updatedResearch, copyJobs: updatedCopies },
          },
        };
      }
    }
  }

  // ── 5. Market: auto-sell tick ─────────────────────────────────────────
  if (s.unlocks['system-market']) {
    const marketResult = tickMarket(s, deltaSeconds);
    if (marketResult.iskGained > 0 || Object.keys(marketResult.resourcesSold).length > 0) {
      const newResAfterSell = { ...s.resources };
      for (const [resourceId, sold] of Object.entries(marketResult.resourcesSold)) {
        newResAfterSell[resourceId] = Math.max(0, (newResAfterSell[resourceId] ?? 0) - sold);
      }
      newResAfterSell['credits'] = (newResAfterSell['credits'] ?? 0) + marketResult.iskGained;
      for (const resourceId of Object.keys(marketResult.resourcesSold)) {
        const isk = (marketResult.newLifetimeSold[resourceId] ?? 0) - (s.systems.market.lifetimeSold?.[resourceId] ?? 0);
        s = noteIsk(s, saleSource(resourceId), isk, { resourceId, systemId: s.galaxy.currentSystemId });
      }
      let galaxyAfterSell = s.galaxy;
      for (const [resourceId, sold] of Object.entries(marketResult.resourcesSold)) {
        if (sold > 0) galaxyAfterSell = recordMarketTrade({ ...s, galaxy: galaxyAfterSell }, resourceId, s.galaxy.currentSystemId, sold);
        s = countDesignSales(s, resourceId, sold);
      }
      s = {
        ...s,
        resources: newResAfterSell,
        galaxy: galaxyAfterSell,
        systems: {
          ...s.systems,
          market: {
            ...s.systems.market,
            lastTickAt: s.lastUpdatedAt,
            lifetimeSold: marketResult.newLifetimeSold,
          },
        },
      };
    }
  }

  // ── 7. Travel: advance warp, handle arrival ───────────────────────────
  const nowMs = s.lastUpdatedAt + Math.round(deltaSeconds * 1000);
  if (s.galaxy?.warp) {
    const travelResult = tickTravel(s.galaxy.warp, nowMs);
    if (travelResult.arrivedAt) {
      // Arrived — update current system, mark visited
      const arrivedId = travelResult.arrivedAt;
      s = {
        ...s,
        galaxy: {
          ...s.galaxy,
          currentSystemId: arrivedId,
          warp: null,
          visitedSystems: { ...s.galaxy.visitedSystems, [arrivedId]: true },
        },
      };
    } else if (travelResult.newWarp) {
      s = { ...s, galaxy: { ...s.galaxy, warp: travelResult.newWarp } };
    }
  }

  // ── 8. Fleet: tick pilots (skills, morale), compute fleet mining ─────────
  if (s.unlocks['system-fleet']) {
    const fleetResult = tickFleet(s, deltaSeconds);
    s = {
      ...s,
      systems: {
        ...s.systems,
        fleet: fleetResult.newFleetState,
      },
    };

    // ── FC-1b / FC-3: Apply fleet mining oreDeltas to storage ───────────
    if (Object.keys(fleetResult.oreDeltas).length > 0) {
      const newFleets = { ...s.systems.fleet.fleets };
      for (const [fleetId, fleetOreDelta] of Object.entries(fleetResult.oreDeltas)) {
        const fleet = newFleets[fleetId];
        if (!fleet) continue;
        const haulingWings = getHaulingWings(fleet);
        if (haulingWings.length > 0) {
          const combinedCargo = { ...fleet.cargoHold };
          for (const [resourceId, amount] of Object.entries(fleetOreDelta)) {
            combinedCargo[resourceId] = (combinedCargo[resourceId] ?? 0) + amount;
          }
          const { nextWings, remainingCargo } = distributeCargoAcrossHaulingWings(s, fleet, combinedCargo);
          newFleets[fleetId] = { ...fleet, wings: nextWings, cargoHold: remainingCargo };
        } else {
          const capacity = computeFleetCargoCapacity(fleet, s.systems.fleet.ships, cargoSkillsOf(s));
          const currentUsed = Object.values(fleet.cargoHold).reduce((a, v) => a + v, 0);
          let spaceLeft = Math.max(0, capacity - currentUsed);
          const newCargoHold = { ...fleet.cargoHold };
          for (const [resourceId, amount] of Object.entries(fleetOreDelta)) {
            const clamped = Math.min(amount, spaceLeft);
            if (clamped <= 0) continue;
            newCargoHold[resourceId] = (newCargoHold[resourceId] ?? 0) + clamped;
            spaceLeft -= clamped;
          }
          newFleets[fleetId] = { ...fleet, cargoHold: newCargoHold };
        }
      }
      s = { ...s, systems: { ...s.systems, fleet: { ...s.systems.fleet, fleets: newFleets } } };
    }

    s = bindOre(s, fleetResult.oreDeltas);
    s = noteAmounts(s, {
      ...Object.fromEntries(Object.entries(fleetResult.oreDeltas).flatMap(([fleetId, ores]) => Object.entries(ores).map(([oreId, units]) => [`o:${fleetId}|${oreId}`, units]))),
      ...Object.fromEntries(Object.entries(fleetResult.shipOre).map(([shipId, units]) => [`s:${shipId}`, units])),
    });

    // ── FC-1: Apply fleet belt pool depletion ───────────────────────────
    if (Object.keys(fleetResult.beltPoolDeltas).length > 0) {
      const poolSizeMod      = s.modifiers['belt-pool-size'] ?? 0;
      const respawnSpeedMod  = s.modifiers['belt-respawn-speed'] ?? 0;
      const currentBeltPool  = { ...s.systems.mining.beltPool ?? {} };
      const currentRespawnAt = { ...s.systems.mining.beltRespawnAt ?? {} };
      const shipsToUnassign  = { ...s.systems.fleet.ships };
      let anyShipUnassigned  = false;

      for (const [poolKey, consumed] of Object.entries(fleetResult.beltPoolDeltas)) {
        if ((currentRespawnAt[poolKey] ?? 0) > 0) continue;
        const parsed = parseBeltKey(poolKey);
        if (!parsed) continue;
        const def = ORE_BELTS[parsed.beltId as keyof typeof ORE_BELTS];
        if (!def) continue;
        const poolMax  = Math.floor(def.poolSize * (1 + poolSizeMod));
        const current  = currentBeltPool[poolKey] ?? poolMax;
        const newPool  = treeValue(s, 'endless') > 0 ? current : Math.max(0, current - consumed);
        currentBeltPool[poolKey] = newPool;
        if (newPool <= 0) {
          currentBeltPool[poolKey]  = 0;
          currentRespawnAt[poolKey] = nowMs + Math.floor(def.respawnSeconds / (1 + respawnSpeedMod)) * 1000;
          for (const [shipId, ship] of Object.entries(shipsToUnassign)) {
            if (ship.assignedBeltId === parsed.beltId && shipMiningSystemId(s, ship) === parsed.systemId) {
              shipsToUnassign[shipId] = { ...ship, assignedBeltId: undefined, activity: ship.activity === 'mining' ? 'idle' : ship.activity };
              anyShipUnassigned = true;
            }
          }
        }
      }

      s = {
        ...s,
        systems: {
          ...s.systems,
          mining: { ...s.systems.mining, beltPool: currentBeltPool, beltRespawnAt: currentRespawnAt },
          fleet:  anyShipUnassigned
            ? { ...s.systems.fleet, ships: shipsToUnassign }
            : s.systems.fleet,
        },
      };
    }

    // ── FC-1e: Auto-haul — issue route to HQ when fleet cargo ≥ 80% ─────
    {
      const homeSystemId = s.systems.factions.homeStationSystemId;
      if (homeSystemId) {
        for (const [fleetId, fleet] of Object.entries(s.systems.fleet.fleets)) {
          if (fleet.fleetOrder || fleet.freight) continue;
          if (fleet.miningOriginSystemId || (fleet.hqOffloadStartedAt ?? null) !== null) continue;
          const haulingWings = getHaulingWings(fleet);
          if (haulingWings.length > 0) {
            for (const haulingWing of haulingWings) {
              if (haulingWing.isDispatched) continue;
              const wingCapacity = getEffectiveWingCargoCapacity(s, fleet, haulingWing);
              if (wingCapacity <= 0) continue;
              const used = getWingCargoUsed(haulingWing);
              if (used < wingCapacity * 0.9) continue;

              if (fleet.currentSystemId === homeSystemId) {
                const newResources = { ...s.resources };
                for (const [resourceId, amount] of Object.entries(haulingWing.cargoHold ?? {})) {
                  if (amount > 0) newResources[resourceId] = (newResources[resourceId] ?? 0) + amount;
                }
                const clearedWings = fleet.wings.map(wing =>
                  wing.id === haulingWing.id ? { ...wing, cargoHold: {} } : wing,
                );
                s = {
                  ...s,
                  resources: newResources,
                  systems: {
                    ...s.systems,
                    fleet: {
                      ...s.systems.fleet,
                      fleets: {
                        ...s.systems.fleet.fleets,
                        [fleetId]: { ...fleet, wings: clearedWings },
                      },
                    },
                  },
                };
              } else {
                const hauledWingState = dispatchHaulerWing(s, fleetId, haulingWing.id, homeSystemId, nowMs);
                if (hauledWingState) s = hauledWingState;
              }
            }
            continue;
          }

          const capacity = computeFleetCargoCapacity(fleet, s.systems.fleet.ships, cargoSkillsOf(s));
          if (capacity <= 0) continue;
          const used = getFleetStoredCargo(fleet);
          if (used < capacity * 0.8 && !shouldSendIdleOreHome(s, fleetId, fleet)) continue;

          if (fleet.currentSystemId === homeSystemId && !fleet.miningOriginSystemId) {
            // Fleet is already at HQ and not returning from a haul trip — dump immediately
            const newResources = { ...s.resources };
            for (const [resourceId, amount] of Object.entries(fleet.cargoHold)) {
              if (amount > 0) newResources[resourceId] = (newResources[resourceId] ?? 0) + amount;
            }
            s = {
              ...s,
              resources: newResources,
              systems: {
                ...s.systems,
                fleet: {
                  ...s.systems.fleet,
                  fleets: {
                    ...s.systems.fleet.fleets,
                    [fleetId]: { ...fleet, cargoHold: {} },
                  },
                },
              },
            };
          } else {
            // Fleet is away from HQ, or is staging a real HQ transfer cycle — stamp origin and dispatch a haul trip
            s = {
              ...s,
              systems: {
                ...s.systems,
                fleet: {
                  ...s.systems.fleet,
                  fleets: {
                    ...s.systems.fleet.fleets,
                      [fleetId]: { ...fleet, miningOriginSystemId: fleet.currentSystemId, hqOffloadStartedAt: null },
                  },
                },
              },
            };
            const hauled = issueFleetGroupOrder(s, fleetId, homeSystemId, 'shortest', false, nowMs);
            if (hauled) {
              const hauling = hauled.systems.fleet.fleets[fleetId];
              s = {
                ...hauled,
                systems: {
                  ...hauled.systems,
                  fleet: {
                    ...hauled.systems.fleet,
                    fleets: { ...hauled.systems.fleet.fleets, [fleetId]: { ...hauling, ladenPath: hauling.fleetOrder?.route ?? null } },
                  },
                },
              };
            }
          }
        }
      }
    }

    // ── 8a. Advance autonomous fleet orders using timed warp legs ───────
    const orderResult = advanceFleetOrders(s, nowMs);
    s = orderResult.newState;
    const newlySeen = orderResult.enteredSystemIds.filter(id => !s.galaxy.visitedSystems?.[id]);
    if (newlySeen.length > 0) {
      const visitedSystems = { ...s.galaxy.visitedSystems };
      for (const id of newlySeen) visitedSystems[id] = true;
      for (const id of nearestUncharted(s, newlySeen)) {
        visitedSystems[id] = true;
        newlySeen.push(id);
      }
      s = earnXp(openFirstMarkets({ ...s, galaxy: { ...s.galaxy, visitedSystems } }, newlySeen, nowMs), 'explorer', CHARTED_XP * newlySeen.length);
    }

    s = tickMiningRaids(s, nowMs);
    s = settleHaulAmbushes(s, nowMs);

    // ── FC-1e: Dump cargoHold when fleet arrives at Corp HQ after a haul trip ─
    {
      const homeSystemId = s.systems.factions.homeStationSystemId;
      if (homeSystemId) {
        for (const fleetId of Object.keys(s.systems.fleet.fleets)) {
          const fleet = s.systems.fleet.fleets[fleetId];
          for (const haulingWing of getHaulingWings(fleet).filter(wing => wing.isDispatched)) {
            const updated = processWingArrivalAtHQ(s, fleetId, haulingWing.id, homeSystemId, nowMs);
            if (updated) s = updated;
          }
        }

        let newResources = s.resources;
        let newFleets = s.systems.fleet.fleets;
        let offloadStateChanged = false;
        for (const [fleetId, fleet] of Object.entries(newFleets)) {
          if (getHaulingWings(fleet).length > 0) continue;
          if (!fleet.miningOriginSystemId) continue; // only dump fleets that completed a haul trip
          if (fleet.currentSystemId !== homeSystemId) continue;
          if (fleet.fleetOrder) continue; // still in transit
          const held = Object.entries(fleet.cargoHold).filter(([, v]) => v > 0);
          if (held.length === 0) {
            if (fleet.hqOffloadStartedAt !== null && fleet.hqOffloadStartedAt !== undefined) {
              if (!offloadStateChanged) {
                newFleets = { ...newFleets };
                offloadStateChanged = true;
              }
              newFleets[fleetId] = { ...fleet, hqOffloadStartedAt: null };
            }
            continue;
          }
          const cargoUnits = held.reduce((sum, [, amount]) => sum + amount, 0);
          const offloadStartedAt = fleet.hqOffloadStartedAt ?? null;
          if (offloadStartedAt === null) {
            if (!offloadStateChanged) {
              newFleets = { ...newFleets };
              offloadStateChanged = true;
            }
            newFleets[fleetId] = { ...fleet, hqOffloadStartedAt: nowMs };
            continue;
          }
          const offloadDurationMs = getFleetCargoTransferSeconds(s, fleet, cargoUnits) * 1000;
          const transferStep = applyCargoTransferStep(
            fleet.cargoHold,
            newResources,
            offloadStartedAt,
            offloadDurationMs,
            s.lastUpdatedAt,
            nowMs,
          );
          if (transferStep.movedAny || transferStep.completed) {
            if (!offloadStateChanged) {
              newResources = { ...newResources };
              newFleets = { ...newFleets };
              offloadStateChanged = true;
            }
            newResources = transferStep.nextResources;
            newFleets[fleetId] = {
              ...fleet,
              cargoHold: transferStep.nextCargoHold,
              hqOffloadStartedAt: transferStep.completed ? null : offloadStartedAt,
            };
          }
        }
        if (offloadStateChanged) {
          s = {
            ...s,
            resources: newResources,
            systems: { ...s.systems, fleet: { ...s.systems.fleet, fleets: newFleets } },
          };
        }
      }
    }

    // ── FC-1e: Return fleet to mining origin after cargo dump ─────────────────
    {
      const homeSystemId = s.systems.factions.homeStationSystemId;
      if (homeSystemId) {
        const systemBeltCache = new Map<string, Set<string>>();
        const tradeRouteFleetIds = new Set(
          (s.systems.fleet.tradeRoutes ?? []).filter(route => route.enabled).map(route => route.fleetId),
        );

        for (const [fleetId, fleet] of Object.entries(s.systems.fleet.fleets)) {
          if (getHaulingWings(fleet).length > 0) continue;
          if (tradeRouteFleetIds.has(fleetId)) continue;
          if (fleet.fleetOrder || fleet.freight) continue;

          const currentSystemBelts = getSystemBeltSet(s.galaxy.seed, fleet.currentSystemId, systemBeltCache);
          let newShips = s.systems.fleet.ships;
          let anyShipAdjusted = false;

          for (const sid of fleet.shipIds) {
            const ship = newShips[sid];
            if (!ship?.assignedBeltId) continue;
            if (currentSystemBelts.has(ship.assignedBeltId)) continue;

            if (ship.activity === 'mining') {
              if (!anyShipAdjusted) newShips = { ...newShips };
              newShips[sid] = { ...ship, activity: 'idle' };
              anyShipAdjusted = true;
            }
          }

          if (anyShipAdjusted) {
            s = {
              ...s,
              systems: {
                ...s.systems,
                fleet: {
                  ...s.systems.fleet,
                  ships: newShips,
                },
              },
            };
          }

          if (fleet.currentSystemId !== homeSystemId) continue;
          if ((fleet.hqOffloadStartedAt ?? null) !== null) continue;
          if (fleet.joinFleetId || !fleet.shipIds.some(sid => !!s.systems.fleet.ships[sid]?.assignedBeltId)) continue;

          const recentArrivalOriginSystemId = fleet.recentTransitArrival?.toSystemId === homeSystemId
            ? fleet.recentTransitArrival.fromSystemId
            : null;
          const resolvedOriginSystemId = fleet.miningOriginSystemId ?? recentArrivalOriginSystemId;
          if (!resolvedOriginSystemId || resolvedOriginSystemId === fleet.currentSystemId) continue;

          if (resolvedOriginSystemId !== fleet.miningOriginSystemId) {
            s = {
              ...s,
              systems: {
                ...s.systems,
                fleet: {
                  ...s.systems.fleet,
                  fleets: {
                    ...s.systems.fleet.fleets,
                    [fleetId]: { ...s.systems.fleet.fleets[fleetId], miningOriginSystemId: resolvedOriginSystemId },
                  },
                },
              },
            };
          }
        }

        for (const [fleetId, fleet] of Object.entries(s.systems.fleet.fleets)) {
          if (getHaulingWings(fleet).length > 0) continue;
          if (tradeRouteFleetIds.has(fleetId)) continue;
          if (!fleet.miningOriginSystemId) continue;
          if (fleet.currentSystemId !== homeSystemId) continue;
          if (fleet.fleetOrder || fleet.joinFleetId || fleet.freight) continue;
          if ((fleet.hqOffloadStartedAt ?? null) !== null) continue;
          const returned = issueFleetGroupOrder(s, fleetId, fleet.miningOriginSystemId, 'shortest', false, nowMs);
          if (returned) s = returned;
        }
      }
    }

    // ── FC-1e: Restore mining activity when fleet returns to mining origin ────
    {
      for (const fleetId of Object.keys(s.systems.fleet.fleets)) {
        const fleet = s.systems.fleet.fleets[fleetId];
        for (const haulingWing of getHaulingWings(fleet).filter(wing => wing.isDispatched)) {
          const updated = processWingReturn(s, fleetId, haulingWing.id);
          if (updated) s = updated;
        }
      }

      for (const [fleetId, fleet] of Object.entries(s.systems.fleet.fleets)) {
        if (getHaulingWings(fleet).length > 0) continue;
        if (!fleet.miningOriginSystemId) continue;
        if (fleet.currentSystemId !== fleet.miningOriginSystemId) continue;
        if (fleet.fleetOrder) continue;
        const currentSystemBelts = new Set(getBeltsForSystem(fleet.currentSystemId, s.galaxy.seed));
        let newShips = s.systems.fleet.ships;
        let anyRestored = false;
        let hasInvalidAssignedBelt = false;
        for (const sid of fleet.shipIds) {
          const ship = newShips[sid];
          if (!ship?.assignedBeltId) continue;
          if (!currentSystemBelts.has(ship.assignedBeltId)) {
            hasInvalidAssignedBelt = true;
            continue;
          }
          if (ship.activity === 'idle') {
            newShips = { ...newShips, [sid]: { ...ship, activity: 'mining' } };
            anyRestored = true;
          }
        }
        if (hasInvalidAssignedBelt) continue;
        s = {
          ...s,
          systems: {
            ...s.systems,
            fleet: {
              ...s.systems.fleet,
              ships: anyRestored ? newShips : s.systems.fleet.ships,
              fleets: {
                ...s.systems.fleet.fleets,
                  [fleetId]: { ...fleet, miningOriginSystemId: undefined, hqOffloadStartedAt: null },
              },
            },
          },
        };
      }
    }

    // ── 8b. Trade route automation (buy/sell + dispatch) ────────────────
    s = tickFleetJoins(s);
    s = tickArrivalTasks(s);
    s = tickFreight(s, nowMs);
    s = tickTradeRoutes(s, nowMs);
    // ── 8c. Exploration: advance scanning progress, reveal anomalies ──────────
    if (s.unlocks['system-exploration']) {
      const exploResult = tickExploration(s, deltaSeconds);
      if (Object.keys(exploResult.updatedAnomalies).length > 0 || exploResult.newDiscoveries.length > 0) {
        const mergedAnomalies = { ...s.galaxy.anomalies, ...exploResult.updatedAnomalies };
        const discoveries = [
          ...exploResult.newDiscoveries,
          ...(s.systems.fleet.discoveries ?? []),
        ].slice(0, 50);
        s = {
          ...s,
          galaxy:  { ...s.galaxy, anomalies: mergedAnomalies },
          systems: { ...s.systems, fleet: { ...s.systems.fleet, discoveries } },
        };
      }
      if (exploResult.signalCycles) s = { ...s, galaxy: { ...s.galaxy, signalCycles: { ...(s.galaxy.signalCycles ?? {}), ...exploResult.signalCycles } } };
      s = tickSiteWork(s, nowMs);
      s = tickSurveyReports(s, generateGalaxy(s.galaxy.seed), state.lastUpdatedAt, nowMs);
    }
  }

  // ── 9. Combat: resolve fleet combat engagements ─────────────────────────
  if (s.unlocks['system-fleet']) {
    const combatResult = tickCombat(s, deltaSeconds, nowMs);
    s = tickRoaming(combatResult.newState, state.lastUpdatedAt, nowMs);
  }

  s = tickCouriers(s, nowMs);
  s = tickMarketStock(s);
  const npcResult = tickNpcTrade(s, nowMs);
  s = npcResult.state;
  const corpResult = tickNpcCorps(state, s, nowMs);
  s = corpResult.state;
  const reliefResult = creditEventRelief(s);
  s = reliefResult.state;
  const raidResult = tickPostRaids(s, state.lastUpdatedAt, nowMs);
  s = raidResult.state;

  const pathResult = tickPaths(state, s, nowMs, jobsFinished, factorySeconds);
  s = pathResult.state;

  // ── 11. Advance timestamp ─────────────────────────────────────────────────
  s = payWages(s, deltaSeconds);
  s = { ...s, lastUpdatedAt: nowMs };

  return {
    newState: s,
    completedManufacturing,
    completedResearch,
    completedCopies,
    completedReprocessing,
    relievedEvents: reliefResult.credits,
    raidedPosts: raidResult.raided,
    npcNews: npcResult.news,
    npcCorpNews: corpResult.news,
    pathNews: pathResult.news,
  };
}

