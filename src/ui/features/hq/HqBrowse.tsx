import { useHqGo } from '@/ui/features/hq/hqGo';
import type { BrowseGroup } from '@/ui/features/hq/model/nav';
import { hqArt } from '@/ui/features/hq/hqArt';
import { ArtPicture, cx, type ArtRef } from '@/ui/primitives';

const INDENT = ['pl-2.5', 'pl-7', 'pl-11'] as const;

function RowPicture({ art }: { art: ArtRef | null }) {
  return art && <ArtPicture art={art} width={34} height={26} className="-my-0.5" />;
}

/** <summary>The list beside a section: everything in it that can be opened, with the open branch unfolded.</summary> */
export function HqBrowse({ groups }: { groups: readonly BrowseGroup[] }) {
  const open = useHqGo();
  return (
    <nav aria-label="In this section" className="flex flex-col gap-4 rounded-2xl border border-slate-400/10 bg-[#0a1322] px-2.5 py-4">
      {groups.map(group => (
        <div key={group.title} className="flex flex-col gap-0.5">
          <h2 className="px-2.5 pb-1 font-ui text-ui-xs text-ink-subtle">{group.title}</h2>
          {group.rows.length === 0 && <p className="px-2.5 font-ui text-ui-sm text-ink-subtle">None yet</p>}
          {group.rows.map(row => (
            <button
              key={row.id} type="button" aria-current={row.on ? 'page' : undefined} onClick={() => open(row.go)}
              className={cx('flex min-h-[32px] w-full items-center gap-2 rounded-lg py-1.5 pr-2.5 text-left font-ui hover:bg-surface-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400', INDENT[row.depth], row.on && 'bg-surface-600 hover:bg-surface-600')}
            >
              {row.dot && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.dot }} aria-hidden="true" />}
              <RowPicture art={hqArt(row.go)} />
              <span className={cx('min-w-0 flex-1 truncate text-ui-sm', row.depth === 0 || row.on ? 'font-medium text-ink-strong' : 'text-ink-muted')}>{row.label}</span>
              {row.value && <span className="max-w-[50%] shrink-0 truncate text-ui-xs text-ink-subtle">{row.value}</span>}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}
