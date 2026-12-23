import type { FocusId } from '@/game/focus/focus.config';
import type { PlaceId } from '@/ui/primitives';

/** <summary>The picture that stands for each focus.</summary> */
export const FOCUS_PLACE: Readonly<Record<FocusId, PlaceId>> = {
  mercenary: 'combat',
  explorer: 'explore',
  trader: 'routes',
  industrialist: 'factory',
};
