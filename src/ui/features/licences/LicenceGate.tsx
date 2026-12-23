import type { ReactNode } from 'react';
import type { LicenceId } from '@/types/licence.types';
import { useGameStore } from '@/stores/gameStore';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { LICENCES } from '@/game/licences/licences.config';
import { licenceName, licencePrice, licenceStep } from '@/game/licences/licences.logic';
import { StageCard } from '@/ui/features/fleets/rosterParts';
import { ActionButton, type PlaceId } from '@/ui/primitives';

/** <summary>The button that buys the next step of a licence, showing its price or how much marks is missing. Nothing when every step is held.</summary>
 * <param name="named">True to name the licence on the button, where the text around it does not.</param> */
export function BuyLicenceButton({ id, named = false, className }: { id: LicenceId; named?: boolean; className?: string }) {
  const price = useGameStore(s => licencePrice(s.state, id));
  const missing = useGameStore(s => Math.max(0, Math.ceil((licencePrice(s.state, id) ?? 0) - (s.state.resources.credits ?? 0))));
  const step = useGameStore(s => licenceStep(s.state, id) + 1);
  const buy = useGameStore(s => s.buyLicence);
  if (price === null) return null;
  const subject = named ? `Buy the ${licenceName({ id, step })} licence` : 'Buy';
  return (
    <ActionButton size="sm" tone="solid" className={className} disabled={missing > 0} aria-label={`Buy the ${licenceName({ id, step })} licence for ${formatCredits(price)}`} onClick={() => buy(id)}>
      {missing > 0 ? `${formatCredits(missing)} short` : `${subject} · ${formatCredits(price)}`}
    </ActionButton>
  );
}

const LICENCE_PLACE: Partial<Record<LicenceId, PlaceId>> = {
  refinery: 'refinery',
  factory: 'factory',
  'blueprint-lab': 'lab',
  'trade-routes': 'routes',
};

/** <summary>Stands in for something a licence opens: what it is, which licence it needs and the button that buys it.</summary>
 * <param name="place">The picture to show; by default the one that fits the licence.</param> */
export function LicenceGate({ id, place, children }: { id: LicenceId; place?: PlaceId; children: ReactNode }) {
  const price = useGameStore(s => licencePrice(s.state, id));
  return (
    <StageCard place={place ?? LICENCE_PLACE[id] ?? 'station'} title={LICENCES[id].name} status={price === null ? 'Licence needed' : <>Licence · <span className="font-num text-ink-strong">{formatCredits(price)}</span></>}>
      <p className="font-ui text-ui-sm text-ink-muted">{children}</p>
      <BuyLicenceButton id={id} named className="self-start" />
    </StageCard>
  );
}
