import type { PilotInstance } from '@/types/game.types';
import { COMMANDER_SKILL_DEFINITIONS } from '@/game/systems/fleet/commander.config';
import { getTotalFleetPayroll } from '@/game/systems/fleet/fleet.logic';
import { getPilotDisplayState, pilotTrainingEta } from '@/game/systems/fleet/pilot.logic';
import { PILOT_SKILLS } from '@/game/systems/fleet/pilotSkills.config';
import { LICENCES, LICENCE_GROUPS, LICENCE_IDS } from '@/game/licences/licences.config';
import { licencePrice, licenceStep } from '@/game/licences/licences.logic';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { conditionOf, shipName } from '@/ui/features/hq/model/fleets';
import { clock, full, percent, plain, span } from '@/ui/features/hq/model/format';
import { shipDoing } from '@/ui/features/hq/model/motion';
import { GO } from '@/ui/features/hq/model/paths';
import { fleetCell, gauge, isk, largest, link, none, num, sideBySide, sum, systemCell, table, tile, time, word } from '@/ui/features/hq/model/parts';
import { HQ_COLOR, type HqPage, type HqTable } from '@/ui/features/hq/model/types';

const NO_PILOTS = 'No pilots yet. Pilots are listed here once they are hired.';

/** <summary>A skill's name.</summary> */
export const skillName = (id: string): string => PILOT_SKILLS[id]?.name ?? COMMANDER_SKILL_DEFINITIONS[id]?.name ?? id;

/** <summary>What a pilot is training: the skill, the level it reaches, how far along it is and the time left; null when nothing is training.</summary> */
export function training(pilot: PilotInstance): { skillId: string; level: number; fraction: number; leftMs: number } | null {
  const { activeSkillId, activeProgress, levels } = pilot.skills;
  if (!activeSkillId || !PILOT_SKILLS[activeSkillId]) return null;
  const left = pilotTrainingEta(pilot.skills);
  return { skillId: activeSkillId, level: (levels[activeSkillId] ?? 0) + 1, fraction: left + activeProgress > 0 ? activeProgress / (left + activeProgress) : 1, leftMs: left * 1000 };
}

function pilotTable(env: HqEnv, pilots: readonly PilotInstance[]): HqTable {
  return table('pilots', 'Every pilot', ['Pilot', 'Ship', 'Fleet', 'Training now', 'Progress', 'Time left', 'Morale', 'Experience', 'Pay per day'], pilots.map(pilot => {
    const ship = pilot.assignedShipId ? env.ship(pilot.assignedShipId) : undefined;
    const now = training(pilot);
    return [
      link(pilot.name, GO.pilot(pilot.id)), ship ? link(shipName(env, ship), GO.ship(env, ship)) : none('No ship'), fleetCell(env, ship?.fleetId),
      now ? word(`${skillName(now.skillId)} ${now.level}`) : none('Nothing'), gauge(now?.fraction ?? null), time(now?.leftMs ?? null),
      gauge(pilot.morale / 100, pilot.morale >= 80 ? HQ_COLOR.good : pilot.morale >= 30 ? HQ_COLOR.plain : HQ_COLOR.warn), num(pilot.experience), pilot.payrollPerDay > 0 ? isk(pilot.payrollPerDay) : num(0, 'None', HQ_COLOR.soft),
    ];
  }), NO_PILOTS, { limit: 20 });
}

/** <summary>Every pilot.</summary> */
export function pilotsPage(env: HqEnv): HqPage {
  const { pilots } = env;
  const free = pilots.filter(pilot => !pilot.assignedShipId);
  const busy = pilots.filter(pilot => training(pilot));
  const pay = getTotalFleetPayroll(env.state);
  return {
    sub: 'Everyone who flies for you',
    tiles: [
      tile('Pilots', full(pilots.length), free.length ? `${free.length} without a ship` : 'all have a ship', free.length ? HQ_COLOR.warnText : undefined),
      tile('In training', `${busy.length} of ${pilots.length}`, undefined, undefined, ['training']),
      tile('Morale', pilots.length ? percent(sum(pilots, pilot => pilot.morale) / pilots.length / 100) : '–', 'average'),
      tile('Pay per day', plain(pay), `${plain(-(env.io.wages ?? 0))} in this period`, undefined, GO.source('wages')),
    ],
    charts: [sideBySide('pilot-experience', 'Experience', largest(pilots, pilot => pilot.experience).slice(0, 16).map(pilot => ({ label: pilot.name.split(' ')[0], value: pilot.experience, color: HQ_COLOR.plain, go: GO.pilot(pilot.id), note: 'experience' })), NO_PILOTS, full)],
    tables: [pilotTable(env, pilots)],
  };
}

