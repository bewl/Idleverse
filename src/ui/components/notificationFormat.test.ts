import { describe, expect, it } from 'vitest';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { notificationPlace } from '@/ui/components/notificationFormat';
import type { NotificationEntry } from '@/types/game.types';

const entry: NotificationEntry = { id: 'n', category: 'exploration', kind: 'update', severity: 'info', title: '', body: '', createdAt: 0, readAt: null, archivedAt: null, sourceSystem: 'exploration', sourceKey: 'k' };

describe('notificationPlace', () => {
  it('names the system a message points at, and nothing for other messages', () => {
    const system = generateGalaxy(1)[12];
    expect(notificationPlace({ ...entry, focusTarget: { panelId: 'system', entityType: 'system', entityId: system.id } }, 1)).toBe(system.name);
    expect(notificationPlace(entry, 1)).toBeNull();
  });
});
