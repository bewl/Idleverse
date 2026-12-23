import type { FocusId } from '@/game/focus/focus.config';
import { FOCUS_PLACE } from '@/ui/features/founding/focusPlace';
import { PlaceArt } from '@/ui/primitives';

/** <summary>The picture of a focus at a given width. Decorative; its name belongs beside it.</summary> */
export function FocusIcon({ focus, width = 72, height = 46, className }: { focus: FocusId; width?: number; height?: number; className?: string }) {
  return <PlaceArt place={FOCUS_PLACE[focus]} width={width} height={height} className={className} />;
}