/** <summary>What every pilot is learning.</summary> */
export function trainingPage(env: HqEnv): HqPage {
  const list = env.pilots.flatMap(pilot => { const now = training(pilot); return now ? [{ pilot, now }] : []; }).sort((a, b) => a.now.leftMs - b.now.leftMs);
  const skills = env.pilots.flatMap(pilot => Object.entries(pilot.skills.levels).filter(([, level]) => level > 0).map(([id, level]) => ({ pilot, id, level })));
  return {
    sub: 'What every pilot is learning',
    tiles: [
      tile('Pilots training', `${list.length} of ${env.pilots.length}`, undefined),
      tile('Next to finish', list[0] ? span(list[0].now.leftMs) : '–', list[0]?.pilot.name, undefined, list[0] && GO.pilot(list[0].pilot.id)),
      tile('Done within 12 hours', full(list.filter(entry => entry.now.leftMs <= 12 * 3_600_000).length)),
      tile('Highest skill', skills.length ? `Level ${Math.max(...skills.map(skill => skill.level))}` : '–'),
    ],
    charts: [sideBySide('training-left', 'Time left on the current skill', list.slice(0, 16).map(({ pilot, now }) => ({ label: pilot.name.split(' ')[0], value: now.leftMs, color: HQ_COLOR.plain, go: GO.pilot(pilot.id), note: `left on ${skillName(now.skillId)}` })), 'No pilot is training.', span)],
    tables: [
      table('training', 'Training now', ['Pilot', 'Skill', 'To level', 'Progress', 'Time left', 'Done'], list.map(({ pilot, now }) => [link(pilot.name, GO.pilot(pilot.id)), word(skillName(now.skillId)), num(now.level), gauge(now.fraction), time(now.leftMs), num(now.leftMs, clock(env.now + now.leftMs, env.now))]), 'No pilot is training. Pilots with nothing in their queue learn nothing.', { limit: 20 }),
      table('pilot-skills', 'Every skill of every pilot', ['Pilot', 'Skill', 'Level'], largest(skills, skill => skill.level).map(({ pilot, id, level }) => [link(pilot.name, GO.pilot(pilot.id)), word(skillName(id)), gauge(level / 5, HQ_COLOR.plain, `${level} of 5`)]), 'No pilot has finished a skill yet.', { limit: 12 }),
    ],
  };
}

/** <summary>The licences the corporation holds and what the rest cost.</summary> */
export function licencesPage(env: HqEnv): HqPage {
  const rows = LICENCE_IDS.map(id => ({ definition: LICENCES[id], held: licenceStep(env.state, id), steps: LICENCES[id].steps.length, price: licencePrice(env.state, id) }));
  const heldOf = (list: typeof rows) => sum(list, row => row.held);
  const stepsOf = (list: typeof rows) => sum(list, row => row.steps);
  const paid = sum(rows, row => sum(row.definition.steps.slice(0, row.held), step => step.price));
  const all = sum(rows, row => sum(row.definition.steps, step => step.price));
  const cheapest = rows.filter(row => row.price !== null).sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0];
  return {
    sub: 'What the corporation is allowed to do',
    links: [{ label: 'Open Licences', to: { panel: 'licences' } }],
    tiles: [
      tile('Steps held', `${heldOf(rows)} of ${stepsOf(rows)}`, `${percent(heldOf(rows) / stepsOf(rows))} of all`),
      tile('List price of those held', plain(paid), `of ${plain(all)} for all`),
      tile('Cheapest next', cheapest ? plain(cheapest.price ?? 0) : 'None', cheapest?.definition.name),
    ],
    charts: [sideBySide('licence-fields', 'Steps held by field', LICENCE_GROUPS.map(([group, label]) => {
      const list = rows.filter(row => row.definition.group === group);
      return { label, value: (heldOf(list) / stepsOf(list)) * 100, color: HQ_COLOR.plain, note: `${heldOf(list)} of ${stepsOf(list)} steps` };
    }), '', value => `${Math.round(value)}%`)],
    tables: [
      table('licences', 'Every licence', ['Licence', 'Field', 'Held', 'Next step opens', 'Price'], [...rows].sort((a, b) => b.held / b.steps - a.held / a.steps).map(row => [
        word(row.definition.name), word(LICENCE_GROUPS.find(([group]) => group === row.definition.group)?.[1] ?? '–'), gauge(row.held / row.steps, HQ_COLOR.plain, `${row.held} of ${row.steps}`),
        row.price === null ? none('Everything held') : word(row.definition.steps[row.held].opens), row.price === null ? none('–') : isk(row.price),
      ]), '', { limit: 25 }),
    ],
  };
}

