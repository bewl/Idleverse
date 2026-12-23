import { describe, expect, it } from 'vitest';
import { FOCUS_IDS } from '@/game/focus/focus.config';
import { foundCorporation } from '@/game/focus/founding';
import { afterHours, rankedCorp, withCruisers } from '@/game/paths/testing';
import { computeNetWorth } from '@/game/selectors/hq';
import { assetTotal } from '@/ui/features/hq/model/assets';
import { HqEnv } from '@/ui/features/hq/model/env';
import { labelOf, pageOf } from '@/ui/features/hq/model/nav';
import { windowOf } from '@/ui/features/hq/model/range';
import { findInHq } from '@/ui/features/hq/model/search';
import { crawlHq } from '@/ui/features/hq/model/testing';
import type { GameState } from '@/types/game.types';

const envOf = (state: GameState) => new HqEnv(state, windowOf(state, '24h', null, null));

describe('HQ pages', () => {
  it.each(FOCUS_IDS)('all open for a new %s', focus => {
    const { opened, problems } = crawlHq(foundCorporation({ name: 'Test', motto: '', focus }), '24h', 300);
    expect(problems).toEqual([]);
    expect(opened.length).toBeGreaterThan(35);
  });

  it.each(['1h', '7d', 'visit'] as const)('all open for a corporation at work, over %s', range => {
    const state = afterHours(withCruisers(rankedCorp('trader', { trader: 5, mercenary: 5, explorer: 5, industrialist: 5 }), 4), 2);
    expect(crawlHq(state, range, 300).problems).toEqual([]);
  });

  it('say so when something is gone', () => {
    const env = envOf(rankedCorp('trader', {}));
    expect(pageOf(env, ['fleets', 'fleet:gone']).sub).toContain('no longer there');
    expect(labelOf(env, ['fleets', 'fleet:gone'])).toBe('No longer there');
  });
});

describe('assets', () => {
  it.each(FOCUS_IDS)('add up to net worth with cash and loans for a %s', focus => {
    const env = envOf(afterHours(withCruisers(rankedCorp(focus, { [focus]: 4 }), 3), 3));
    expect(assetTotal(env) + env.worth.cash - env.worth.loans).toBeCloseTo(computeNetWorth(env.state), 0);
  });
});

describe('search', () => {
  it('finds fleets, sections and goods, exact names first', () => {
    const state = rankedCorp('trader', {});
    const env = envOf(state);
    const [fleet] = env.fleets;
    expect(findInHq(env, fleet.name)[0].go).toEqual(['fleets', `fleet:${fleet.id}`]);
    expect(findInHq(env, 'assets')[0].go).toEqual(['assets']);
    expect(findInHq(env, '  ')).toEqual([]);
    expect(findInHq(env, 'zzzz')).toEqual([]);
  });
});
