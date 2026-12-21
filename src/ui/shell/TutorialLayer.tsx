import { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { TutorialOverlay } from '@/ui/components/TutorialOverlay';
import {
  TUTORIAL_STEP_ORDER,
  getTutorialProgressSummary,
  getTutorialStepDefinition,
  getTutorialStepPresentation,
  isTutorialActive,
} from '@/game/progression/tutorialSequence';

interface CutoutRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

interface AnchorRect {
  id: string;
  rect: CutoutRect;
}

interface DimSegment {
  top: number;
  left: number;
  width: number;
  height: number;
}

const NO_IDS: string[] = [];
const ANCHOR_PADDING = 12;

function sameRects(left: AnchorRect[], right: AnchorRect[]): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  return left.every((entry, index) => {
    const other = right[index];
    return entry.id === other.id
      && entry.rect.top === other.rect.top
      && entry.rect.left === other.rect.left
      && entry.rect.right === other.rect.right
      && entry.rect.bottom === other.rect.bottom;
  });
}

function mergeIntervals(intervals: Array<{ left: number; right: number }>) {
  const sorted = [...intervals].sort((a, b) => a.left - b.left);
  const merged: Array<{ left: number; right: number }> = [];
  for (const interval of sorted) {
    const current = merged[merged.length - 1];
    if (current && interval.left <= current.right) current.right = Math.max(current.right, interval.right);
    else merged.push({ ...interval });
  }
  return merged;
}

/** <summary>Splits the viewport into dimmed rectangles that leave a hole over each highlighted target.</summary> */
function buildDimSegments(viewportWidth: number, viewportHeight: number, rects: CutoutRect[]): DimSegment[] {
  if (rects.length === 0) return [{ top: 0, left: 0, width: viewportWidth, height: viewportHeight }];
  const boundaries = Array.from(new Set([0, viewportHeight, ...rects.flatMap(rect => [rect.top, rect.bottom])])).sort((a, b) => a - b);
  const segments: DimSegment[] = [];
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const top = boundaries[index];
    const height = boundaries[index + 1] - top;
    if (height <= 0) continue;
    const holes = mergeIntervals(rects.filter(rect => rect.top < top + height && rect.bottom > top).map(rect => ({ left: rect.left, right: rect.right })));
    let cursor = 0;
    for (const hole of holes) {
      if (hole.left > cursor) segments.push({ top, left: cursor, width: hole.left - cursor, height });
      cursor = Math.max(cursor, hole.right);
    }
    if (cursor < viewportWidth) segments.push({ top, left: cursor, width: viewportWidth - cursor, height });
  }
  return segments;
}

function measure(ids: string[]): AnchorRect[] {
  const result: AnchorRect[] = [];
  for (const id of ids) {
    const node = document.querySelector<HTMLElement>(`[data-tutorial-anchor="${id}"]`);
    if (!node) continue;
    const rect = node.getBoundingClientRect();
    result.push({
      id,
      rect: {
        top: Math.max(0, rect.top - ANCHOR_PADDING),
        left: Math.max(0, rect.left - ANCHOR_PADDING),
        right: Math.min(window.innerWidth, rect.right + ANCHOR_PADDING),
        bottom: Math.min(window.innerHeight, rect.bottom + ANCHOR_PADDING),
      },
    });
  }
  return result;
}

