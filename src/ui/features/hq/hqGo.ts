import { createContext, useContext } from 'react';
import { useUiStore } from '@/stores/uiStore';
import type { HqLink, HqPath } from '@/ui/features/hq/model/types';

/** <summary>Opens a page of HQ. Pages opened from a page keep it in their path, so the steps back stay visible.</summary> */
export type HqGo = (path: HqPath) => void;

/** <summary>How anything inside HQ opens another page of it.</summary> */
export const HqGoContext = createContext<HqGo>(() => undefined);

/** <summary>Opens pages of HQ.</summary> */
export function useHqGo(): HqGo {
  return useContext(HqGoContext);
}

/** <summary>Follows a link to another HQ page or to a panel outside HQ.</summary> */
export function followLink(link: HqLink, go: HqGo): void {
  if (link.go) return go(link.go);
  if (!link.to) return;
  const { panel, entity, id } = link.to;
  useUiStore.getState().navigate(panel, entity && id ? { entityType: entity, entityId: id } : undefined);
}
