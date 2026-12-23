import type { SystemSecurity } from '@/types/galaxy.types';

/** <summary>The currency's short form, written after an amount.</summary> */
export const MONEY_UNIT = 'mk';

/** <summary>What the currency is called in a heading or a label.</summary> */
export const MONEY_NAME = 'Marks';

/** <summary>What each level of security is called on its own, by how much of the beacons' light reaches it.</summary> */
export const SPACE_NAME: Readonly<Record<SystemSecurity, string>> = { highsec: 'Lit space', lowsec: 'Dim space', nullsec: 'Dark space' };

/** <summary>The one-word form of each level of security, for narrow places.</summary> */
export const SPACE_SHORT: Readonly<Record<SystemSecurity, string>> = { highsec: 'Lit', lowsec: 'Dim', nullsec: 'Dark' };

/** <summary>What each kind of module slot is called.</summary> */
export const SLOT_NAME = { high: 'Mount', mid: 'System', low: 'Frame' } as const;
