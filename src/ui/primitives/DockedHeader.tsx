import type { ReactNode } from 'react';
import { useUiStore } from '@/stores/uiStore';
import { ActionButton, CloseIcon, IconButton } from '@/ui/primitives/ActionButton';

interface DockedHeaderProps {
  title: string;
  summary?: ReactNode;
  actions?: ReactNode;
}

/** <summary>Title bar for a docked panel: a large title, one summary line, optional extra actions, then Back (when there is history) and Close.</summary> */
export function DockedHeader({ title, summary, actions }: DockedHeaderProps) {
  const closeDock = useUiStore(s => s.closeDock);
  const goBack = useUiStore(s => s.goBack);
  const canGoBack = useUiStore(s => s.navigationHistory.length > 0);
  return (
    <header className="flex shrink-0 items-center gap-3 px-5 pb-3 pt-4">
      <div className="min-w-0 flex-1">
        <h1 className="font-ui text-ui-2xl font-semibold tracking-tight text-ink-strong">{title}</h1>
        {summary && <p className="truncate font-ui text-ui-sm text-ink-muted">{summary}</p>}
      </div>
      {actions}
      {canGoBack && <ActionButton size="sm" tone="ghost" onClick={goBack}>Back</ActionButton>}
      <IconButton label={`Close ${title}`} onClick={closeDock}>
        <CloseIcon />
      </IconButton>
    </header>
  );
}
