import { useEffect, useState } from 'react';
import type { GameState, RouteLeg, TradeRoute } from '@/types/game.types';
import { formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { sellableUnits } from '@/game/paths/bound';
import { contractsOpen, goodLabel } from '@/game/paths/contracts';
import { LATE_FEE, MIN_LOAN, creditLeft, creditOpen, loanTerms, maxLoans } from '@/game/paths/credit';
import { pairOpen } from '@/game/paths/pairs';
import { partnerOffers, partnerPays, partnerRules, partnersOf } from '@/game/paths/partners';
import { hopsFrom } from '@/game/paths/places';
import { pathsOf, rankOpens } from '@/game/paths/ranks';
import { LINE_MIN_MARGIN, supplyLineBlocker, supplyLinePlans, type SupplyLinePlan } from '@/game/paths/supplyLines';
import { MARKET_GROUPS, isRouteGroup } from '@/game/selectors/market';
import { runBonuses } from '@/game/tree/traderRules';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import { npcCorpById, npcCorpLabel } from '@/game/systems/corporations/npcCorps';
import { useGameStore } from '@/stores/gameStore';
import { DetailSection, QuietNote, SelectField } from '@/ui/features/fleets/rosterParts';
import { FactRow, LockedPart, PathItem } from '@/ui/features/paths/pathParts';
import { fleetChoices, placeText, systemName, timeLeft } from '@/ui/features/paths/pathFormat';
import { usePaths } from '@/ui/features/paths/pathsContext';
import { ActionButton, GoodArt, CompareTable, Dropdown, Meter, NumberField, Segmented } from '@/ui/primitives';

const OFFERS_SHOWN = 6;

function Credit() {
  const { state, run } = usePaths();
  const take = useGameStore(s => s.takeLoan);
  const repay = useGameStore(s => s.repayLoan);
  const [wanted, setWanted] = useState<number | null>(null);
  const [hours, setHours] = useState(String(loanTerms(state)[1].hours));
  const terms = loanTerms(state);
  const most = maxLoans(state);
  const loans = pathsOf(state).loans ?? [];
  const left = creditLeft(state);
  const bank = state.resources.credits ?? 0;
  const amount = Math.min(left, wanted ?? Math.floor(left / 2));
  const term = terms.find(option => String(option.hours) === hours) ?? terms[0];
  const blocker = loans.length >= most ? `${most} loans at most` : loans.some(loan => loan.late) ? 'Pay the late loan first' : left < MIN_LOAN ? 'Not enough ships and stock' : amount < MIN_LOAN ? `At least ${formatCredits(MIN_LOAN)}` : null;
  return (
    <DetailSection title="Credit" trailing={`${formatCredits(left)} to borrow`}>
      {loans.map(loan => (
        <PathItem key={loan.id} tone={loan.late ? 'warn' : 'active'} title={`Loan of ${formatCredits(loan.amount)}`} detail={loan.late ? 'Late. Collected as soon as the marks are there.' : undefined} action={<ActionButton size="sm" tone="solid" disabled={bank < loan.owed} onClick={() => run(() => repay(loan.id), 'Paid back.')}>Pay back {formatCredits(loan.owed)}</ActionButton>}>
          <FactRow facts={[{ label: 'Owed', value: formatCredits(loan.owed) }, { label: 'Due in', value: timeLeft(state, loan.dueAt) }, { label: 'Fee if late', value: `${LATE_FEE * 100}%` }]} />
        </PathItem>
      ))}
      <PathItem
        title="Borrow"
        detail={`Due automatically from the bank. Up to ${most} loans at once.`}
        action={<ActionButton size="sm" tone="solid" disabled={!!blocker} onClick={() => run(() => take(amount, term.hours), 'Borrowed.')}>{blocker ?? `Borrow ${formatCredits(amount)}`}</ActionButton>}
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-ui text-ui-xs text-ink-muted">
          <span className="flex items-center gap-2">Amount<NumberField label="Amount to borrow" value={amount} min={0} step={1000} onCommit={setWanted} className="w-32" /></span>
          <span className="flex items-center gap-2">For<Segmented label="Loan term" value={hours} onChange={setHours} options={terms.map(option => ({ value: String(option.hours), label: `${option.hours} h` }))} /></span>
        </div>
        <CompareTable nextLabel="With loan" rows={[
          { label: 'Bank', format: 'isk', now: bank, next: bank + amount, better: 'higher' },
          { label: 'Owed', format: 'isk', now: loans.reduce((sum, loan) => sum + loan.owed, 0), next: loans.reduce((sum, loan) => sum + loan.owed, 0) + amount * (1 + term.fee), better: 'lower' },
          { label: 'Fee', format: 'isk', now: 0, next: amount * term.fee, better: 'lower' },
        ]} />
      </PathItem>
    </DetailSection>
  );
}

function Partners() {
  const { state, run } = usePaths();
  const add = useGameStore(s => s.addPartner);
  const drop = useGameStore(s => s.dropPartner);
  const deliver = useGameStore(s => s.deliverToPartner);
  const partners = partnersOf(state);
  const offers = partnerOffers(state);
  const rules = partnerRules(state);
  const full = partners.length >= rules.most;
  return (
    <DetailSection title="Trading partners" trailing={`${partners.length} of ${rules.most}`}>
      {partners.map(partner => {
        const left = Math.max(0, partner.unitsPerDay - partner.delivered);
        const units = Math.min(left, Math.floor(sellableUnits(state, partner.resourceId)));
        const home = npcCorpById(state.galaxy.seed, partner.corpId)?.homeId;
        return (
          <PathItem
            key={partner.corpId}
            tone={partnerPays(partner) ? 'active' : 'warn'}
            title={npcCorpLabel(state, partner.corpId)}
            detail={home ? `Routes that sell in ${systemName(state, home)} count too` : undefined}
            action={left === 0 ? <span className="font-ui text-ui-xs text-emerald-300">Delivered today</span> : <ActionButton size="sm" tone="solid" disabled={units <= 0} onClick={() => run(() => deliver(partner.corpId), 'Delivered.')}>{units > 0 ? `Deliver ${formatResourceAmount(units, 0)} from HQ` : 'Nothing in stock'}</ActionButton>}
          >
            <Meter value={partner.delivered / partner.unitsPerDay} size="md" showValue label="Delivered today" valueText={`${formatResourceAmount(partner.delivered, 0)} of ${formatResourceAmount(partner.unitsPerDay, 0)} ${goodLabel(partner.resourceId)}`} />
            <div className="flex flex-wrap items-end justify-between gap-3">
              <FactRow facts={[
                { label: 'Pays', value: `${formatCredits(partnerPays(partner) ? partner.payPerHour : 0)}/h`, tone: partnerPays(partner) ? 'text-emerald-300' : 'text-amber-200' },
                { label: 'Day ends in', value: timeLeft(state, partner.dayEndsAt) },
                { label: 'Days kept', value: partner.daysKept },
                partner.daysMissed > 0 && { label: 'Days missed', value: partner.daysMissed, tone: 'text-amber-200' },
              ]} />
              <ActionButton size="sm" tone="ghost" onClick={() => run(() => drop(partner.corpId), 'Partnership ended.')}>End</ActionButton>
            </div>
          </PathItem>
        );
      })}
      {offers.slice(0, OFFERS_SHOWN).map(offer => (
        <PathItem key={offer.corp.id} art={<GoodArt resourceId={offer.resourceId} size={52} />} title={offer.name} detail={placeText(state, offer.corp.homeId)} action={<ActionButton size="sm" tone="solid" disabled={full} onClick={() => run(() => add(offer.corp.id), 'Partnership started.')}>{full ? `${rules.most} at most` : 'Partner up'}</ActionButton>}>
          <FactRow facts={[
            { label: 'Pays', value: `${formatCredits(offer.payPerHour)}/h`, tone: 'text-emerald-300' },
            { label: 'Wants a day', value: `${formatResourceAmount(offer.unitsPerDay, 0)} ${goodLabel(offer.resourceId)}` },
            { label: 'Pays for the goods', value: formatCredits(Math.round(offer.unitsPerDay * (state.systems.market.prices[offer.resourceId] ?? 0) * rules.price)) },
            { label: 'In stock', value: formatResourceAmount(sellableUnits(state, offer.resourceId), 0) },
          ]} />
        </PathItem>
      ))}
      {partners.length + offers.length === 0 && <QuietNote>No identified corporations yet. Corporations shows how close each one is.</QuietNote>}
    </DetailSection>
  );
}

function SupplyLines() {
  const { state, run } = usePaths();
  const start = useGameStore(s => s.startSupplyLine);
  const choices = fleetChoices(state, id => supplyLineBlocker(state, id), id => `At ${systemName(state, state.systems.fleet.fleets[id].currentSystemId)}`);
  const [picked, setPicked] = useState<string | null>(null);
  const [checks, setChecks] = useState(0);
  const [plans, setPlans] = useState<SupplyLinePlan[] | null>(null);
  const fleet = choices.find(choice => choice.id === picked) ?? choices[0];
  const fleetId = fleet && !fleet.blocker ? fleet.id : null;
  useEffect(() => {
    setPlans(null);
    if (!fleetId) return;
    const timer = window.setTimeout(() => setPlans(supplyLinePlans(useGameStore.getState().state, fleetId)), 50);
    return () => window.clearTimeout(timer);
  }, [fleetId, checks]);
  return (
    <DetailSection title="Supply lines">
      <div className="flex flex-wrap items-center gap-2 font-ui text-ui-xs text-ink-muted">
        Fleet
        {fleet && <Dropdown label="Fleet for the supply line" value={fleet.id} options={choices.map(choice => ({ value: choice.id, label: choice.name, description: choice.blocker ?? choice.detail, disabled: !!choice.blocker }))} onChange={setPicked} />}
        {fleet?.blocker && <span className="text-amber-200">{fleet.blocker}</span>}
        {fleetId && <ActionButton size="sm" tone="ghost" onClick={() => setChecks(checks + 1)}>Check prices again</ActionButton>}
      </div>
      {fleetId && !plans && <QuietNote>Checking markets…</QuietNote>}
      {plans?.length === 0 && <QuietNote>No line clears {LINE_MIN_MARGIN * 100}% with this fleet right now.</QuietNote>}
      {fleetId && plans?.slice(0, OFFERS_SHOWN).map(plan => {
        const good = Object.keys(MANUFACTURING_RECIPES[plan.recipeId].outputs)[0];
        return (
          <PathItem key={plan.recipeId} art={<GoodArt resourceId={good} size={52} />} title={goodLabel(good)} detail={plan.legs.map(leg => leg.mode === 'export' ? `sells in ${systemName(state, leg.toSystemId)}` : `${goodLabel(leg.resourceId)} from ${systemName(state, leg.fromSystemId)}`).join(' · ')} action={<ActionButton size="sm" tone="solid" onClick={() => run(() => start(fleetId, plan.recipeId), 'The line is running.')}>Start line</ActionButton>}>
            <FactRow facts={[
              { label: 'Earns a round', value: formatCredits(Math.round(plan.profit)), tone: 'text-emerald-300' },
              { label: 'Inputs', value: formatCredits(Math.round(plan.cost)) },
              { label: 'Sells for', value: formatCredits(Math.round(plan.revenue)) },
              { label: 'Factory time', value: `${plan.factoryHours.toFixed(1)} h` },
            ]} />
          </PathItem>
        );
      })}
    </DetailSection>
  );
}

function legMargin(state: GameState, leg: RouteLeg, fleetId: string): number {
  const margin = getLocalPrice(state, leg.resourceId, leg.toSystemId) - getLocalPrice(state, leg.resourceId, leg.fromSystemId);
  return margin * leg.amountPerRun * (margin > 0 ? 1 + runBonuses(state, fleetId)(leg) : 1);
}

function roundJumps(seed: number, legs: readonly RouteLeg[]): number {
  return legs.reduce((sum, leg, index) => {
    const next = legs[(index + 1) % legs.length];
    return sum + (hopsFrom(seed, leg.fromSystemId).get(leg.toSystemId) ?? 0) + (hopsFrom(seed, leg.toSystemId).get(next.fromSystemId) ?? 0);
  }, 0);
}

function RouteStops({ route }: { route: TradeRoute }) {
  const { state, run } = usePaths();
  const save = useGameStore(s => s.setRouteLegs);
  const own: RouteLeg[] = route.legs ?? [{ fromSystemId: route.fromSystemId, toSystemId: route.toSystemId, resourceId: route.resourceId, amountPerRun: route.amountPerRun }];
  const [draft, setDraft] = useState<RouteLeg[] | null>(null);
  const legs = draft ?? own;
  const { prices } = state.systems.market;
  const goods = [...new Set(MARKET_GROUPS.filter(group => isRouteGroup(group.id)).flatMap(group => group.ids))].filter(id => (prices[id] ?? 0) > 0);
  const systems = Object.keys(state.galaxy.visitedSystems ?? {}).map(id => ({ value: id, label: systemName(state, id) })).sort((a, b) => a.label.localeCompare(b.label));
  const change = (index: number, next: Partial<RouteLeg>) => setDraft(legs.map((leg, at) => at === index ? { ...leg, ...next } : leg));
  const loaded = route.inTransit > 0;
  const wrong = legs.some(leg => leg.fromSystemId === leg.toSystemId || leg.amountPerRun < 1);
  const last = legs[legs.length - 1];
  return (
    <PathItem
      title={route.name}
      detail={state.systems.fleet.fleets[route.fleetId]?.name}
      action={draft ? <span className="flex gap-2"><ActionButton size="sm" tone="ghost" onClick={() => setDraft(null)}>Undo</ActionButton><ActionButton size="sm" tone="solid" disabled={loaded || wrong} title={loaded ? 'The fleet is loaded. Save after it sells' : wrong ? 'Each stop needs two different systems' : undefined} onClick={() => { if (run(() => save(route.id, legs), 'Stops saved.')) setDraft(null); }}>{loaded ? 'Loaded, wait' : 'Save stops'}</ActionButton></span> : undefined}
    >
      {legs.map((leg, index) => (
        <div key={index} className="flex flex-wrap items-center gap-2">
          <span className="w-4 font-num text-ui-xs text-ink-subtle">{index + 1}</span>
          <SelectField label="Good" value={leg.resourceId} options={goods.map(id => ({ value: id, label: goodLabel(id) }))} onChange={resourceId => change(index, { resourceId })} />
          <SelectField label="Buy at" value={leg.fromSystemId} options={systems} onChange={fromSystemId => change(index, { fromSystemId })} />
          <span className="font-ui text-ui-xs text-ink-subtle">to</span>
          <SelectField label="Sell at" value={leg.toSystemId} options={systems} onChange={toSystemId => change(index, { toSystemId })} />
          <NumberField label="Units" value={leg.amountPerRun} min={1} onCommit={amountPerRun => change(index, { amountPerRun })} className="w-24" />
          <span className={`font-num text-ui-xs ${legMargin(state, leg, route.fleetId) > 0 ? 'text-emerald-300' : 'text-amber-200'}`}>{formatCredits(Math.round(legMargin(state, leg, route.fleetId)))}</span>
          {legs.length > 1 && <ActionButton size="sm" tone="ghost" onClick={() => setDraft(legs.filter((_, at) => at !== index))}>Remove</ActionButton>}
        </div>
      ))}
      {draft && <CompareTable nextLabel="New stops" rows={[
        { label: 'Stops', format: 'count', now: own.length, next: legs.length, better: null },
        { label: 'Marks a round', format: 'isk', now: own.reduce((sum, leg) => sum + legMargin(state, leg, route.fleetId), 0), next: legs.reduce((sum, leg) => sum + legMargin(state, leg, route.fleetId), 0), better: 'higher' },
        { label: 'Jumps a round', format: 'count', now: roundJumps(state.galaxy.seed, own), next: roundJumps(state.galaxy.seed, legs), better: 'lower' },
      ]} />}
      {legs.length < partnerRules(state).legs && <ActionButton size="sm" tone="secondary" className="self-start" onClick={() => setDraft([...legs, { fromSystemId: last.toSystemId, toSystemId: legs[0].fromSystemId, resourceId: last.resourceId, amountPerRun: last.amountPerRun }])}>Add a stop</ActionButton>}
    </PathItem>
  );
}

/** <summary>Credit, trading partners, routes with several stops and supply lines.</summary> */
export function TradeTab() {
  const { state } = usePaths();
  const routes = (state.systems.fleet.tradeRoutes ?? []).filter(route => !route.contractId && !route.recipeId && (route.mode ?? 'trade') === 'trade');
  return (
    <>
      {creditOpen(state) && <Credit />}
      {rankOpens(state, 'partners') && <Partners />}
      {rankOpens(state, 'partners') && (
        <DetailSection title="Routes with several stops" trailing={`Up to ${partnerRules(state).legs} stops`}>
          {routes.length === 0 ? <QuietNote>No trade routes.</QuietNote> : routes.map(route => <RouteStops key={route.id} route={route} />)}
        </DetailSection>
      )}
      {pairOpen(state, 'supply-line') && <SupplyLines />}
      {(['credit', 'supply', 'partners'] as const).filter(unlock => !(unlock === 'credit' ? creditOpen(state) : unlock === 'supply' ? contractsOpen(state, unlock) : rankOpens(state, unlock))).map(unlock => <LockedPart key={unlock} unlock={unlock} />)}
    </>
  );
}