/** <summary>The guided tour: dims everything except the current step's targets and shows the step card. Renders nothing while the tour is off, skipped or finished.</summary> */
export function TutorialLayer() {
  const state = useGameStore(s => s.state);
  const completeTutorialStep = useGameStore(s => s.completeTutorialStep);
  const skipTutorial = useGameStore(s => s.skipTutorial);
  const overlayOpen = useUiStore(s => s.tutorialOverlayOpen);
  const openOverlay = useUiStore(s => s.openTutorialOverlay);
  const closeOverlay = useUiStore(s => s.closeTutorialOverlay);
  const activePanel = useUiStore(s => s.activePanel);
  const scenePanel = useUiStore(s => s.scenePanel);
  const navigate = useUiStore(s => s.navigate);
  const setPanelState = useUiStore(s => s.setPanelState);
  const [visibleRects, setVisibleRects] = useState<AnchorRect[]>([]);
  const [allowedRects, setAllowedRects] = useState<AnchorRect[]>([]);

  const active = isTutorialActive(state.tutorial);
  const step = active ? getTutorialStepDefinition(state, state.tutorial.currentStepId) : null;
  const presentation = step ? getTutorialStepPresentation(state, step.id) : null;
  const shown = active && overlayOpen && !!step;
  const spotlightIds = presentation?.spotlightIds ?? NO_IDS;
  const allowedIds = presentation?.allowedInteractionIds ?? NO_IDS;
  const spotlightKey = spotlightIds.join('|');
  const allowedKey = allowedIds.join('|');
  const anchorId = presentation?.anchorId ?? null;

  useEffect(() => {
    if (active && !overlayOpen) openOverlay();
  }, [active, overlayOpen, openOverlay]);

  useEffect(() => {
    if (!shown || !anchorId) return;
    const frame = window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-tutorial-anchor="${anchorId}"]`)?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [shown, anchorId, activePanel, scenePanel]);

  useEffect(() => {
    const visibleIds = Array.from(new Set([...spotlightKey.split('|'), ...allowedKey.split('|')])).filter(Boolean);
    const allowed = allowedKey.split('|').filter(Boolean);
    if (!shown || visibleIds.length === 0) {
      setVisibleRects(current => (current.length === 0 ? current : []));
      setAllowedRects(current => (current.length === 0 ? current : []));
      return;
    }
    let frame = 0;
    const update = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const nextVisible = measure(visibleIds);
        const nextAllowed = nextVisible.length === 0 ? [] : measure(allowed);
        setVisibleRects(current => (sameRects(current, nextVisible) ? current : nextVisible));
        setAllowedRects(current => (sameRects(current, nextAllowed) ? current : nextAllowed));
      });
    };
    update();
    const interval = window.setInterval(update, 500);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(interval);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [shown, spotlightKey, allowedKey, activePanel, scenePanel]);

  const dimSegments = useMemo(
    () => buildDimSegments(window.innerWidth, window.innerHeight, visibleRects.map(entry => entry.rect)),
    [visibleRects],
  );

  const desktopSide = useMemo<'left' | 'right'>(() => {
    if (visibleRects.length === 0) return 'right';
    const centre = visibleRects.reduce((sum, entry) => sum + (entry.rect.left + entry.rect.right) / 2, 0) / visibleRects.length;
    return centre >= window.innerWidth * 0.55 ? 'left' : 'right';
  }, [visibleRects]);

  if (!shown || !step) return null;

  const summary = getTutorialProgressSummary(state);
  const stepIndex = TUTORIAL_STEP_ORDER.indexOf(step.id) + 1;
  const focus = step.focusTarget;

  const openTarget = () => {
    if (step.panelId === 'skills' && focus?.entityType === 'skill') setPanelState('skills', { selectedSkillId: focus.entityId });
    if (step.panelId === 'fleet') setPanelState('fleet', { expandedId: focus?.entityType === 'fleet' ? focus.entityId : null });
    if (step.panelId === 'starmap') {
      setPanelState('starmap', {
        selectedId: focus?.entityType === 'system' ? focus.entityId : null,
        rightTab: focus?.panelSection === 'route' ? 'route' : 'intel',
      });
    }
    if (step.panelId === 'system') {
      setPanelState('system', {
        viewingSystemId: focus?.entityType === 'system' ? focus.entityId : undefined,
        selectedBodyId: focus?.parentEntityId ?? null,
      });
    }
    const alreadyThere = activePanel === step.panelId || scenePanel === step.panelId;
    if (!alreadyThere || focus) {
      navigate(step.panelId, focus
        ? { entityType: focus.entityType, entityId: focus.entityId, panelSection: focus.panelSection, parentEntityId: focus.parentEntityId }
        : undefined);
    }
    if (step.completionMode === 'acknowledge' && (alreadyThere || spotlightIds.length === 0)) completeTutorialStep(step.id);
  };

  return (
    <>
      {visibleRects.length > 0 ? (
        <>
          {dimSegments.map((segment, index) => (
            <div
              key={`tutorial-dim-${index}`}
              className="pointer-events-auto fixed z-[71] bg-surface-950/50"
              style={{ top: segment.top, left: segment.left, width: segment.width, height: segment.height }}
              aria-hidden="true"
            />
          ))}
          {visibleRects
            .filter(entry => !allowedRects.some(allowed => allowed.id === entry.id))
            .map(entry => (
              <div
                key={`tutorial-visible-${entry.id}`}
                className="pointer-events-none fixed z-[71] rounded-2xl ring-1 ring-cyan-300/30"
                style={{
                  top: entry.rect.top,
                  left: entry.rect.left,
                  width: Math.max(0, entry.rect.right - entry.rect.left),
                  height: Math.max(0, entry.rect.bottom - entry.rect.top),
                }}
                aria-hidden="true"
              />
            ))}
          {allowedRects.map(entry => (
            <div
              key={`tutorial-allowed-${entry.id}`}
              className="pointer-events-none fixed z-[71] rounded-2xl ring-2 ring-cyan-300/60"
              style={{
                top: entry.rect.top,
                left: entry.rect.left,
                width: Math.max(0, entry.rect.right - entry.rect.left),
                height: Math.max(0, entry.rect.bottom - entry.rect.top),
              }}
              aria-hidden="true"
            />
          ))}
        </>
      ) : (
        <div className="pointer-events-auto fixed inset-0 z-[71] bg-surface-950/50" aria-hidden="true" />
      )}
      <TutorialOverlay
        eyebrow={step.eyebrow}
        title={step.title}
        description={step.description}
        helperText={presentation?.helperText ?? 'Follow the highlighted target.'}
        lockMessage={presentation?.lockMessage ?? 'The rest of the game is locked until this step is done.'}
        metrics={presentation?.metrics ?? []}
        checklist={presentation?.checklist ?? []}
        progress={presentation?.progress ?? null}
        uiTerms={presentation?.uiTerms ?? []}
        icon={step.icon}
        stepIndex={stepIndex}
        stepCount={summary.totalCount}
        actionLabel={step.actionLabel}
        completionMode={step.completionMode}
        desktopSide={desktopSide}
        onAction={openTarget}
        onSkip={() => {
          skipTutorial();
          closeOverlay();
        }}
      />
    </>
  );
}
