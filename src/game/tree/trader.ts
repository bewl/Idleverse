import type { TreeContent } from '@/game/tree/content.types';

/** <summary>The Trader tree's skills, region by region.</summary> */
export const TRADER_TREE: TreeContent = {
  name: 'Trader',
  color: '#ffc04d',
  regions: [
    {
      name: 'Short Hops',
      travel: ['Milk Run', { runPay: 0.017 }],
      clusters: [
        {
          name: 'Round the block',
          steps: [['Regulars', { runShort: 0.035 }], ['Loose Change', { runPay: 0.017 }]],
          notables: [['Corner Shop', { runShort: 0.1 }], ['Back by Noon', { haul: 0.1, runShort: 0.04 }], ['Same Again', { runSteady: 0.12 }]],
        },
        {
          name: 'A crowded board',
          steps: [['Another Hauler', { runMany: 0.005 }], ['Small Margins', { runPay: 0.017 }], ['Quick Reload', { haul: 0.025 }]],
          notables: [['One More Route', { slots: 1 }], ['Busy Lanes', { runMany: 0.03 }], ['Short List', { runShort: 0.1 }]],
          cornerstone: ['Hundred Errands', { slots: 2, runCut: 0.4 }],
        },
        {
          name: 'Quick turns',
          steps: [['Tail Wind', { haul: 0.025 }], ['Spring Step', { align: 0.025 }], ['Empty Handed', { speedEmpty: 0.035 }]],
          notables: [['Engines Running', { haul: 0.1, align: 0.08, runShort: 0.06 }]],
        },
        {
          name: 'Never stuck',
          steps: [['Second Choice', { restart: 0.1 }], ['Thin Slice', { runPay: 0.017 }], ['Fill the Gaps', { hold: 0.025 }]],
          notables: [['Back in Line', { restart: 0.5, runPay: 0.05 }]],
        },
        {
          name: 'Home streets',
          steps: [['Next Door', { runShort: 0.025 }], ['Doorstep', { align: 0.02 }], ['Known Corners', { runSteady: 0.025 }], ['Light Traffic', { haul: 0.02 }]],
          notables: [['Neighbours', { runShort: 0.1 }], ['Every Hour', { runSteady: 0.06, align: 0.08 }]],
          cornerstone: ['Never Far', { runShort: 0.3, runLong: -0.6 }],
        },
        {
          name: 'In circles',
          steps: [['Carousel', { runMany: 0.005 }], ['No Dead Legs', { speedEmpty: 0.025 }], ['Extra Crates', { hold: 0.025 }], ['Pocket Money', { runPay: 0.017 }]],
          notables: [['Ring Route', { stops: 2, runPay: 0.04 }], ['Many Baskets', { runMany: 0.03 }]],
          cornerstone: ['Spinning Plates', { runMany: 0.08, runCut: 0.15 }],
        },
      ],
    },
    {
      name: 'Danger Money',
      travel: ['Open Road', { runLong: 0.025 }],
      clusters: [
        {
          name: 'Far markets',
          steps: [['Far Buyers', { runLong: 0.035 }], ['Tight Straps', { cargoLoss: 0.04, runLong: 0.015 }], ['Fuel Money', { runPay: 0.017 }], ['Wide Berth', { ambush: 0.045 }], ['Roomy Hull', { hold: 0.025 }]],
          notables: [['Worth the Trip', { runLong: 0.1 }], ['Hazard Rate', { runRisky: 0.12, runLong: 0.04 }], ['Written Off', { insured: 0.3, runLong: 0.07 }], ['Overnight Freight', { haul: 0.08, runLong: 0.06 }], ['Precious Few', { runFew: 0.12 }]],
          cornerstone: ['One Big Score', { runFew: 0.7, depth: -0.1 }],
        },
        {
          name: 'Past the line',
          steps: [['Border Prices', { runRisky: 0.045 }], ['Night Crossing', { speedNull: 0.035 }]],
          notables: [['No Questions', { runRisky: 0.15, ambush: 0.1 }]],
          cornerstone: ['Nothing Ventured', { runRisky: 0.45, cargoLoss: -0.5 }],
        },
        {
          name: 'Good company',
          steps: [['Riding Along', { runGuard: 0.035 }], ['Loud Company', { convoyPay: 0.07 }], ['Miles', { runLong: 0.035 }]],
          notables: [['Safe Hands', { runGuard: 0.12, runLong: 0.05 }], ['Follow the Lights', { convoyPay: 0.4, runLong: 0.05 }]],
        },
        {
          name: 'Paid either way',
          steps: [['Small Print', { insured: 0.07 }], ['Shared Risk', { runPay: 0.017 }], ['Padlock', { cargoLoss: 0.04, runLong: 0.015 }]],
          notables: [['Full Cover', { insured: 0.35, runLong: 0.1 }]],
        },
        {
          name: 'Few and heavy',
          steps: [['Heavy Load', { hold: 0.035 }], ['Fat Margin', { runFew: 0.025 }], ['Steady Burn', { haul: 0.025 }], ['Far Price', { runLong: 0.025 }]],
          notables: [['Two Is Plenty', { runFew: 0.12 }], ['Overloaded', { hold: 0.25, haul: -0.05 }], ['Distant Shelves', { runLong: 0.1 }], ['Straight Line', { haul: 0.12 }]],
        },
        {
          name: 'Where nobody goes',
          steps: [['Quiet Lanes', { ambush: 0.035 }], ['Frontier Price', { runRisky: 0.035 }], ['Fresh Tracks', { firstTime: 0.085 }], ['Patched Hull', { repairFly: 0.07 }]],
          notables: [['First Through', { firstTime: 0.5, chartNear: 1 }], ['Running the Gap', { speedNull: 0.12, ambush: 0.08 }], ['Frontier Stores', { runRisky: 0.1, runLong: 0.04 }], ['Hidden Hold', { cargoLoss: 0.25 }], ['Last Station', { runLong: 0.08 }]],
        },
      ],
    },
    {
      name: 'Trading Floor',
      travel: ['Price Board', { depth: 0.01 }],
      clusters: [
        {
          name: 'Loud and early',
          steps: [['Keen Price', { runPay: 0.012 }], ['Deep Shelves', { depth: 0.012 }], ['Loud Voice', { sales: 0.01 }]],
          notables: [['Bulk Buyer', { depth: 0.08 }], ['Hub Rates', { runHub: 0.1 }]],
          cornerstone: ['Cornered Market', { depth: 0.25, runCut: 0.08 }],
        },
        {
          name: 'Ahead of the news',
          steps: [['Early Word', { eventWatch: 1 }], ['Shortage Rates', { runEvent: 0.03 }]],
          notables: [['First on the Scene', { runEvent: 0.25, eventWatch: 6 }], ['Emergency Stock', { relief: 0.25, reliefPay: 0.5 }]],
        },
        {
          name: 'Small towns',
          steps: [['Side Street', { depthSmall: 0.015 }], ['Local Taste', { runSmall: 0.015 }], ['Town Crier', { reliefPay: 0.04 }]],
          notables: [['Country Stores', { depthSmall: 0.12 }], ['Small Counters', { runSmall: 0.1 }]],
        },
        {
          name: 'Elbow room',
          steps: [['Sharp Elbows', { npcAway: 0.05 }], ['Stall Space', { depth: 0.01 }], ['Undercut', { npcBack: 0.05 }]],
          notables: [['Crowd Them Out', { npcAway: 0.4, npcBack: 0.5, runPay: 0.06 }]],
        },
        {
          name: 'Own counters',
          steps: [['Shop Front', { postDepth: 0.04 }], ['Cheap Lease', { postCost: 0.02 }], ['Haggler', { sales: 0.012 }], ['Messenger Rates', { courierFee: 0.03 }]],
          notables: [['House Brand', { postDepth: 0.5, postCost: 0.15, runPay: 0.03 }], ['Door to Door', { courierFee: 0.4, sales: 0.05 }]],
          cornerstone: ['Off the Main Street', { depthSmall: 0.4, runHub: -0.3 }],
        },
        {
          name: 'Wild prices',
          steps: [['Price Swing', { swing: 0.01 }], ['Hot Goods', { runEvent: 0.025 }], ['Gut Feeling', { runPay: 0.01 }], ['Full Stalls', { depth: 0.01 }]],
          notables: [['Boom and Bust', { swing: 0.08, depth: 0.04 }], ['Crowd Pleaser', { depth: 0.07 }]],
          cornerstone: ['Crisis Trade', { runEvent: 0.6, runCut: 0.1 }],
        },
      ],
    },
    {
      name: 'On Time',
      travel: ['Punctual', { runPay: 0.01 }],
      clusters: [
        {
          name: 'Promises kept',
          steps: [['Regular Orders', { runSteady: 0.02 }], ['Handshake', { supplyPay: 0.015 }], ['Timetable', { haul: 0.015 }], ['Kept Promise', { supplyFast: 0.015 }], ['Route Book', { runPay: 0.01 }], ['Extra Hour', { supplyTime: 0.03 }]],
          notables: [['Standing Order', { runSteady: 0.1 }], ['Signed and Sealed', { supplyPay: 0.1, runPay: 0.03 }], ['Ahead of Time', { supplyFast: 0.15, haul: 0.05 }], ['Early Start', { supplySooner: 1, runPay: 0.04 }]],
          cornerstone: ['Penalty Clause', { supplyPay: 0.5, supplyTime: -0.5 }],
        },
        {
          name: 'Bigger orders',
          steps: [['Big Order', { supplySize: 0.03 }], ['Full Ledger', { runSupply: 0.003 }]],
          notables: [['Wholesale', { supplySize: 0.3, supplyTime: 0.1 }]],
          cornerstone: ['Booked Solid', { contractMax: 4, supplyOffers: 3, runCut: 0.12 }],
        },
        {
          name: 'Regular rounds',
          steps: [['Same Faces', { runSteady: 0.015 }], ['Well Worn', { runPay: 0.01 }], ['Packing Order', { hold: 0.015 }]],
          notables: [['Old Route', { runSteady: 0.08 }], ['By the Clock', { haul: 0.1, restart: 0.2 }], ['Order Book', { runSupply: 0.02, runSteady: 0.03 }]],
        },
        {
          name: 'More on the board',
          steps: [['Notice Board', { supplyPay: 0.015 }], ['Errand List', { runPay: 0.01 }], ['Kind Word', { influence: 0.04 }]],
          notables: [['Fourth Offer', { supplyOffers: 1, contractMax: 1 }], ['Local Favourite', { influence: 0.25, supplyPay: 0.06, runPay: 0.03 }]],
        },
        {
          name: 'Heavy orders',
          steps: [['Pallets', { hold: 0.015 }], ['Weight Class', { supplySize: 0.025 }], ['Slack', { supplyTime: 0.025 }], ['Next Line', { runSupply: 0.003 }], ['Fair Rate', { supplyPay: 0.015 }]],
          notables: [['Two Trips', { supplySize: 0.2, hold: 0.1 }], ['Busy Season', { runSupply: 0.03 }]],
        },
        {
          name: 'Rush jobs',
          steps: [['Rush Job', { supplyFast: 0.02 }], ['Clear Lane', { speedEmpty: 0.015 }], ['Quick Count', { haul: 0.012 }], ['Tip Jar', { supplyFast: 0.015 }], ['On the Dot', { runSteady: 0.015 }]],
          notables: [['Same Day', { supplyFast: 0.3 }], ['Never Late', { runSteady: 0.08, supplyTime: 0.2 }]],
        },
      ],
    },
    {
      name: 'Good Name',
      travel: ['Good Manners', { runFriend: 0.01 }],
      clusters: [
        {
          name: 'Warm welcomes',
          steps: [['Warm Welcome', { runFriend: 0.015 }], ['Introductions', { contact: 0.05 }]],
          notables: [['House Guest', { runFriend: 0.07 }], ['Standing Invitation', { runFame: 0.03 }], ['Name Drop', { contact: 0.5, runFriend: 0.04 }], ['Town Council', { influence: 0.25, runFriend: 0.03 }]],
        },
        {
          name: 'Seats at the table',
          steps: [['Shared Table', { partnerPay: 0.03 }], ['Easy Terms', { partnerQuota: 0.03 }]],
          notables: [['Sixth Chair', { partnerMax: 1, partnerPay: 0.08 }], ['Favourite Supplier', { partnerPay: 0.2, partnerQuota: 0.1 }]],
          cornerstone: ['Open House', { partnerMax: 5, partnerPay: -0.1, partnerQuota: -0.2 }],
        },
        {
          name: 'Helping out',
          steps: [['Lend a Hand', { relief: 0.03 }], ['Thank You Note', { reliefRep: 0.06 }], ['Goodwill', { runFriend: 0.012 }]],
          notables: [['Not Forgotten', { reliefRep: 0.6, relief: 0.15, runFriend: 0.04 }]],
        },
        {
          name: 'Known around',
          steps: [['Firm Grip', { runFame: 0.004 }], ['Local Colour', { influence: 0.04 }], ['Small Talk', { runPay: 0.01 }]],
          notables: [['Talk of the Town', { influence: 0.3, runPay: 0.04 }], ['Household Name', { runFame: 0.025 }]],
        },
        {
          name: 'Give and take',
          steps: [['Fair Price', { partnerPrice: 0.02 }], ['Set Places', { runPartner: 0.003 }], ['Good Terms', { partnerPay: 0.025 }], ['Common Ground', { runFriend: 0.012 }]],
          notables: [['Long Patience', { partnerPatience: 3, partnerQuota: 0.15 }], ['Cousins', { runPartner: 0.02 }]],
          cornerstone: ['Inner Circle', { partnerPay: 1, partnerMax: -3 }],
        },
        {
          name: 'Grand tour',
          steps: [['Calling Card', { runFame: 0.004 }], ['New Doors', { firstTime: 0.04 }], ['Sealed Letters', { courierFee: 0.03 }], ['Old Acquaintance', { runFriend: 0.012 }]],
          notables: [['Four More Stops', { stops: 4, runFriend: 0.04 }], ['Diplomatic Bag', { runFriend: 0.07, courierFee: 0.2 }]],
          cornerstone: ['Family Crest', { runFame: 0.06, runCut: 0.12 }],
        },
      ],
    },
    {
      name: 'Deep Pockets',
      travel: ['Spare Coin', { runPay: 0.01 }],
      clusters: [
        {
          name: 'Money makes money',
          steps: [['Piggy Bank', { interest: 0.005 }], ['Costly Taste', { runDear: 0.015 }], ['Credit Line', { loanShare: 0.015 }], ['Round Numbers', { runPay: 0.01 }], ['Low Rates', { loanFee: 0.04 }]],
          notables: [['Fine Things', { runDear: 0.08 }], ['Idle Money', { interest: 0.04 }], ['Easy Credit', { creditSooner: 1, runPay: 0.05 }], ['Borrowed Luck', { runLoan: 0.08 }]],
          cornerstone: ['House of Cards', { runLoan: 0.4, runCut: 0.12, loanFee: -1 }],
        },
        {
          name: 'Behind the vault door',
          steps: [['Old Coin', { interest: 0.006 }], ['Silk Lining', { runDear: 0.012 }]],
          notables: [['Private Vault', { interest: 0.05 }]],
          cornerstone: ['Old Money', { interest: 0.15, loanShare: -0.75, runCut: 0.05 }],
        },
        {
          name: 'Good paper',
          steps: [['Clean Books', { loanFee: 0.04 }], ['Guarantor', { loanShare: 0.02 }], ['Rolling Over', { runLoan: 0.01 }]],
          notables: [['Favoured Client', { loanFee: 0.35, loanShare: 0.15, runLoan: 0.06 }]],
        },
        {
          name: 'Finer goods',
          steps: [['Velvet Case', { runDear: 0.015 }], ['White Gloves', { insured: 0.03 }], ['Fresh Polish', { sales: 0.01 }]],
          notables: [['Crown Jewels', { runDear: 0.1 }], ['Display Case', { sales: 0.08, runDear: 0.04 }], ['Sealed Bids', { runHub: 0.07 }]],
        },
        {
          name: 'Owing everyone',
          steps: [['Tab at the Bar', { runLoan: 0.012 }], ['Soft Terms', { loanFee: 0.03 }], ['Bigger Pledge', { loanShare: 0.02 }], ['Bright Prospects', { runPay: 0.01 }], ['Rainy Day', { interest: 0.005 }]],
          notables: [['Fourth Loan', { loanMax: 1, loanShare: 0.1 }], ['In the Red', { runLoan: 0.1 }], ['Rolling Debt', { loanFee: 0.3, runLoan: 0.04 }], ['Big Collateral', { loanShare: 0.12, runLoan: 0.05 }]],
        },
        {
          name: 'Rich and careful',
          steps: [['Nest Egg', { interest: 0.006 }], ['Careful Buyer', { runPay: 0.01 }], ['Costly Cargo', { runDear: 0.012 }], ['Second Opinion', { restart: 0.05 }], ['Fire Insurance', { insured: 0.03 }]],
          notables: [['Compound', { interest: 0.04 }], ['Silent Owner', { runPay: 0.08 }], ['Safe Bet', { insured: 0.3, restart: 0.3, runDear: 0.03 }]],
        },
      ],
    },
  ],
};