/** <summary>One pilot.</summary> */
export function pilotPage(env: HqEnv, id: string): HqPage | null {
  const pilot = env.pilot(id);
  if (!pilot) return null;
  const ship = pilot.assignedShipId ? env.ship(pilot.assignedShipId) : undefined;
  const fleet = ship?.fleetId ? env.fleet(ship.fleetId) : undefined;
  const now = training(pilot);
  const known = Object.entries(pilot.skills.levels).filter(([, level]) => level > 0);
  const command = Object.entries(pilot.commandSkills?.levels ?? {}).filter(([, level]) => level > 0);
  const commands = env.fleets.filter(entry => entry.commanderId === id);
  return {
    sub: `${commands.length ? `Commander of ${commands.map(entry => entry.name).join(', ')}` : 'Pilot'}, hired ${clock(pilot.hiredAt, env.now)}`,
    tiles: [
      tile('Doing now', ship ? shipDoing(env, ship).short : getPilotDisplayState(pilot, env.state), ship ? `in ${env.place(ship.systemId)}` : undefined),
      tile('Ship', ship ? shipName(env, ship) : 'None', ship ? `${Math.round(conditionOf(ship))}% condition` : undefined, undefined, ship && GO.ship(env, ship)),
      tile('Fleet', fleet?.name ?? 'None', undefined, undefined, fleet && GO.fleet(fleet.id)),
      tile('Morale', percent(pilot.morale / 100)),
      tile('Experience', full(pilot.experience)),
      tile('Pay per day', pilot.payrollPerDay > 0 ? plain(pilot.payrollPerDay) : 'None'),
    ],
    tables: [
      table('pilot-now', 'Training', ['Skill', 'To level', 'Progress', 'Time left', 'State'], [
        ...(now ? [[word(skillName(now.skillId)), num(now.level), gauge(now.fraction), time(now.leftMs), word('Training now', HQ_COLOR.activeText)]] : []),
        ...pilot.skills.queue.filter(entry => entry.skillId !== now?.skillId || entry.targetLevel !== now?.level).map(entry => [word(skillName(entry.skillId)), num(entry.targetLevel), gauge(0), time(null), word('Waiting')]),
      ], 'This pilot is learning nothing.'),
      table('pilot-known', 'Skills', ['Skill', 'Level'], largest(known, ([, level]) => level).map(([skill, level]) => [word(skillName(skill)), gauge(level / 5, HQ_COLOR.plain, `${level} of 5`)]), 'No finished skills yet.'),
      ...(command.length ? [table('pilot-command', 'Command skills', ['Skill', 'Level'], command.map(([skill, level]) => [word(skillName(skill)), gauge(level / 5, HQ_COLOR.plain, `${level} of 5`)]), '')] : []),
      table('pilot-career', 'So far', ['What', 'Total'], [
        [word('Ore mined'), num(pilot.stats.oreMinedTotal)], [word('Fights won'), num(pilot.stats.combatKills)], [word('Systems visited'), num(pilot.stats.systemsVisited)],
      ], ''),
      ...(ship ? [table('pilot-ship', 'Ship', ['Ship', 'Where', 'Fleet', 'Worth'], [[link(shipName(env, ship), GO.ship(env, ship)), systemCell(env, ship.systemId), fleetCell(env, ship.fleetId, 'No fleet'), isk(env.shipWorth(ship))]], '')] : []),
    ],
  };
}
