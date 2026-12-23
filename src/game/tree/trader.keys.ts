import { define, either, pct, signed, type TreeNeed } from '@/game/tree/keyText';

const CREDIT: TreeNeed = { unlock: 'credit' };
const SUPPLY: TreeNeed = { unlock: 'supply' };
const PARTNERS: TreeNeed = { unlock: 'partners' };
const ESCORT: TreeNeed = { pair: 'escort' };
const FIRST: TreeNeed = { pair: 'first-market' };

const TOGETHER = 'What skills add to the profit of one run counts in full up to 50% together, and a fifth of anything beyond that.';

const profit = (which: string) => either(which, 'more profit', 'less profit');
const extra = (one: string, many: string, after = '') => (amount: number) => `${Math.abs(amount)} ${amount < 0 ? 'fewer' : 'more'} ${Math.abs(amount) === 1 ? one : many}${after}`;

/** <summary>What Trader skills can change, with the words that say exactly what an amount of it does. Other trees may use these too.</summary> */
export const TRADER_KEYS = define({
  runPay: { topic: 'Trade routes', note: TOGETHER, text: profit('Trade runs make') },
  runCut: { topic: 'Trade routes', text: amount => `Trade runs make ${pct(amount)} less profit`, price: true },
  runShort: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs between systems up to 30 light-years apart make') },
  runLong: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs between systems 35 light-years or more apart make') },
  runRisky: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs that start or end in Dim or Dark space make') },
  runHub: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs that sell at a hub market make') },
  runSmall: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs that buy or sell at a town or outpost market make') },
  runDear: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs of goods worth 50,000 mk or more each make') },
  runEvent: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs that help relieve a market event make') },
  runGuard: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs flown with a security wing make') },
  runMany: { topic: 'Trade routes', note: TOGETHER, text: amount => `Each trade route running beyond the first adds ${pct(amount)} to the profit of every run, up to 6 routes` },
  runFew: { topic: 'Trade routes', note: TOGETHER, text: profit('With no more than 2 trade routes running, runs make') },
  runSteady: { topic: 'Trade routes', note: TOGETHER, text: profit('Trade routes that have finished 50 runs make') },
  runFriend: { topic: 'Trade routes', note: TOGETHER, text: profit('Runs that sell in space of a faction with 100 or more standing toward you make') },
  runFame: { topic: 'Trade routes', note: TOGETHER, text: amount => `Each 100 standing with the faction that holds the space a run sells in adds ${pct(amount)} to its profit, up to 1,000 standing` },
  runLoan: { topic: 'Trade routes', note: TOGETHER, text: profit('While you owe the bank at least a quarter of what it would lend you in all, runs make'), needs: CREDIT },
  runSupply: { topic: 'Trade routes', note: TOGETHER, text: amount => `Each supply contract you have open adds ${pct(amount)} to the profit of every run, up to 6 contracts`, needs: SUPPLY },
  runPartner: { topic: 'Trade routes', note: TOGETHER, text: amount => `Each trading partner that pays you adds ${pct(amount)} to the profit of every run`, needs: PARTNERS },
  slots: { topic: 'Trade routes', text: extra('trade route at once', 'trade routes at once'), limit: 3 },
  restart: { topic: 'Trade routes', text: either('Trade routes paused for loss restart', 'sooner once their run looks healthy', 'later once their run looks healthy'), limit: 0.9 },
  insured: { topic: 'Trade routes', text: amount => `You get back ${pct(amount)} of what trade cargo taken by pirates had cost`, limit: 0.9 },
  stops: { topic: 'Trade routes', text: amount => `Trade routes can make ${extra('stop', 'stops')(amount)}`, limit: 4, needs: PARTNERS },
  convoyPay: { topic: 'Trade routes', text: either('NPC convoys pay your escorted routes', 'more', 'less'), needs: ESCORT },
  firstTime: { topic: 'Trade routes', text: either('Markets you chart first stay free of NPC traders', 'longer', 'less long'), needs: FIRST },

  depth: { topic: 'Markets', text: either('Every market makes, uses and stocks', 'more of every good', 'less of every good'), limit: 0.4 },
  depthSmall: { topic: 'Markets', text: either('Town and outpost markets make, use and stock', 'more of every good', 'less of every good'), limit: 0.5 },
  swing: { topic: 'Markets', text: amount => `Local prices can move ${pct(amount)} of the base price ${amount >= 0 ? 'farther from it' : 'less far from it'}`, limit: 0.3 },
  relief: { topic: 'Markets', text: either('Market events take', 'fewer units to relieve', 'more units to relieve'), limit: 0.6 },
  reliefPay: { topic: 'Markets', text: either('Relieving a market event pays', 'more', 'less') },
  reliefRep: { topic: 'Markets', text: either('Relieving a market event earns', 'more standing', 'less standing') },
  eventWatch: { topic: 'Markets', text: amount => `Market Intelligence and posts see market events ${amount} ${amount === 1 ? 'hour' : 'hours'} earlier` },
  npcAway: { topic: 'Markets', text: either('NPC traders you compete with leave a route', 'faster', 'slower') },
  npcBack: { topic: 'Markets', text: either('NPC traders you pushed out stay away', 'longer', 'less long') },
  courierFee: { topic: 'Markets', text: either('Couriers charge', 'less', 'more'), limit: 0.8 },
  sales: { topic: 'Markets', text: signed('Marks for goods sold by hand or from HQ stock'), modifiers: ['sell-price-bonus'] },
  postDepth: { topic: 'Markets', text: either('Your posts deepen their market', 'more', 'less') },
  postCost: { topic: 'Markets', text: either('Anchoring, upgrading and repairing posts costs', 'fewer marks', 'more marks'), limit: 0.6 },
  contact: { topic: 'Markets', text: either('You get to know NPC corporations', 'faster', 'slower') },

  loanFee: { topic: 'Loans, supply and partners', text: either('Loan fees are', 'lower', 'higher'), limit: 0.9, needs: CREDIT },
  loanShare: { topic: 'Loans, supply and partners', text: amount => `The bank lends ${pct(amount)} ${amount >= 0 ? 'more' : 'less'} of what your ships and stock are worth, counted from the usual 75%`, limit: 0.2, needs: CREDIT },
  loanMax: { topic: 'Loans, supply and partners', text: extra('loan at once', 'loans at once'), needs: CREDIT },
  creditSooner: { topic: 'Loans, supply and partners', text: () => 'The bank lends to you from Trader rank 1' },
  interest: { topic: 'Loans, supply and partners', text: amount => `The bank pays ${pct(amount)} interest a day on up to 20,000,000 mk of what you hold`, limit: 0.3 },
  supplyPay: { topic: 'Loans, supply and partners', text: either('Supply contracts pay', 'more', 'less'), needs: SUPPLY },
  supplySize: { topic: 'Loans, supply and partners', text: either('New supply contracts ask for', 'more goods', 'fewer goods'), needs: SUPPLY },
  supplyTime: { topic: 'Loans, supply and partners', text: either('New supply contracts give', 'more time', 'less time'), needs: SUPPLY },
  supplyFast: { topic: 'Loans, supply and partners', text: amount => `Supply contracts filled in the first half of their time pay ${pct(amount)} on top`, needs: SUPPLY },
  supplyOffers: { topic: 'Loans, supply and partners', text: extra('supply contract on offer near HQ', 'supply contracts on offer near HQ'), needs: SUPPLY },
  supplySooner: { topic: 'Loans, supply and partners', text: () => 'Supply contracts are offered to you from Trader rank 2' },
  contractMax: { topic: 'Loans, supply and partners', text: extra('contract at once', 'contracts at once') },
  influence: { topic: 'Loans, supply and partners', text: either('Work in a region earns', 'more influence', 'less influence') },
  partnerPay: { topic: 'Loans, supply and partners', text: either('Trading partners pay', 'more an hour', 'less an hour'), needs: PARTNERS },
  partnerQuota: { topic: 'Loans, supply and partners', text: either('Trading partners ask for', 'less each day', 'more each day'), limit: 0.8, needs: PARTNERS },
  partnerMax: { topic: 'Loans, supply and partners', text: extra('trading partner at once', 'trading partners at once'), needs: PARTNERS },
  partnerPatience: { topic: 'Loans, supply and partners', text: amount => `Trading partners wait ${amount} more ${amount === 1 ? 'day' : 'days'} without a full delivery before they leave`, needs: PARTNERS },
  partnerPrice: { topic: 'Loans, supply and partners', text: either('Trading partners pay', 'more for goods handed over from HQ stock', 'less for goods handed over from HQ stock'), needs: PARTNERS },
});
