import { useUiStore } from '@/stores/uiStore';
import { Segmented } from '@/ui/primitives';

/** <summary>The switch between the two Earn panels, Market and Corporations.</summary> */
export function EarnTabs({ active }: { active: 'market' | 'corporations' }) {
  const navigate = useUiStore(s => s.navigate);
  return (
    <div className="shrink-0 px-5 pb-3">
      <Segmented
        mode="tabs"
        label="Earn sections"
        options={[{ value: 'market', label: 'Market' }, { value: 'corporations', label: 'Corporations' }]}
        value={active}
        onChange={navigate}
      />
    </div>
  );
}
