import { formatCredits } from '@/game/resources/resourceRegistry';
import { fightBlocker } from '@/game/paths/fleetJobs';
import { leadersInRegion, type Leader } from '@/game/paths/leaders';
import { regionName } from '@/game/paths/places';
import { rankOpens } from '@/game/paths/ranks';
import { workingRegions } from '@/game/paths/regions';
import { assaultHours, strongholdIn, strongholdWorth, type Stronghold } from '@/game/paths/strongholds';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { engageRatio } from '@/game/tree/mercenaryRules';
import { useGameStore } from '@/stores/gameStore';
import { DetailSection, QuietNote } from '@/ui/features/fleets/rosterParts';
import { FactRow, FleetSend, LockedPart, PathItem } from '@/ui/features/paths/pathParts';
import { placeText, ratingText, timeLeft } from '@/ui/features/paths/pathFormat';
import { usePaths } from '@/ui/features/paths/pathsContext';
import { Meter, formatCountdown } from '@/ui/primitives';

function LeaderCard({ leader }: { leader: Leader }) {
  const { state, run } = usePaths();
  const hunt = useGameStore(s => s.huntLeader);
  const needed = Math.ceil(leader.strength * engageRatio(state));
  const hunter = Object.values(state.systems.fleet.fleets).find(fleet => fleet.combatOrder?.targetGroupId === leader.id);
  const blocker = (fleetId: string) => {
    const blocked = fightBlocker(state, fleetId);
    if (blocked) return blocked;
    const rating = Math.round(computeFleetCombatRating(state, fleetId));
    return rating < needed ? `Rating ${rating} of ${needed}` : null;
  };
  return (
    <PathItem
      tone={hunter ? 'active' : 'plain'}
      title={leader.name}
      detail={placeText(state, leader.systemId)}
      action={hunter ? <span className="font-ui text-ui-xs text-cyan-200">{hunter.name} is hunting</span> : <FleetSend label="Hunt" blocker={blocker} detail={fleetId => ratingText(state, fleetId)} onSend={fleetId => run(() => hunt(fleetId, leader.id), 'The hunt is on.')} />}
    >
      <FactRow facts={[
        { label: 'Strength', value: Math.round(leader.strength) },
        { label: 'Needs rating', value: needed },
        { label: 'Bounty', value: formatCredits(leader.bounty), tone: 'text-emerald-300' },
        { label: 'Moves in', value: timeLeft(state, leader.movesAt) },
        { label: 'Leaves in', value: timeLeft(state, leader.leavesAt) },
      ]} />
    </PathItem>
  );
}

function StrongholdCard({ hold }: { hold: Stronghold }) {
  const { state, run } = usePaths();
  const assault = useGameStore(s => s.assaultStronghold);
  const stage = hold.stages[hold.stage];
  const fighters = Object.values(state.systems.fleet.fleets).filter(fleet => fleet.combatOrder?.targetGroupId === hold.id);
  const duration = (fleetId: string) => {
    const hours = assaultHours(hold, computeFleetCombatRating(state, fleetId), state);
    return Number.isFinite(hours) ? `about ${formatCountdown(hours * 3600)}` : 'too weak to finish';
  };
  const blocker = (fleetId: string) => fighters.some(fleet => fleet.id === fleetId) ? 'Already there' : fightBlocker(state, fleetId);
  return (
    <PathItem
      tone={fighters.length > 0 ? 'active' : 'plain'}
      title={hold.name}
      detail={placeText(state, hold.systemId)}
      action={hold.taken ? <span className="font-ui text-ui-xs text-emerald-300">Taken</span> : <FleetSend label="Assault" blocker={blocker} detail={fleetId => `${ratingText(state, fleetId)}, ${duration(fleetId)}`} onSend={fleetId => run(() => assault(fleetId, hold.id), 'The assault begins.')} />}
    >
      <ol className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        {hold.stages.map((entry, index) => (
          <li key={entry.name} className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between gap-2 font-ui text-ui-xs text-ink"><span>{entry.name}</span><span className="font-num text-ink-muted">{Math.round(entry.strength)}</span></span>
            <Meter value={index < hold.stage ? 1 : index === hold.stage ? hold.damage / entry.health : 0} status={index < hold.stage ? 'done' : 'active'} label={`${entry.name}, damage done`} />
          </li>
        ))}
      </ol>
      <FactRow facts={[
        !!stage && { label: 'Strength now', value: Math.round(stage.strength) },
        { label: 'Pays', value: formatCredits(strongholdWorth(hold, state)), tone: 'text-emerald-300' },
        { label: 'Leaves in', value: timeLeft(state, hold.leavesAt) },
        hold.hiddenWay && { label: 'Hidden way in', value: 'Skips stage 1' },
        fighters.length > 0 && { label: 'Fighting', value: fighters.map(fleet => fleet.name).join(', ') },
      ]} />
    </PathItem>
  );
}

/** <summary>Named leaders and strongholds in the regions the corporation works in.</summary> */
export function HuntsTab() {
  const { state } = usePaths();
  const regions = workingRegions(state);
  const holds = rankOpens(state, 'strongholds');
  if (!rankOpens(state, 'leaders')) return <><LockedPart unlock="leaders" /><LockedPart unlock="strongholds" /></>;
  const found = regions.map(region => ({ region, leaders: leadersInRegion(state, region), hold: holds ? strongholdIn(state, region) : null })).filter(entry => entry.leaders.length > 0 || entry.hold);
  return (
    <>
      {found.length === 0 && <QuietNote>No leaders in your regions right now.</QuietNote>}
      {found.map(({ region, leaders, hold }) => (
        <DetailSection key={region} title={regionName(state.galaxy.seed, region)}>
          {leaders.map(leader => <LeaderCard key={leader.id} leader={leader} />)}
          {hold && <StrongholdCard hold={hold} />}
        </DetailSection>
      ))}
      {!holds && <LockedPart unlock="strongholds" />}
    </>
  );
}
