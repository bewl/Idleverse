import { describe, expect, it } from 'vitest';
import { ROOMY_MAP_WIDTH, mapPanelLayout } from '@/ui/scene/galaxy/mapPanelLayout';

describe('map panel layout', () => {
  it('shows both panels at full width when they fit', () => {
    const layout = mapPanelLayout(ROOMY_MAP_WIDTH, false, true);
    expect(layout).toMatchObject({ lensWidth: 320, movesLeft: 344, movesWidth: 320, tight: false });
  });

  it('keeps the lens at full width and folds Next moves one pixel below that', () => {
    const layout = mapPanelLayout(ROOMY_MAP_WIDTH - 1, false, true);
    expect(layout).toMatchObject({ lensWidth: 320, movesWidth: 319, tight: true });
  });

  it('puts the folded bar under the lens when nothing useful is left beside it', () => {
    const layout = mapPanelLayout(400, false, true);
    expect(layout).toMatchObject({ lensWidth: 320, lensBottom: 60, movesLeft: 12, movesWidth: 320, tight: true });
  });

  it('is never tight with the lens closed', () => {
    expect(mapPanelLayout(400, false, false)).toMatchObject({ movesLeft: 12, movesWidth: 320, tight: false });
  });

  it('keeps every panel clear of the inspector', () => {
    for (const width of [620, 850, 1000, 1214, 1600]) {
      const inspectorLeft = width - Math.min(384, width * 0.45) - 12;
      const layout = mapPanelLayout(width, true, true);
      expect(12 + layout.lensWidth).toBeLessThanOrEqual(inspectorLeft);
      expect(layout.movesLeft + layout.movesWidth).toBeLessThanOrEqual(inspectorLeft);
      expect(layout.movesLeft + layout.jobBarWidth).toBeLessThanOrEqual(inspectorLeft);
    }
  });
});
