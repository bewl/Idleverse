import type { SystemSecurity, StarSystem } from '@/types/galaxy.types';
import type { Status } from '@/ui/primitives';

export const SECURITY_LABEL: Record<SystemSecurity, string> = {
  highsec: 'High-sec',
  lowsec: 'Low-sec',
  nullsec: 'Null-sec',
};

export const SECURITY_STATUS: Record<SystemSecurity, Status> = {
  highsec: 'done',
  lowsec: 'pending',
  nullsec: 'danger',
};

export function systemIndexFromId(systemId: string): number {
  const match = systemId.match(/(\d+)$/);
  return match ? Number(match[1]) : 0;
}

export interface SystemBelt {
  beltId: string;
  bodyId: string;
  bodyName: string;
  richness: number;
}

export function listSystemBelts(system: StarSystem): SystemBelt[] {
  return system.bodies.flatMap(body => body.beltIds.map(beltId => ({
    beltId,
    bodyId: body.id,
    bodyName: body.name,
    richness: body.richness[beltId] ?? 1,
  })));
}
