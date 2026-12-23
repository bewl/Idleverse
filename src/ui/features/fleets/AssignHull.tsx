import { fleetSlots } from '@/game/paths/focuses';
import { useState, type ReactNode } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { ShipInstance } from '@/types/game.types';
import { hasDispatchedHaulingWing } from '@/game/systems/fleet/wings.logic';
import { ActionButton, cx } from '@/ui/primitives';

interface AssignHullProps {
  ship: ShipInstance;
  children: ReactNode;
  buttonClassName: string;
  buttonTitle?: string;
}

/**
 * <summary>A button that opens an inline panel for putting a hull into a fleet: straight into one of its wings, into the fleet without a wing, or into a new fleet.</summary>
 * <remarks>Only stationary fleets in the hull's own system, with no hauling wing out on a run, are offered.</remarks>
 */
export function AssignHull({ ship, children, buttonClassName, buttonTitle }: AssignHullProps) {
  const fleetsById = useGameStore(s => s.state.systems.fleet.fleets);
  const maxFleets = useGameStore(s => fleetSlots(s.state));
  const addToFleet = useGameStore(s => s.addShipToFleet);
  const assignToWing = useGameStore(s => s.assignShipToWing);
  const createFleet = useGameStore(s => s.createPlayerFleet);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fleets = Object.values(fleetsById);
  const eligible = fleets.filter(fleet => fleet.id !== ship.fleetId && fleet.currentSystemId === ship.systemId && fleet.fleetOrder === null && !hasDispatchedHaulingWing(fleet));
  const canForm = ship.fleetId === null && fleets.length < maxFleets;

  const finish = (ok: boolean, message: string) => {
    if (ok) {
      setOpen(false);
      setError(null);
    } else {
      setError(message);
    }
  };

  const join = (fleetId: string, wingId: string | null) => {
    if (!addToFleet(fleetId, ship.id)) return finish(false, 'That fleet can’t take this hull right now.');
    if (wingId && !assignToWing(fleetId, ship.id, wingId)) return finish(false, 'The hull joined the fleet, but that wing can’t take it right now.');
    finish(true, '');
  };

  const form = () => finish(!!createFleet(`Fleet ${fleets.length + 1}`, [ship.id]), `You already have the most fleets allowed (${maxFleets}).`);

  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" aria-expanded={open} title={buttonTitle} className={buttonClassName} onClick={() => { setOpen(previous => !previous); setError(null); }}>
        {children}
      </button>
      {open && (
        <div className="flex flex-col gap-2 rounded-xl border border-cyan-400/30 bg-surface-950/80 p-3">
          {eligible.length === 0 && !canForm && (
            <p className="font-ui text-ui-xs text-ink-muted">No fleet in this system can take the hull, and you have the most fleets allowed.</p>
          )}
          {eligible.map(fleet => (
            <div key={fleet.id} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-ui text-ui-sm font-semibold text-ink-strong">{fleet.name}</span>
                <ActionButton size="sm" tone="ghost" onClick={() => join(fleet.id, null)}>Join without a wing</ActionButton>
              </div>
              {fleet.wings.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {fleet.wings.map(wing => (
                    <button
                      key={wing.id}
                      type="button"
                      disabled={wing.isDispatched}
                      onClick={() => join(fleet.id, wing.id)}
                      className={cx(
                        'min-h-[30px] rounded-full border px-3 font-ui text-ui-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                        'border-surface-600 text-ink hover:border-cyan-400/50 hover:bg-cyan-400/10',
                      )}
                    >
                      {wing.name} <span className="font-num text-ink-subtle">{wing.shipIds.length}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {canForm && (
            <ActionButton size="sm" tone="primary" className="self-start" onClick={form}>Form a new fleet</ActionButton>
          )}
          {error && <p className="font-ui text-ui-xs text-amber-300">{error}</p>}
        </div>
      )}
    </div>
  );
}
