/** <summary>The parts of a dropdown option that keyboard movement and typeahead read.</summary> */
export interface NavOption {
  label: string;
  disabled?: boolean;
  group?: string;
}

/**
 * <summary>The next enabled option from a starting index, moving by step. Stops at the ends of the list rather than wrapping.</summary>
 * <returns>The index found, or the starting index when nothing enabled lies that way.</returns>
 */
export function stepEnabled(options: readonly NavOption[], from: number, step: number): number {
  const direction = step < 0 ? -1 : 1;
  let remaining = Math.abs(step);
  let found = from;
  for (let index = from + direction; index >= 0 && index < options.length; index += direction) {
    if (options[index].disabled) continue;
    found = index;
    remaining -= 1;
    if (remaining === 0) break;
  }
  return found;
}

/** <summary>The first enabled option, or -1 when every option is disabled.</summary> */
export function firstEnabled(options: readonly NavOption[]): number {
  return options.findIndex(option => !option.disabled);
}

/** <summary>The last enabled option, or -1 when every option is disabled.</summary> */
export function lastEnabled(options: readonly NavOption[]): number {
  for (let index = options.length - 1; index >= 0; index--) {
    if (!options[index].disabled) return index;
  }
  return -1;
}

/**
 * <summary>The enabled option whose label starts with the typed text, searching forward from just after the current option and wrapping. Typing one letter repeatedly cycles through the options that start with it.</summary>
 * <returns>The matching index, or -1 when no label matches.</returns>
 */
export function typeaheadMatch(options: readonly NavOption[], query: string, from: number): number {
  const needle = query.toLocaleLowerCase();
  if (!needle) return -1;
  const repeated = needle.length > 1 && [...needle].every(char => char === needle[0]);
  const search = repeated ? needle[0] : needle;
  const start = repeated || needle.length === 1 ? from + 1 : from;
  for (let offset = 0; offset < options.length; offset++) {
    const index = (Math.max(0, start) + offset) % options.length;
    const option = options[index];
    if (!option.disabled && option.label.toLocaleLowerCase().startsWith(search)) return index;
  }
  return -1;
}

/**
 * <summary>Splits options into runs that share a group heading, keeping their order. Options without a group form runs with no heading.</summary>
 * <returns>Each run's heading and the indexes of its options.</returns>
 */
export function groupRuns(options: readonly NavOption[]): Array<{ group: string | undefined; indexes: number[] }> {
  const runs: Array<{ group: string | undefined; indexes: number[] }> = [];
  options.forEach((option, index) => {
    const last = runs[runs.length - 1];
    if (last && last.group === option.group) last.indexes.push(index);
    else runs.push({ group: option.group, indexes: [index] });
  });
  return runs;
}

/**
 * <summary>Where a menu should open beside its trigger: below when there is room, otherwise on the side with more space, kept inside the window.</summary>
 * <param name="trigger">The trigger's box in window coordinates.</param>
 * <param name="viewport">The window's width and height.</param>
 * <param name="menuWidth">The width the menu wants.</param>
 * <param name="preferredHeight">The height the menu would like before it scrolls.</param>
 * <returns>The menu's left edge, its top or bottom edge, its width and the most height it may take.</returns>
 */
export function placeMenu(
  trigger: { left: number; top: number; bottom: number; width: number },
  viewport: { width: number; height: number },
  menuWidth: number,
  preferredHeight: number,
): { left: number; top?: number; bottom?: number; width: number; maxHeight: number } {
  const margin = 8;
  const gap = 4;
  const width = Math.min(Math.max(menuWidth, trigger.width), viewport.width - margin * 2);
  const left = Math.min(Math.max(margin, trigger.left), viewport.width - width - margin);
  const below = viewport.height - trigger.bottom - gap - margin;
  const above = trigger.top - gap - margin;
  if (below >= Math.min(preferredHeight, 240) || below >= above) {
    return { left, top: trigger.bottom + gap, width, maxHeight: Math.max(120, Math.min(preferredHeight, below)) };
  }
  return { left, bottom: viewport.height - trigger.top + gap, width, maxHeight: Math.max(120, Math.min(preferredHeight, above)) };
}
