import { hullLicence } from '@/game/licences/hullLicence';
import { meets } from '@/game/licences/licences.logic';
import { needsLicence } from '@/game/selectors/licences';
import { BuyLicenceButton } from '@/ui/features/licences/LicenceGate';
import { useGameStore } from '@/stores/gameStore';
import type { PilotRecruitmentOffer, PilotTrainingFocus } from '@/types/game.types';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { PILOT_SKILLS } from '@/game/systems/fleet/pilotSkills.config';
import { getTotalFleetPayroll } from '@/game/systems/fleet/fleet.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { PilotPortrait } from '@/ui/features/fleets/PilotPortrait';
import { DetailSection, LevelBoxes, MiniStat } from '@/ui/features/fleets/rosterParts';
import { ActionButton, HullArt, StatusChip, hullLabel } from '@/ui/primitives';

const FOCUS_LABEL: Record<PilotTrainingFocus, string> = {
  mining: 'Mining',
  combat: 'Combat',
  hauling: 'Hauling',
  exploration: 'Exploration',
  balanced: 'Balanced',
};

function runwayText(credits: number, payroll: number): string {
  return payroll > 0 ? `${(credits / payroll).toFixed(1)} days` : 'No wages';
}

function OfferCard({ offer, credits, payroll }: { offer: PilotRecruitmentOffer; credits: number; payroll: number }) {
  const hirePilot = useGameStore(s => s.hirePilot);
  const affordable = credits >= offer.hiringCost;
  const skills = Object.entries(offer.previewSkills);
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-surface-600/60 bg-surface-900/45 p-3.5">
      <div className="flex items-start gap-3">
        <PilotPortrait seed={offer.pilotSeed} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-ui text-ui-sm font-semibold text-ink-strong">{offer.name}</h4>
            <StatusChip status="queued">{FOCUS_LABEL[offer.trainingFocus]}</StatusChip>
            {offer.source === 'milestone' && <StatusChip status="active">Recommended</StatusChip>}
          </div>
          <p className="mt-1 font-ui text-ui-xs leading-relaxed text-ink-muted">{offer.recommendationReason ?? offer.backstory}</p>
        </div>
      </div>
      {skills.length > 0 && (
        <ul className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
          {skills.map(([skillId, level]) => (
            <li key={skillId} className="flex items-center gap-2 font-ui text-ui-xs">
              <span className="min-w-0 flex-1 truncate text-ink">{PILOT_SKILLS[skillId]?.name ?? skillId}</span>
              <LevelBoxes level={level} label={PILOT_SKILLS[skillId]?.name ?? skillId} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-surface-600/40 pt-2.5 font-ui text-ui-xs text-ink-muted">
        <span>Hire <span className={affordable ? 'font-num text-ink-strong' : 'font-num text-rose-300'}>{formatCredits(offer.hiringCost)}</span></span>
        <span>Wage <span className="font-num text-ink">{formatCredits(offer.payrollPerDay)}/day</span></span>
        {affordable ? (
          <span>Runway after <span className="font-num text-ink">{runwayText(credits - offer.hiringCost, payroll + offer.payrollPerDay)}</span></span>
        ) : (
          <span>Need <span className="font-num text-ink">{formatCredits(offer.hiringCost - credits)}</span> more</span>
        )}
        <ActionButton size="sm" tone="primary" className="ml-auto" disabled={!affordable} onClick={() => hirePilot(offer.id)}>
          Hire
        </ActionButton>
      </div>
    </article>
  );
}

function DeployButton({ hullId }: { hullId: string }) {
  const licence = hullLicence(hullId);
  const ready = useGameStore(s => meets(s.state, licence));
  const deployShip = useGameStore(s => s.deployShip);
  if (ready || !licence) return <ActionButton size="sm" tone="primary" onClick={() => deployShip(hullId)}>Deploy</ActionButton>;
  return (
    <span className="flex flex-col items-end gap-1">
      <BuyLicenceButton id={licence.id} />
      <span className="font-ui text-ui-2xs text-ink-muted">{needsLicence(licence)}</span>
    </span>
  );
}

/** <summary>The Hangar: hulls ready to deploy, pilot candidates to hire, and how long current wages can be paid.</summary> */
export function HangarView() {
  const state = useGameStore(s => s.state);
  const refreshOffers = useGameStore(s => s.refreshRecruitmentOffers);

  const hulls = Object.values(HULL_DEFINITIONS).filter(hull => (state.resources[hull.resourceId] ?? 0) >= 1);
  const hullCount = hulls.reduce((sum, hull) => sum + Math.floor(state.resources[hull.resourceId] ?? 0), 0);
  const offers = state.systems.fleet.recruitmentOffers;
  const credits = state.resources['credits'] ?? 0;
  const payroll = getTotalFleetPayroll(state);
  const runwayLow = payroll > 0 && credits / payroll < 3;

  return (
    <div className="flex flex-col gap-5 px-4 pb-4 pt-0.5">
      <div className="grid grid-cols-3 gap-2">
        <MiniStat label="Hulls ready" value={hullCount} />
        <MiniStat label="Wages" value={payroll > 0 ? `${formatCredits(payroll)}/day` : 'None'} />
        <MiniStat label="Runway" value={runwayText(credits, payroll)} tone={runwayLow ? 'text-amber-300' : 'text-ink-strong'} />
      </div>

      <DetailSection title="Ready to deploy" trailing={hulls.length > 0 ? `${hullCount} in hangar` : undefined}>
        {hulls.length === 0 ? (
          <p className="rounded-xl border border-dashed border-surface-600 p-3.5 font-ui text-ui-sm text-ink-muted">No hulls in the hangar. Build one in Industry.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {hulls.map(hull => (
              <li key={hull.id} className="flex items-center gap-3 rounded-xl border border-surface-600/60 bg-surface-900/45 px-3.5 py-2.5">
                <HullArt shipClass={hull.shipClass} width={60} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-ui text-ui-sm font-semibold text-ink-strong">{hull.name} <span className="font-num font-normal text-ink-muted">×{Math.floor(state.resources[hull.resourceId] ?? 0)}</span></span>
                  <span className="truncate font-ui text-ui-xs text-ink-muted">{hullLabel(hull.shipClass)}</span>
                </span>
                <DeployButton hullId={hull.id} />
              </li>
            ))}
          </ul>
        )}
      </DetailSection>

      <DetailSection
        title="Pilots for hire"
        trailing={offers.length > 0 ? <button type="button" className="font-medium normal-case tracking-normal text-cyan-300 hover:text-cyan-100" onClick={refreshOffers}>New candidates</button> : undefined}
      >
        {offers.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-surface-600 p-3.5">
            <p className="min-w-0 flex-1 font-ui text-ui-sm text-ink-muted">No candidates on file.</p>
            <ActionButton size="sm" onClick={refreshOffers}>Post contracts</ActionButton>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {offers.map(offer => (
              <OfferCard key={offer.id} offer={offer} credits={credits} payroll={payroll} />
            ))}
          </div>
        )}
      </DetailSection>
    </div>
  );
}
