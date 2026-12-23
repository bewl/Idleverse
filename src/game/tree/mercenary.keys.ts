import { always, define, either, isk, pct, signed, trim, type TreeNeed } from '@/game/tree/keyText';

const LEADERS: TreeNeed = { unlock: 'leaders' };
const GUARDING: TreeNeed = { unlock: 'protection' };
const HOLDS: TreeNeed = { unlock: 'strongholds' };
const ESCORT: TreeNeed = { pair: 'escort' };

function margin(amount: number): string {
  const over = 15 - amount * 100;
  return over >= 0 ? `Patrols, hunts, escorts and belt guards fight pirates when ${trim(over)}% stronger, instead of 15%` : `Patrols, hunts, escorts and belt guards take on pirates even when up to ${trim(-over)}% weaker themselves, instead of only when 15% stronger`;
}

/** <summary>What only Mercenary skills can change, with the words that say exactly what an amount of it does.</summary> */
export const MERCENARY_KEYS = define({
  bounty: { topic: 'Patrols and leaders', text: either('Pirate groups pay', 'more bounty', 'less bounty') },
  bountyStrong: { topic: 'Patrols and leaders', text: either('Pirate groups of strength 100 or more pay', 'more bounty', 'less bounty') },
  bountyHome: { topic: 'Patrols and leaders', text: either('Pirate groups up to 5 jumps from HQ pay', 'more bounty', 'less bounty') },
  bountyNull: { topic: 'Patrols and leaders', text: either('Pirate groups in Dark space pay', 'more bounty', 'less bounty') },
  bountySmall: { topic: 'Patrols and leaders', text: either('Fleets of up to 3 ships earn', 'more bounty from patrols and hunts', 'less bounty from patrols and hunts'), limit: 0.35 },
  bountyHurt: { topic: 'Patrols and leaders', text: either('Fleets with 20% hull damage or worse earn', 'more bounty from patrols and hunts', 'less bounty from patrols and hunts'), limit: 0.35 },
  bountyUnderdog: { topic: 'Patrols and leaders', text: either('Pirates stronger than the fleet that beats them on a patrol or hunt pay', 'more bounty', 'less bounty'), limit: 0.45 },
  bountyStreak: { topic: 'Patrols and leaders', text: amount => `Each patrol fight or hunt a fleet wins in a row adds ${pct(amount)} to the bounty of the next, up to 20 fights` },
  bountyAmbush: { topic: 'Fights', text: either('Pirates your escorts and belt guards beat pay', 'more bounty', 'less bounty') },
  regroup: { topic: 'Patrols and leaders', text: either('Patrols regroup', 'faster after a fight', 'slower after a fight'), limit: 0.4 },
  regroupSmall: { topic: 'Patrols and leaders', text: either('Patrols of up to 3 ships regroup', 'faster after a fight', 'slower after a fight'), limit: 0.3 },
  regroupHome: { topic: 'Patrols and leaders', text: either('Patrols regroup', 'faster up to 5 jumps from HQ', 'slower up to 5 jumps from HQ'), limit: 0.3 },
  chase: { topic: 'Patrols and leaders', text: amount => `${pct(amount)} chance that a patrol needs no regrouping after a fight it wins`, limit: 0.2 },
  respawn: { topic: 'Patrols and leaders', text: either('Beaten pirate groups are replaced', 'sooner', 'later'), limit: 0.6 },
  moreGroups: { topic: 'Patrols and leaders', text: amount => `${amount} more pirate ${amount === 1 ? 'group lives' : 'groups live'} in every Dim and Dark system` },
  patrolReach: { topic: 'Patrols and leaders', text: amount => `Patrols look for their next fight up to ${5 + amount} jumps away instead of 5`, limit: 3 },
  speedPatrol: { topic: 'Travel and repair', text: either('Fleets on patrol fly', 'faster', 'slower') },

  leaderBounty: { topic: 'Patrols and leaders', text: either('Named leaders pay', 'more bounty', 'less bounty'), limit: 1, needs: LEADERS },
  leaderCount: { topic: 'Patrols and leaders', text: amount => `${amount} more named ${amount === 1 ? 'leader roams' : 'leaders roam'} each region`, needs: LEADERS },
  leaderWeak: { topic: 'Patrols and leaders', text: either('Named leaders are', 'weaker, for the same bounty', 'stronger, for the same bounty'), limit: 0.5, needs: LEADERS },
  leaderLoot: { topic: 'Patrols and leaders', text: either('Named leaders carry', 'more goods', 'fewer goods'), needs: LEADERS },
  leaderMorphite: { topic: 'Patrols and leaders', text: amount => `Every named leader also carries ${trim(amount)} Shiftglass`, needs: LEADERS },
  speedHunt: { topic: 'Travel and repair', text: either('Fleets hunting a named leader fly', 'faster', 'slower'), needs: LEADERS },
  renown: { topic: 'Patrols and leaders', text: amount => `Each named leader beaten in the last 24 hours, up to 5, adds ${pct(amount)} to what pirate groups pay`, needs: LEADERS },

  guardPay: { topic: 'Protection and strongholds', text: either('New protection contracts pay', 'more', 'less'), needs: GUARDING },
  guardBonus: { topic: 'Protection and strongholds', text: amount => `Finishing a protection contract pays ${trim(3 + amount)} hours’ pay on top instead of 3`, needs: GUARDING },
  guardShort: { topic: 'Protection and strongholds', text: amount => `New protection contracts take ${pct(amount)} fewer hours for the same pay in all`, limit: 0.5, needs: GUARDING },
  guardRating: { topic: 'Protection and strongholds', text: either('New protection contracts ask for', 'less combat rating', 'more combat rating'), limit: 0.6, needs: GUARDING },
  guardOffers: { topic: 'Protection and strongholds', text: amount => `${amount} more protection ${amount === 1 ? 'contract' : 'contracts'} on offer at a time in each area`, needs: GUARDING },
  bountyGuard: { topic: 'Protection and strongholds', text: either('Fleets on a protection contract earn', 'more bounty from the pirates they beat there', 'less bounty from the pirates they beat there'), needs: GUARDING },
  escortPay: { topic: 'Protection and strongholds', text: either('Convoys you escort pay', 'more', 'less'), needs: ESCORT },

  holdPay: { topic: 'Protection and strongholds', text: either('Strongholds pay', 'more marks for each stage and for taking them', 'fewer marks for each stage and for taking them'), needs: HOLDS },
  holdLoot: { topic: 'Protection and strongholds', text: either('Taken strongholds give', 'more Shiftglass and research cores', 'less Shiftglass and fewer research cores'), needs: HOLDS },
  holdAgain: { topic: 'Protection and strongholds', text: always('A stronghold you take is rebuilt 48 hours later and can be taken again, until it leaves the region'), needs: HOLDS },
  siege: { topic: 'Protection and strongholds', text: either('Fleets do', 'more damage to strongholds each round', 'less damage to strongholds each round'), needs: HOLDS },
  siegeHull: { topic: 'Protection and strongholds', text: either('Assaults do', 'less hull damage to your fleets', 'more hull damage to your fleets'), limit: 0.6, needs: HOLDS },
  siegeSpoils: { topic: 'Protection and strongholds', text: amount => `Damage done to a stronghold pays ${isk(amount)} a point`, needs: HOLDS },
  siegeRest: { topic: 'Protection and strongholds', text: amount => `Fleets pull back from an assault at ${trim(50 + amount)}% hull damage instead of 50%`, limit: 25, needs: HOLDS },
  siegeRepair: { topic: 'Travel and repair', text: either('Fleets that pulled back from an assault repair', 'faster', 'slower'), needs: HOLDS },

  dare: { topic: 'Fights', text: margin, limit: 0.3 },
  fightDamage: { topic: 'Fights', text: either('Patrols, hunts, raids and ambushes do', 'less hull damage to your ships', 'more hull damage to your ships'), limit: 0.75 },
  ratingDamaged: { topic: 'Fights', text: either('Hull damage weakens your ships', 'less', 'more'), limit: 1 },
  ratingHurt: { topic: 'Fights', text: signed('combat strength for fleets with 20% hull damage or worse') },
  ratingSmall: { topic: 'Fights', text: signed('combat strength for fleets of up to 3 ships') },
  ratingSolo: { topic: 'Fights', text: signed('combat strength for a fleet of one ship') },
  ratingMany: { topic: 'Fights', text: signed('combat strength for fleets of more than 3 ships') },
  scars: { topic: 'Travel and repair', text: always('Your ships never repair below 25% hull damage'), price: true },

  spoils: { topic: 'Fights', text: either('Beaten pirate groups and leaders drop goods', 'more often', 'less often') },
  spoilsSize: { topic: 'Fights', text: either('Beaten pirate groups and leaders drop', 'more goods at a time', 'fewer goods at a time') },
  noSpoils: { topic: 'Fights', text: always('Beaten pirate groups and leaders drop no goods, Shiftglass or hulls'), price: true },
  fightMorphite: { topic: 'Fights', text: amount => `${pct(amount)} chance that a beaten pirate group or leader leaves 1 Shiftglass`, limit: 0.5 },
  prize: { topic: 'Fights', text: amount => `${pct(amount)} chance that a beaten pirate group or leader leaves a Frigate hull to fly or sell`, limit: 0.5 },
  fence: { topic: 'Markets', text: either('Everything you sell at stations brings', 'more', 'less') },
});
