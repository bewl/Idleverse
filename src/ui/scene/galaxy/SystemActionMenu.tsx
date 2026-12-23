import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StarSystem } from '@/types/galaxy.types';
import type { LeadOrder } from '@/game/selectors/leads';
import type { SystemOperations } from '@/game/selectors/operations';
import { needsConfirm, type SystemAction, type SystemActionGroup } from '@/game/selectors/systemActions';
import { ActionButton, cx } from '@/ui/primitives';
import { secColor, secLabel } from '@/ui/scene/galaxy/galaxyMap.model';
import { UNCHARTED_SYSTEM_NAME } from '@/game/galaxy/charted';
import { OPERATION_COLOR, OPERATION_GLYPH } from '@/ui/scene/galaxy/operationsView';
import { OrderFacts } from '@/ui/scene/galaxy/orderPreview';
import { payoffText, tripText } from '@/ui/scene/galaxy/orderFormat';

const MENU_GAP_PX = 10;
const MENU_EDGE_PX = 12;

const GROUP_TITLE: Record<Exclude<SystemActionGroup, 'view'>, string> = {
  here: 'Fleets here',
  send: 'Send a fleet',
  manage: 'Running here',
};

const ORDER_ICON: Record<LeadOrder['type'], { glyph: string; color: string }> = {
  mine: { glyph: OPERATION_GLYPH.mining, color: OPERATION_COLOR.mining },
  mineAt: { glyph: OPERATION_GLYPH.mining, color: OPERATION_COLOR.mining },
  move: { glyph: '➜', color: '#7dd3fc' },
  explore: { glyph: '◈', color: '#c4b5fd' },
  haul: { glyph: '⬇', color: OPERATION_COLOR.hq },
  dispatch: { glyph: '⬇', color: OPERATION_COLOR.hq },
  trade: { glyph: OPERATION_GLYPH.trade, color: OPERATION_COLOR.trade },
  patrol: { glyph: OPERATION_GLYPH.combat, color: OPERATION_COLOR.combat },
  escort: { glyph: OPERATION_GLYPH.combat, color: OPERATION_COLOR.combat },
  endCombat: { glyph: '✕', color: OPERATION_COLOR.combat },
  cancelMove: { glyph: '✕', color: '#94a3b8' },
  toggleRoute: { glyph: '⏯', color: OPERATION_COLOR.trade },
  advancePost: { glyph: OPERATION_GLYPH.outpost, color: OPERATION_COLOR.outpost },
  sell: { glyph: '¤', color: OPERATION_COLOR.trade },
  buy: { glyph: '¤', color: OPERATION_COLOR.trade },
  autoSell: { glyph: '¤', color: OPERATION_COLOR.trade },
  licence: { glyph: '✦', color: OPERATION_COLOR.outpost },
  refine: { glyph: OPERATION_GLYPH.production, color: OPERATION_COLOR.production },
  build: { glyph: OPERATION_GLYPH.production, color: OPERATION_COLOR.production },
  research: { glyph: OPERATION_GLYPH.production, color: OPERATION_COLOR.production },
  copyBlueprint: { glyph: OPERATION_GLYPH.production, color: OPERATION_COLOR.production },
  deploy: { glyph: OPERATION_GLYPH.fleet, color: OPERATION_COLOR.hq },
  joinFleet: { glyph: OPERATION_GLYPH.fleet, color: OPERATION_COLOR.hq },
  formFleet: { glyph: OPERATION_GLYPH.fleet, color: OPERATION_COLOR.hq },
  mergeFleet: { glyph: OPERATION_GLYPH.combat, color: OPERATION_COLOR.combat },
  reinforce: { glyph: OPERATION_GLYPH.combat, color: OPERATION_COLOR.combat },
  buyList: { glyph: '¤', color: OPERATION_COLOR.trade },
  changeRoute: { glyph: OPERATION_GLYPH.trade, color: OPERATION_COLOR.trade },
  acceptContract: { glyph: '✦', color: OPERATION_COLOR.trade },
  deliverContract: { glyph: '✦', color: OPERATION_COLOR.trade },
  hunt: { glyph: OPERATION_GLYPH.combat, color: OPERATION_COLOR.combat },
  assault: { glyph: OPERATION_GLYPH.combat, color: OPERATION_COLOR.combat },
  chart: { glyph: '◈', color: '#c4b5fd' },
  expedition: { glyph: '◈', color: '#c4b5fd' },
  loan: { glyph: '¤', color: OPERATION_COLOR.trade },
  addPartner: { glyph: '¤', color: OPERATION_COLOR.trade },
  partnerDeliver: { glyph: '¤', color: OPERATION_COLOR.trade },
  supplyLine: { glyph: OPERATION_GLYPH.trade, color: OPERATION_COLOR.trade },
  claim: { glyph: OPERATION_GLYPH.mining, color: OPERATION_COLOR.mining },
  openCharter: { glyph: OPERATION_GLYPH.outpost, color: OPERATION_COLOR.outpost },
  buyPoint: { glyph: OPERATION_GLYPH.outpost, color: OPERATION_COLOR.outpost },
  openPaths: { glyph: '✦', color: OPERATION_COLOR.outpost },
};

