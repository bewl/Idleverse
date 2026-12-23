import { afterEach, beforeEach, vi } from 'vitest';

/** <summary>The moment every test starts at, so that leaders, markets and days do not depend on when the tests run.</summary> */
const TEST_START = Date.UTC(2026, 0, 15, 9, 0, 0);

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: TEST_START }); });
afterEach(() => { vi.useRealTimers(); });
