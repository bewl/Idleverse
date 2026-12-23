import type { LicenceId } from '@/types/licence.types';
import type { ArtRef } from '@/ui/primitives';

/** <summary>The picture of what each licence opens.</summary> */
export const LICENCE_PICTURES: Readonly<Record<LicenceId, ArtRef>> = {
  'broker-seat': { place: 'station' },
  'trade-routes': { place: 'routes' },
  'market-forecasts': { place: 'forecast' },
  'corporation-intel': { place: 'intel' },
  posts: { good: 'pos-core' },
  factory: { place: 'factory' },
  refinery: { place: 'refinery' },
  electronics: { good: 'targeting-bus' },
  'blueprint-lab': { place: 'lab' },
  'tech-parts': { good: 'advanced-condenser-coil' },
  'rich-ores': { good: 'platonite' },
  'lowsec-ores': { good: 'hematite' },
  'nullsec-ores': { good: 'crokitite' },
  frigates: { hull: 'frigate' },
  haulers: { hull: 'hauler' },
  'mining-frigates': { hull: 'mining-frigate' },
  destroyers: { hull: 'destroyer' },
  cruisers: { hull: 'cruiser' },
  exhumers: { hull: 'exhumer' },
  patrol: { place: 'combat' },
  raid: { good: 'missile-launcher-i' },
  scanning: { good: 'survey-scanner-i' },
  'data-sites': { good: 'datacore-electronic' },
  'relic-sites': { good: 'datacore-starship' },
};