function iconFor(action: SystemAction) {
  if (action.id.startsWith('recall|')) return { glyph: OPERATION_GLYPH.hq, color: OPERATION_COLOR.hq };
  return action.order ? ORDER_ICON[action.order.type] : { glyph: '•', color: '#94a3b8' };
}

function ActionRow({ action, onPick, onHover }: {
  action: SystemAction;
  onPick: () => void;
  onHover: (hovering: boolean) => void;
}) {
  const icon = iconFor(action);
  const pay = payoffText(action.payoff);
  const side = action.hops > 0 ? tripText(action.hops, action.travelSeconds) : pay;
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onPick}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      className="group flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-surface-700/50 focus:bg-surface-700/50 focus:outline-none"
    >
      <span className="mt-0.5 w-4 shrink-0 text-center text-ui-sm" style={{ color: icon.color }} aria-hidden>{icon.glyph}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate font-ui text-ui-sm text-ink group-hover:text-ink-strong">{action.label}</span>
          {side && <span className={cx('shrink-0 font-num text-ui-xs', action.hops > 0 ? 'text-ink-muted' : 'text-emerald-300/90')}>{side}</span>}
        </span>
        <span className="block truncate font-ui text-ui-xs text-ink-subtle">{action.reason}</span>
      </span>
    </button>
  );
}

/**
 * <summary>The menu that opens when a system on the map is right-clicked or long-pressed: work for fleets already there, fleets to send, running operations to change, and links to the inspector. Orders that send a fleet somewhere show a preview with the route, flight time and risk before Confirm; other orders are given at once.</summary>
 * <param name="charted">Whether the player knows the system; an uncharted one shows no name or security.</param>
 * <param name="x">Where the menu was opened, in pixels from the map's left edge.</param>
 * <param name="y">Where the menu was opened, in pixels from the map's top edge.</param>
 * <param name="onPreview">Called with the action whose route should be drawn on the map, or null to clear it.</param>
 * <param name="onPick">Called when the player picks an action, or confirms one that needs confirming.</param>
 * <param name="onClose">Called when the menu should close: Escape, a click outside, or Back from the first screen.</param>
 */
