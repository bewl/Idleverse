import { BuyLicenceButton } from '@/ui/features/licences/LicenceGate';
import { useGameStore } from '@/stores/gameStore';
import { RESOURCE_REGISTRY, formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import {
  POST_FORECAST_HOURS,
  POST_GUARD_MIN_RATING,
  POST_MANUFACTURING_BONUS,
  POST_STORAGE_M3,
  POST_TIERS,
  planPost,
  postCount,
  postGuards,
  postRaidChance,
  postReachLy,
  postSlots,
  postStorageUsedM3,
  postTier,
  postTierDepth,
  type PostTier,
} from '@/game/systems/factions/posts';
import { NPC_RETURN_POST_FACTOR } from '@/game/systems/market/npcTrade';
import type { StarSystem } from '@/types/galaxy.types';
import type { GameState } from '@/types/game.types';
import { treeValue } from '@/game/tree/effects';
import { ActionButton, ListRow, SectionLabel } from '@/ui/primitives';

function tierEffect(state: GameState, tier: PostTier, system: StarSystem): string {
  const deeper = `local stock runs ${Math.round((postTierDepth(state, tier, system.security) - 1) * 100)}% deeper`;
  if (tier === 1) return `Charts every system within ${postReachLy(system)} LY when anchored, then warns of market events there ${POST_FORECAST_HOURS + treeValue(state, 'eventWatch')}h ahead.`;
  const storage = `stores ${formatResourceAmount(POST_STORAGE_M3[tier], 0)} m³ for trade route hops`;
  if (tier === 2) return `A market of your own: sell here from anywhere, ${deeper}, and it ${storage}.`;
  return `+${Math.round(POST_MANUFACTURING_BONUS * 100)}% manufacturing speed across the corporation, ${deeper}, and it ${storage}.`;
}

function raidLine(chance: number, guards: number): string {
  const days = Math.round(1 / chance / 24);
  const guarded = guards > 0 ? `${guards} fleet${guards === 1 ? '' : 's'} guarding` : `Park a fleet with combat rating ${POST_GUARD_MIN_RATING}+ here to halve it`;
  return `Dark space: raiders strike about once every ${days} days. ${guarded}.`;
}

function costLine(cost: Readonly<Record<string, number>>, missing: Readonly<Record<string, number>>): string {
  return Object.entries(cost)
    .map(([id, amount]) => {
      const label = id === 'credits' ? formatCredits(amount) : `${formatResourceAmount(amount, 0)} ${RESOURCE_REGISTRY[id]?.name ?? id}`;
      return missing[id] ? `${label} (short ${id === 'credits' ? formatCredits(missing[id]) : formatResourceAmount(missing[id], 0)})` : label;
    })
    .join(' · ');
}

/** <summary>The inspector's Post section for a system: the post there and what it does, what its storage holds, and the next step to anchor, upgrade or repair it with its cost and anything in the way.</summary> */
export function PostSection({ systemId }: { systemId: string }) {
  const state = useGameStore(s => s.state);
  const advance = useGameStore(s => s.advancePost);
  const post = state.systems.factions.outposts?.[systemId] ?? null;
  const slots = postSlots(state);
  if (!post && slots === 0) return null;
  const system = getSystemById(state.galaxy.seed, systemId);
  const raidChance = postRaidChance(state, systemId);
  const plan = planPost(state, systemId);
  const tier = post ? postTier(post) : null;
  const label = plan.action === 'anchor' ? `Anchor a ${POST_TIERS[1].name}` : plan.action === 'upgrade' && plan.tier ? `Upgrade to ${POST_TIERS[plan.tier].name}` : 'Repair';

  return (
    <>
      <SectionLabel trailing={`${postCount(state)} of ${slots} slots`}>Post</SectionLabel>
      {post && tier && (
        <ListRow
          title={post.name}
          subtitle={post.damagedAt ? 'Damaged by raiders: no effects until repaired' : tierEffect(state, tier, system)}
          status={post.damagedAt ? 'danger' : 'done'}
          value={POST_TIERS[tier].name}
        />
      )}
      {post && tier && tier >= 2 && (
        <div className="flex flex-col gap-0.5 px-4 pt-1 font-ui text-ui-xs text-ink-muted">
          <p>
            Storage <span className="font-num">{formatResourceAmount(postStorageUsedM3(post), 0)}</span> of <span className="font-num">{formatResourceAmount(POST_STORAGE_M3[tier], 0)}</span> m³
          </p>
          {Object.entries(post.storage ?? {}).map(([id, stash]) => (
            <p key={id} className="text-ink-subtle">
              <span className="font-num text-ink">{formatResourceAmount(Math.floor(stash.units), 0)}</span> {RESOURCE_REGISTRY[id]?.name ?? id} · cost {formatCredits(stash.units > 0 ? stash.cost / stash.units : 0)} each
            </p>
          ))}
        </div>
      )}
      <p className="px-4 pt-1 font-ui text-ui-xs text-ink-muted">
        NPC traders you push out of a route stay away <span className="font-num">{NPC_RETURN_POST_FACTOR[1]}×</span> as long with a post at either end, for good with one at both.
      </p>
      {raidChance > 0 && <p className="px-4 pt-1 font-ui text-ui-xs text-ink-muted">{raidLine(raidChance, postGuards(state, systemId))}</p>}
      {plan.action && plan.tier && (
        <div className="flex flex-col gap-1.5 px-4 py-2 font-ui text-ui-xs">
          {plan.action !== 'repair' && <p className="text-ink">{POST_TIERS[plan.tier].name}: {tierEffect(state, plan.tier, system)}</p>}
          <p className="text-ink-muted">Costs {costLine(plan.cost, plan.missing)}</p>
          {plan.blockers.filter(blocker => blocker !== 'Not enough materials' && blocker !== 'Not enough marks').map(blocker => (
            <p key={blocker} className="text-amber-300">{blocker}</p>
          ))}
          {plan.action === 'anchor' && postCount(state) >= postSlots(state) && <BuyLicenceButton id="posts" named className="self-start" />}
          <ActionButton size="sm" tone={plan.blockers.length === 0 ? 'primary' : 'ghost'} className="self-start" disabled={plan.blockers.length > 0} onClick={() => advance(systemId)}>
            {label}
          </ActionButton>
        </div>
      )}
    </>
  );
}
