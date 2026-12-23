import { useState } from 'react';
import type { StarSystem } from '@/types/galaxy.types';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import {
  LENS_METRICS,
  LENS_QUESTIONS,
  describeFilter,
  lensNeedsGood,
  lensNeedsVisit,
  lensUsesJumps,
  type LensEvaluation,
  type LensFilter,
  type LensMetricId,
  type MapLens,
} from '@/game/selectors/mapLens';
import { LENS_RAMPS, SECURITY_NAMES, formatLensValue, lensColor, sameLens, type LensView } from '@/ui/scene/galaxy/lensView';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { ActionButton, Dropdown, IconButton, NumberField, SectionLabel, cx, type DropdownOption } from '@/ui/primitives';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { MetricIcon, NoLensIcon, QuestionsIcon, SavedIcon, VisitBadge } from '@/ui/scene/galaxy/LensIcons';

const METRIC_ORDER: LensMetricId[] = ['price', 'stock', 'role', 'marketSize', 'npcTraffic', 'events', 'jumps', 'belts', 'faction', 'security', 'danger'];
const VISIT_HINT_BELOW = 40;
const FACTION_IDS = Object.keys(FACTION_DEFINITIONS) as Array<keyof typeof FACTION_DEFINITIONS>;

/** <summary>Where jumps are measured from, as offered in the origin picker.</summary> */
export interface LensOriginOption {
  value: string;
  label: string;
}

function Legend({ metric, domain }: { metric: LensMetricId; domain: LensEvaluation['domain'] }) {
  const def = LENS_METRICS[metric];
  if (def.scale === 'category') {
    const names = metric === 'security' ? SECURITY_NAMES : FACTION_IDS.map(id => FACTION_DEFINITIONS[id].name);
    return (
      <div className="flex flex-wrap gap-x-3 gap-y-1 px-4">
        {names.map((name, index) => (
          <span key={name} className="flex items-center gap-1.5 font-ui text-ui-2xs text-ink-muted">
            <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: LENS_RAMPS[metric][index] }} />
            {name}
          </span>
        ))}
      </div>
    );
  }
  if (!domain) return null;
  const stops = [0, 0.25, 0.5, 0.75, 1].map(t => lensColor(metric, domain[0] + (domain[2] - domain[0]) * t, domain));
  const ends = metric === 'price' ? ['Cheap', 'Pricey']
    : metric === 'stock' ? ['Short', 'Overstocked']
    : metric === 'role' ? ['Uses', 'Makes']
    : metric === 'jumps' ? ['Near', 'Far']
    : metric === 'events' ? ['Short', 'Flooded']
    : [formatLensValue(metric, domain[0]), formatLensValue(metric, domain[2])];
  return (
    <div className="px-4">
      <div aria-hidden className="h-1.5 rounded-full" style={{ background: `linear-gradient(90deg, ${stops.join(', ')})` }} />
      <div className="mt-1 flex justify-between font-ui text-ui-2xs text-ink-subtle">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </div>
  );
}

function FilterRow({ filter, onChange, onRemove }: { filter: LensFilter; onChange: (next: LensFilter) => void; onRemove: () => void }) {
  const def = LENS_METRICS[filter.metric];
  const bound = filter.max !== undefined ? 'max' : filter.min !== undefined ? 'min' : null;
  const editable = def.inputScale !== undefined && bound !== null;
  const shown = editable ? Math.round((filter[bound] ?? 0) * def.inputScale!) : 0;
  const words = filter.metric === 'jumps' ? ['Within', 'jumps']
    : filter.metric === 'price' ? [bound === 'max' ? 'Price at most' : 'Price at least', '% of base']
    : [bound === 'max' ? 'Stock at most' : 'Stock at least', '% of normal'];
  return (
    <li className="flex items-center gap-2 rounded-lg border border-surface-600/70 bg-surface-900/60 px-2.5 py-1.5">
      {editable ? (
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 font-ui text-ui-xs text-ink">
          {words[0]}
          <NumberField
            label={describeFilter(filter)}
            value={shown}
            min={0}
            onCommit={next => onChange({ ...filter, [bound]: next / def.inputScale! })}
            className="!h-7 !w-16 text-right"
          />
          {words[1]}
        </span>
      ) : (
        <span className="min-w-0 flex-1 truncate font-ui text-ui-xs text-ink">{describeFilter(filter)}</span>
      )}
      <IconButton label={`Remove ${describeFilter(filter)}`} onClick={onRemove}>×</IconButton>
    </li>
  );
}