export function SystemActionMenu({ system, charted, operations, actions, x, y, onPreview, onPick, onClose }: {
  system: StarSystem;
  charted: boolean;
  operations: SystemOperations | null;
  actions: SystemAction[];
  x: number;
  y: number;
  onPreview: (action: SystemAction | null) => void;
  onPick: (action: SystemAction) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [place, setPlace] = useState({ left: x + MENU_GAP_PX, top: y + MENU_GAP_PX });
  const chosen = actions.find(action => action.id === chosenId) ?? null;

  useLayoutEffect(() => {
    const menu = ref.current;
    const parent = menu?.offsetParent as HTMLElement | null;
    if (!menu || !parent) return;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const maxLeft = parent.clientWidth - width - MENU_EDGE_PX;
    const maxTop = parent.clientHeight - height - MENU_EDGE_PX;
    const left = x + MENU_GAP_PX > maxLeft ? x - width - MENU_GAP_PX : x + MENU_GAP_PX;
    const top = y + MENU_GAP_PX > maxTop ? y - height - MENU_GAP_PX : y + MENU_GAP_PX;
    setPlace({
      left: Math.max(MENU_EDGE_PX, Math.min(left, maxLeft)),
      top: Math.max(MENU_EDGE_PX, Math.min(top, maxTop)),
    });
  }, [x, y, chosenId, actions.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (chosenId) setChosenId(null);
      else onClose();
    };
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  }, [chosenId, onClose]);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"], button')?.focus({ preventScroll: true });
  }, [chosenId]);

  useEffect(() => {
    if (chosenId && !chosen) setChosenId(null);
  }, [chosenId, chosen]);

  const pick = (action: SystemAction) => {
    if (needsConfirm(action)) {
      setChosenId(action.id);
      onPreview(action);
      return;
    }
    onPick(action);
  };

  const hover = (action: SystemAction, hovering: boolean) => {
    if (chosen) return;
    onPreview(hovering && action.path.length >= 2 ? action : null);
  };

  const groups = (['here', 'send', 'manage'] as const)
    .map(group => ({ group, items: actions.filter(action => action.group === group) }))
    .filter(entry => entry.items.length > 0);
  const views = actions.filter(action => action.group === 'view');

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={`Actions for ${charted ? system.name : UNCHARTED_SYSTEM_NAME}`}
      onContextMenu={event => event.preventDefault()}
      className="absolute z-40 flex max-h-[70vh] w-[min(19rem,calc(100%-1.5rem))] flex-col overflow-hidden rounded-xl border border-surface-600/80 bg-surface-900/95 shadow-2xl shadow-black/50 backdrop-blur"
      style={{ left: place.left, top: place.top }}
    >
      <div className="flex items-center gap-2 border-b border-surface-600/60 px-3 py-2.5">
        <span className="min-w-0 flex-1 truncate font-ui text-ui-base font-semibold text-ink-strong">{charted ? system.name : UNCHARTED_SYSTEM_NAME}</span>
        {operations?.kinds.map(kind => (
          <span key={kind} className="text-ui-sm" style={{ color: OPERATION_COLOR[kind] }} aria-hidden>{OPERATION_GLYPH[kind]}</span>
        ))}
        {charted && (
          <span className="shrink-0 rounded-full border px-2 py-0.5 font-ui text-ui-2xs font-semibold" style={{ color: secColor(system.security), borderColor: `${secColor(system.security)}55` }}>
            {secLabel(system.security)}
          </span>
        )}
      </div>

      {chosen ? (
        <div className="flex flex-col gap-3 p-3">
          <div>
            <p className="font-ui text-ui-xs font-semibold text-ink-muted">Preview</p>
            <h3 className="font-ui text-ui-base font-semibold text-ink-strong">{chosen.label}</h3>
          </div>
          <p className="font-ui text-ui-sm leading-relaxed text-ink-muted">{chosen.reason}</p>
          <OrderFacts
            fleetName={chosen.fleetName}
            hops={chosen.hops}
            travelSeconds={chosen.travelSeconds}
            legSecurity={chosen.legSecurity}
            more={chosen.moreFacts}
            payoff={chosen.payoff}
          />
          <div className="flex items-center gap-2">
            <ActionButton tone="solid" className="flex-1" onClick={() => onPick(chosen)}>Confirm</ActionButton>
            <ActionButton tone="ghost" onClick={() => { setChosenId(null); onPreview(null); }}>Back</ActionButton>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-col overflow-y-auto">
          {groups.length === 0 && (
            <p className="px-3 py-3 font-ui text-ui-sm text-ink-subtle">No fleet can act here right now.</p>
          )}
          {groups.map(({ group, items }) => (
            <div key={group} className="border-b border-surface-600/40 py-1">
              <p className="px-3 pb-0.5 pt-1.5 font-ui text-ui-xs font-semibold text-ink-muted">{GROUP_TITLE[group]}</p>
              {items.map(action => (
                <ActionRow key={action.id} action={action} onPick={() => pick(action)} onHover={hovering => hover(action, hovering)} />
              ))}
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5 p-2">
            {views.map(action => (
              <ActionButton key={action.id} size="sm" tone="ghost" title={action.reason} onClick={() => onPick(action)}>
                {action.label}
              </ActionButton>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