/**
 * <summary>The lens panel beside the 3D map: pick a view, choose what colours the stars, and stack questions that pick out systems. It only filters: picking a result shows the system on the map, and orders are given from the system's card.</summary>
 * <param name="onFocus">Selects a system and flies the camera to it.</param>
 * <param name="onPreview">Shows a lens on the map while the player hovers a choice, and null when the hover ends.</param>
 */
export function LensPanel({
  lens,
  onLensChange,
  views,
  onSaveView,
  onDeleteView,
  goods,
  basePrices,
  evaluation,
  systemById,
  originId,
  originOptions,
  onOriginChange,
  selectedId,
  onFocus,
  visitedCount,
  onPreview,
  onClose,
  className,
}: {
  lens: MapLens;
  onLensChange: (next: MapLens) => void;
  views: LensView[];
  onSaveView: (name: string) => void;
  onDeleteView: (id: string) => void;
  goods: string[];
  basePrices: Record<string, number>;
  evaluation: LensEvaluation;
  systemById: Map<string, StarSystem>;
  originId: string;
  originOptions: LensOriginOption[];
  onOriginChange: (id: string) => void;
  selectedId: string | null;
  onFocus: (systemId: string) => void;
  visitedCount: number;
  onPreview?: (lens: MapLens | null) => void;
  onClose?: () => void;
  className?: string;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const activeView = views.find(view => sameLens(view.lens, lens));
  const viewOptions: DropdownOption[] = [
    ...(activeView ? [] : [{ value: 'custom', label: 'Custom view', description: 'Your current colour and questions.', icon: <QuestionsIcon /> }]),
    ...views.map(view => viewOption(view)),
  ];
  const needsGood = lensNeedsGood(lens);
  const usedQuestions = new Set(lens.filters.map(filter => questionIdOf(filter)));
  const questionOptions: DropdownOption[] = LENS_QUESTIONS.filter(question => !usedQuestions.has(question.id)).map(question => {
    const def = LENS_METRICS[question.filter.metric];
    return {
      value: question.id,
      label: question.label,
      description: question.description,
      icon: <MetricIcon metric={question.filter.metric} />,
      trailing: def.needsVisit ? <VisitBadge /> : undefined,
      group: def.group,
    };
  });
  const metricOptions: DropdownOption[] = [
    { value: '', label: 'Nothing', description: 'Leave the stars their own colours.', icon: <NoLensIcon /> },
    ...METRIC_ORDER.map(id => {
      const def = LENS_METRICS[id];
      return { value: id, label: def.label, description: def.description, icon: <MetricIcon metric={id} />, trailing: def.needsVisit ? <VisitBadge /> : undefined, group: def.group };
    }),
  ];
  const goodOptions: DropdownOption[] = goods.map(id => ({
    value: id,
    label: resourceName(id),
    trailing: basePrices[id] ? <span className="font-num text-ui-2xs text-ink-subtle">{formatCredits(basePrices[id])}</span> : undefined,
  }));
  const viewLens = (id: string | null): MapLens | null => {
    const view = id ? views.find(candidate => candidate.id === id) : undefined;
    return view ? { ...view.lens, good: view.saved && view.lens.good ? view.lens.good : lens.good || view.lens.good } : null;
  };
  const questionLens = (id: string | null): MapLens | null => {
    const question = id ? LENS_QUESTIONS.find(candidate => candidate.id === id) : undefined;
    return question ? { ...lens, filters: [...lens.filters, { ...question.filter, id: `${question.id}-preview` }] } : null;
  };
  const count = evaluation.matches?.size ?? null;
  const metric = lens.colorBy;
  const goodPrice = basePrices[lens.good] ?? 0;
  const needsVisits = lensNeedsVisit(lens);

  const pickView = (id: string) => {
    const next = viewLens(id);
    if (next) onLensChange(next);
  };

  const addQuestion = (id: string) => {
    const question = LENS_QUESTIONS.find(candidate => candidate.id === id);
    if (!question) return;
    onLensChange({ ...lens, filters: [...lens.filters, { ...question.filter, id: `${question.id}-${Date.now().toString(36)}` }] });
  };

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSaveView(trimmed);
    setName('');
    setNaming(false);
  };

  return (
    <div className={cx('flex min-h-0 flex-col', className)}>
      <div className="flex items-center gap-2 px-4 pb-1 pt-3">
        <h2 className="font-ui text-ui-base font-semibold text-ink-strong">Lens</h2>
        <span className="ml-auto font-num text-ui-2xs text-ink-subtle">
          {count === null ? (metric ? 'Colouring all systems' : 'Off') : `${count} ${count === 1 ? 'system matches' : 'systems match'}`}
        </span>
        {onClose && <IconButton label="Close lens panel" onClick={onClose}>×</IconButton>}
      </div>

      <div className="flex items-center gap-2 px-4 pt-1">
        <Dropdown
          label="Saved and built-in views"
          value={activeView?.id ?? 'custom'}
          options={viewOptions}
          onChange={pickView}
          onHighlight={id => onPreview?.(id === 'custom' ? lens : viewLens(id))}
          menuWidth={300}
          className="flex-1"
        />
        {activeView?.saved ? (
          <ActionButton size="sm" tone="ghost" onClick={() => onDeleteView(activeView.id)}>Delete</ActionButton>
        ) : (
          <ActionButton size="sm" aria-expanded={naming} onClick={() => setNaming(open => !open)} disabled={!metric && lens.filters.length === 0}>Save</ActionButton>
        )}
      </div>
      {naming && (
        <form className="flex items-center gap-2 px-4 pt-2" onSubmit={event => { event.preventDefault(); save(); }}>
          <input
            autoFocus
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="Name this view"
            aria-label="View name"
            maxLength={40}
            className="h-8 min-w-0 flex-1 rounded-lg border border-surface-600 bg-surface-900 px-2.5 font-ui text-ui-xs text-ink placeholder:text-ink-subtle focus:border-cyan-400/60 focus:outline-none"
          />
          <ActionButton size="sm" tone="primary" type="submit" disabled={!name.trim()}>Keep</ActionButton>
        </form>
      )}

      <SectionLabel trailing={<span className="flex items-center gap-1"><VisitBadge size={12} />visited systems only</span>}>Colour stars by</SectionLabel>
      <div className="flex flex-wrap items-center gap-2 px-4">
        <Dropdown
          label="Colour stars by"
          value={metric ?? ''}
          options={metricOptions}
          onChange={value => onLensChange({ ...lens, colorBy: value ? value as LensMetricId : null })}
          onHighlight={value => onPreview?.(value === null ? null : { ...lens, colorBy: value ? value as LensMetricId : null })}
          menuWidth={300}
          className="flex-1"
        />
        {needsGood && (
          <Dropdown
            label="Good"
            value={lens.good}
            options={goodOptions}
            onChange={good => onLensChange({ ...lens, good })}
            onHighlight={good => onPreview?.(good === null ? null : { ...lens, good })}
            menuWidth={240}
            className="flex-1"
          />
        )}
        {metric === 'npcTraffic' && (
          <Dropdown
            label="NPC routes for"
            value={lens.npcGood ?? ''}
            options={[{ value: '', label: 'All goods' }, ...goodOptions]}
            onChange={npcGood => onLensChange({ ...lens, npcGood })}
            onHighlight={npcGood => onPreview?.(npcGood === null ? null : { ...lens, npcGood })}
            menuWidth={240}
            className="flex-1"
          />
        )}
      </div>
      {metric && <div className="pt-2"><Legend metric={metric} domain={evaluation.domain} /></div>}
      {needsVisits && visitedCount < VISIT_HINT_BELOW && (
        <p className="mx-4 mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 font-ui text-ui-2xs text-amber-100">
          This view uses readings that show only for systems you have visited ({visitedCount} so far). Grey stars are unknown. Send a fleet out to fill the map in.
        </p>
      )}

      <SectionLabel trailing={lens.filters.length > 1 ? 'all must hold' : undefined}>Questions</SectionLabel>
      <div className="px-4">
        {lens.filters.length > 0 && (
          <ul className="mb-2 flex flex-col gap-1.5">
            {lens.filters.map((filter, index) => (
              <FilterRow
                key={filter.id}
                filter={filter}
                onChange={next => onLensChange({ ...lens, filters: lens.filters.map((item, i) => (i === index ? next : item)) })}
                onRemove={() => onLensChange({ ...lens, filters: lens.filters.filter((_, i) => i !== index) })}
              />
            ))}
          </ul>
        )}
        {questionOptions.length > 0 && (
          <Dropdown
            label="Add a question"
            value=""
            placeholder="Add a question…"
            options={questionOptions}
            onChange={addQuestion}
            onHighlight={id => onPreview?.(questionLens(id))}
            menuWidth={320}
            className="w-full"
          />
        )}
        {lensUsesJumps(lens) && (
          <div className="mt-2 flex items-center gap-2 font-ui text-ui-2xs text-ink-subtle">
            Jumps from
            <Dropdown label="Measure jumps from" value={originId} options={originOptions} onChange={onOriginChange} className="flex-1" />
          </div>
        )}
      </div>

      <SectionLabel trailing={evaluation.results.length > 0 ? `top ${evaluation.results.length}` : undefined}>
        {count === null ? 'Best by colour' : 'Matches'}
      </SectionLabel>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {evaluation.results.length === 0 ? (
          <p className="px-2 font-ui text-ui-xs text-ink-subtle">
            {metric || lens.filters.length > 0
              ? 'No system answers every question. Loosen one, or visit more systems to read their markets.'
              : 'Colour the stars or add a question to find systems worth a visit.'}
          </p>
        ) : (
          <ul className="flex flex-col">
            {evaluation.results.map(result => {
              const system = systemById.get(result.systemId);
              if (!system) return null;
              const selected = result.systemId === selectedId;
              const shownMetric = metric ?? lens.filters[0]?.metric ?? 'jumps';
              const shownValue = metric ? result.value : shownMetric === 'jumps' ? result.jumps : null;
              return (
                <li key={result.systemId} className={cx('group flex items-center gap-2 rounded-lg px-2 py-1.5', selected ? 'bg-cyan-500/10' : 'hover:bg-surface-700/60')}>
                  <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: metric ? lensColor(metric, result.value, evaluation.domain) : '#e2e8f0' }} />
                  <button type="button" onClick={() => onFocus(result.systemId)} className="min-w-0 flex-1 text-left">
                    <span className={cx('block truncate font-ui text-ui-sm font-medium', selected ? 'text-amber-300' : 'text-ink-strong')}>{system.name}</span>
                    <span className="block truncate font-ui text-ui-2xs text-ink-subtle">
                      {[
                        shownValue !== null ? formatLensValue(shownMetric, shownValue, goodPrice) : null,
                        result.jumps !== null && shownMetric !== 'jumps' ? formatLensValue('jumps', result.jumps) : null,
                      ].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function viewOption(view: LensView): DropdownOption {
  const metric = view.lens.colorBy;
  const asks = view.lens.filters.length > 0;
  return {
    value: view.id,
    label: view.name,
    description: view.description ?? (asks ? view.lens.filters.map(describeFilter).join(', ') : metric ? LENS_METRICS[metric].description : 'Plain map, no colouring.'),
    icon: view.saved ? <SavedIcon /> : asks ? <QuestionsIcon /> : metric ? <MetricIcon metric={metric} /> : <NoLensIcon />,
    trailing: lensNeedsVisit(view.lens) ? <VisitBadge /> : undefined,
    group: view.saved ? 'Your views' : asks ? 'Ready-made questions' : metric ? LENS_METRICS[metric].group : undefined,
  };
}

function questionIdOf(filter: LensFilter): string {
  return filter.id.split('-')[0];
}
