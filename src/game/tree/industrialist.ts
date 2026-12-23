import type { TreeContent } from '@/game/tree/content.types';

/** <summary>The Industrialist tree's skills, region by region.</summary> */
export const INDUSTRIALIST_TREE: TreeContent = {
  name: 'Industrialist',
  color: '#3ee0a6',
  regions: [
    {
      name: 'Red Dust',
      travel: ['Cart Track', { mining: 0.025 }],
      clusters: [
        {
          name: 'Pit head',
          steps: [['Blast Day', { mining: 0.065 }], ['Pit Props', { makeMining: 0.016 }]],
          notables: [['Big Shovel', { mining: 0.2, hold: 0.1 }], ['Pit Whistle', { makeMining: 0.07 }], ['Pit to Plate', { makeParts: 0.08, sellOre: 0.1 }]],
        },
        {
          name: 'Open cast',
          steps: [['Overburden', { beltPool: 0.08 }], ['Drill Bits', { mining: 0.05 }], ['Spoil Heap', { sellOre: 0.05 }]],
          notables: [['Whole Crew', { mineMany: 0.25, hold: 0.1, moreParts: 0.02 }], ['Red Horizon', { beltRespawn: 0.4, beltPool: 0.2, sellParts: 0.02 }], ['Truck Road', { haul: 0.15, makeMining: 0.05, sellParts: 0.04 }]],
          cornerstone: ['Bottomless', { endless: 1, mining: -0.35 }],
        },
        {
          name: 'Ore trains',
          steps: [['Couplings', { hold: 0.03 }], ['Down Grade', { haul: 0.05 }], ['Chutes', { transfer: 0.065 }]],
          notables: [['Unit Train', { hold: 0.2, makeMining: 0.07, buyInputs: 0.02, sellModules: 0.03 }]],
        },
        {
          name: 'Home rock',
          steps: [['Local Stone', { mineHome: 0.065 }], ['Short Walk', { transfer: 0.065 }], ['Lamp Oil', { makeMining: 0.016 }]],
          notables: [['Back Garden', { mineHome: 0.3, makeMining: 0.06 }]],
        },
        {
          name: 'Deep shafts',
          steps: [['Shoring', { deepOre: 0.05 }], ['Boundary Stones', { claimRich: 0.05, mining: 0.016 }], ['Low Ceiling', { ambush: 0.03 }], ['Core Samples', { mining: 0.05 }]],
          notables: [['Deed of Ground', { claimDays: 0.4, claimCost: 0.25, mining: 0.08, makeMining: 0.03, buyInputs: 0.01 }], ['Black Seam', { deepOre: 0.25, makeMining: 0.015 }]],
          cornerstone: ['Strip the Hills', { mining: 0.9, beltRespawn: -0.6 }],
        },
        {
          name: 'Stone trade',
          steps: [['Weighbridge', { sellOre: 0.05 }], ['Bulk Carrier', { hold: 0.03 }], ['Grab Sample', { refineRare: 0.03 }], ['Loose Fill', { transfer: 0.05 }]],
          notables: [['Spot Price', { sellOre: 0.25 }], ['Stone Money', { sellOre: 0.1, makeMining: 0.02 }]],
          cornerstone: ['Raw Deal', { sellOre: 1, refine: -0.5 }],
        },
      ],
    },
    {
      name: 'White Heat',
      travel: ['Warm Pipe', { refine: 0.016 }],
      clusters: [
        {
          name: 'First melt',
          steps: [['Bellows', { refineSpeed: 0.065 }], ['Clean Pour', { refine: 0.025 }], ['Sweepings', { giveBack: 0.005 }], ['Ladle', { refineCommon: 0.05 }], ['Crucible', { refineRare: 0.04 }]],
          notables: [['Second Melt', { giveBack: 0.05, moreParts: 0.04, moreModules: 0.04 }], ['Hot Floor', { makeRefining: 0.16, refineSpeed: 0.1 }], ['Fine Mesh', { refineRare: 0.12, giveBack: 0.02 }], ['Full Roar', { refineSpeed: 0.4, makeRefining: 0.07, sellModules: 0.03 }], ['Scrap Bins', { giveBack: 0.03, buyInputs: 0.02 }]],
          cornerstone: ['Slow Pour', { refine: 0.4, refineSpeed: -0.5 }],
        },
        {
          name: 'Ingots',
          steps: [['Mould', { sellMinerals: 0.05 }], ['Gleam', { refine: 0.025 }]],
          notables: [['Assay Mark', { sellMinerals: 0.15, refineRare: 0.08 }]],
          cornerstone: ['Melt It Down', { giveBack: 0.06, make: -0.08 }],
        },
        {
          name: 'Slag',
          steps: [['Skimmer', { slagNoxium: 0.08 }], ['Grey Ash', { giveBack: 0.005 }], ['Trace Metal', { slagMorphite: 0.008 }]],
          notables: [['Gas Trap', { slagNoxium: 0.8, giveBack: 0.03 }], ['Bright Residue', { slagMorphite: 0.06, refineRare: 0.05, makeRefining: 0.06 }]],
        },
        {
          name: 'Furnace watch',
          steps: [['Stoker', { refineSpeed: 0.065 }], ['Banked Fire', { makeRefining: 0.016 }], ['Rake', { refineCommon: 0.05 }]],
          notables: [['Never Cold', { makeRefining: 0.12, refineSpeed: 0.2 }]],
        },
        {
          name: 'Offcuts',
          steps: [['Odd Lengths', { giveBack: 0.002 }], ['Rivets', { moreParts: 0.003 }], ['Filings', { giveBackTech: 0.003 }], ['Unpicked', { refund: 0.05 }]],
          notables: [['Cut Once', { giveBack: 0.018 }], ['Good as New', { refund: 0.3, giveBack: 0.008 }], ['Precious Dust', { giveBackTech: 0.03 }], ['Nothing Wasted', { giveBack: 0.013, moreParts: 0.008 }]],
        },
        {
          name: 'Alloys',
          steps: [['Blend', { refineRare: 0.05 }], ['Temper', { makeParts: 0.008 }], ['Flux', { refine: 0.025 }], ['Pig Iron', { sellMinerals: 0.05 }]],
          notables: [['Good Steel', { makeParts: 0.05, refineCommon: 0.1 }], ['Mother Alloy', { moreParts: 0.02 }], ['Hard Currency', { sellMinerals: 0.2 }], ['Double Furnace', { refineSpeed: 0.5 }], ['Rare Blend', { refineRare: 0.15, slagNoxium: 0.3 }]],
        },
      ],
    },
    {
      name: 'Thousand Hands',
      travel: ['Gangway', { make: 0.006 }],
      clusters: [
        {
          name: 'Shop floor',
          steps: [['Quick Change', { make: 0.016 }], ['Long Runs', { makeBig: 0.025 }], ['Drive Belts', { makeParts: 0.025 }]],
          notables: [['Stamping Press', { makeBig: 0.1, makeParts: 0.04 }], ['Full Shift', { make: 0.09 }]],
          cornerstone: ['Assembly Line', { makeBig: 0.2, makeSmall: -0.4 }],
        },
        {
          name: 'Conveyors',
          steps: [['Rollers', { make: 0.008 }], ['Timing', { makeModules: 0.013 }]],
          notables: [['Metronome', { make: 0.05 }], ['Batch Card', { makeBig: 0.06 }]],
        },
        {
          name: 'Tooling',
          steps: [['Jigs', { makeParts: 0.025 }], ['Sharp Tools', { makeModules: 0.025 }], ['Oil Can', { make: 0.013 }]],
          notables: [['Die Set', { makeParts: 0.08, moreParts: 0.04 }], ['Bench Crew', { makeModules: 0.14, make: 0.03 }]],
        },
        {
          name: 'Shifts',
          steps: [['Clock In', { make: 0.016 }], ['Canteen', { makeSmall: 0.025 }], ['Overtime', { makeBig: 0.025 }]],
          notables: [['Three Shifts', { make: 0.08, sellModules: 0.02 }]],
        },
        {
          name: 'Second floor',
          steps: [['Stairwell', { make: 0.006 }], ['Gantry', { makeShips: 0.016 }], ['Stacked Crates', { makeBig: 0.013 }], ['Floor Plan', { refund: 0.05 }]],
          notables: [['Buffer Stock', { moreParts: 0.015, giveBack: 0.008 }], ['Floor Boss', { make: 0.04 }]],
          cornerstone: ['Twin Floors', { lines: 1, make: -0.65 }],
        },
        {
          name: 'Flat out',
          steps: [['Redline', { make: 0.008 }], ['Worn Belts', { makeBig: 0.013 }], ['Hot Bearings', { makeParts: 0.013 }], ['Loose Bolts', { makeModules: 0.013 }]],
          notables: [['Push Through', { make: 0.05 }], ['Rated Load', { makeBig: 0.04, moreModules: 0.015 }]],
          cornerstone: ['Run It Ragged', { make: 0.25, sellParts: -0.12, sellModules: -0.12 }],
        },
      ],
    },
    {
      name: 'Clean Rooms',
      travel: ['White Corridor', { labSpeed: 0.03 }],
      clusters: [
        {
          name: 'Drawing board',
          steps: [['Pencil', { labSpeed: 0.05 }], ['Blueprint Ink', { makeKnown: 0.003 }], ['Second Draft', { copySpeed: 0.065 }], ['Lab Coat', { makeTech: 0.025 }], ['Core Shelf', { coreBack: 0.05 }], ['Sketches', { make: 0.016 }]],
          notables: [['Working Model', { makeKnown: 0.018, make: 0.04, sellModules: 0.02 }], ['Clean Hands', { makeTech: 0.15 }], ['Fine Tolerances', { giveBackTech: 0.05, moreTech: 0.01 }], ['Thick Binder', { copyRuns: 5, copySpeed: 0.2 }]],
          cornerstone: ['From Memory', { noCopies: 1, makeTech: -0.2 }],
        },
        {
          name: 'Patents',
          steps: [['Filing', { labSpeed: 0.05 }], ['Spec Sheet', { sellModules: 0.013 }]],
          notables: [['House Standard', { makeKnown: 0.008 }]],
          cornerstone: ['Ivory Tower', { makeKnown: 0.03, make: -0.2 }],
        },
        {
          name: 'Long study',
          steps: [['Reading List', { labSpeed: 0.05 }], ['Dry Run', { makeKnown: 0.003 }], ['Pilot Batch', { make: 0.013 }]],
          notables: [['Learn by Doing', { makeKnown: 0.018, make: 0.05 }], ['Open Lab', { labSlots: 1, labSpeed: 0.2, make: 0.03 }], ['Paper Trail', { giveBackKnown: 0.006, labSpeed: 0.1 }]],
        },
        {
          name: 'Copy room',
          steps: [['Carbon Sheet', { copySpeed: 0.08 }], ['Page Count', { copyRuns: 1 }], ['Stapler', { makeTech: 0.025 }]],
          notables: [['Fast Press', { copySpeed: 0.5, makeModules: 0.1 }], ['Long Print', { copyRuns: 5, giveBackTech: 0.03 }]],
        },
        {
          name: 'Thin air',
          steps: [['Vacuum Line', { makeTech: 0.013 }], ['Dust Filter', { moreTech: 0.003 }], ['Static Mat', { giveBackTech: 0.003 }], ['Order Form', { techPrice: 0.006 }], ['Gauge', { make: 0.006 }]],
          notables: [['Zero Defects', { moreTech: 0.03 }], ['Priority Client', { techPrice: 0.03 }]],
        },
        {
          name: 'Module bench',
          steps: [['Small Parts', { makeModules: 0.013 }], ['Solder', { moreModules: 0.003 }], ['Chip Tray', { sellModules: 0.01 }], ['Test Rig', { labSpeed: 0.05 }], ['Spare Socket', { buyInputs: 0.002 }]],
          notables: [['Smart Modules', { makeModules: 0.06, sellModules: 0.02 }], ['Full Tray', { moreModules: 0.03 }]],
        },
      ],
    },
    {
      name: 'Slipway',
      travel: ['Launch Ramp', { makeShips: 0.025 }],
      clusters: [
        {
          name: 'Keel yard',
          steps: [['Ribs', { makeShips: 0.025, makeParts: 0.016 }], ['Rivet Gun', { make: 0.016 }]],
          notables: [['Welding Gang', { makeShips: 0.15, makeParts: 0.1 }], ['Launch Day', { sellShips: 0.06, make: 0.06 }], ['Drydock', { giveBack: 0.03, makeShips: 0.05 }], ['Hull Numbers', { make: 0.07 }]],
        },
        {
          name: 'Own designs',
          steps: [['Nameplate', { sellShips: 0.01 }], ['Blue Paper', { traitCost: 0.065, make: 0.005 }]],
          notables: [['Signature Line', { traitPrice: 0.05, make: 0.015 }], ['One More Thing', { designTraits: 1, traitCost: 0.2 }]],
          cornerstone: ['One Perfect Ship', { soleDesign: 0.4, designMax: -7 }],
        },
        {
          name: 'War yard',
          steps: [['Armour Rack', { makeShips: 0.03 }], ['Gun Ports', { warPrice: 0.025, makeShips: 0.016 }], ['Steel Stock', { makeParts: 0.019 }]],
          notables: [['War Footing', { warPrice: 0.12, makeShips: 0.06, make: 0.06, sellModules: 0.02 }]],
        },
        {
          name: 'Fitting out',
          steps: [['Cable Runs', { make: 0.016 }], ['Bolt Pattern', { makeModules: 0.025 }], ['Paint Shop', { sellShips: 0.019 }]],
          notables: [['Fitted Out', { makeModules: 0.12, make: 0.06, moreModules: 0.02 }], ['Sea Trials', { speed: 0.04, sellShips: 0.06, make: 0.05 }]],
        },
        {
          name: 'Frigate row',
          steps: [['Slim Frames', { makeShips: 0.016 }], ['Stealth Coat', { makeTech: 0.01 }], ['Keel Block', { giveBack: 0.002 }], ['Small Hulls', { sellShips: 0.01 }]],
          notables: [['Fast Hulls', { makeShips: 0.08 }], ['Yard Price', { sellShips: 0.05 }]],
          cornerstone: ['Shipwrights', { makeShips: 0.3, makeParts: -0.2, makeModules: -0.2 }],
        },
        {
          name: 'Showroom',
          steps: [['Polish', { sellShips: 0.01 }], ['Test Flight', { make: 0.006 }], ['Chrome', { traitPrice: 0.01, sellShips: 0.005 }], ['Key Handover', { techPrice: 0.006 }]],
          notables: [['Waiting List', { sellShips: 0.04, techPrice: 0.02 }], ['Loyal Buyers', { traitPrice: 0.05, sellShips: 0.03 }]],
          cornerstone: ['Ships Only', { sellShips: 0.2, sellParts: -0.25, sellModules: -0.25 }],
        },
      ],
    },
    {
      name: 'Loading Dock',
      travel: ['Side Door', { sellParts: 0.006, sellModules: 0.006 }],
      clusters: [
        {
          name: 'Order book',
          steps: [['Signed Order', { bulkPrice: 0.013 }], ['Loading Crew', { makeOrdered: 0.03 }], ['Price List', { sellParts: 0.016 }], ['Penny Saved', { buyInputs: 0.005 }], ['Forklift', { make: 0.013 }]],
          notables: [['Hurry Up', { makeOrdered: 0.12 }], ['Good Address', { sellParts: 0.025, sellModules: 0.025, makeOrdered: 0.05 }], ['Long Order', { orderSize: 0.3, bulkPrice: 0.05 }], ['Bulk Discount', { buyInputs: 0.015 }]],
          cornerstone: ['Contract Work', { bulkPrice: 0.18, techPrice: 0.18, warPrice: 0.18, sellParts: -0.2, sellModules: -0.2, sellShips: -0.2 }],
        },
        {
          name: 'Bidding',
          steps: [['Countersign', { orderTime: 0.08, sellParts: 0.003 }], ['Fast Pen', { techPrice: 0.005 }]],
          notables: [['Best Bidder', { techPrice: 0.03, bulkPrice: 0.03 }]],
          cornerstone: ['Deadline', { orderEarly: 0.15, orderTime: -0.6 }],
        },
        {
          name: 'Buying well',
          steps: [['Haggle', { buyInputs: 0.005 }], ['Repeat Order', { sellModules: 0.016 }], ['Used Crates', { giveBack: 0.003 }]],
          notables: [['Old Supplier', { buyInputs: 0.015, giveBack: 0.01 }]],
        },
        {
          name: 'The counter',
          steps: [['Shop Window', { sellParts: 0.019 }], ['Price Tags', { sellModules: 0.019 }], ['The Till', { sellMinerals: 0.05 }]],
          notables: [['Honest Price', { sellModules: 0.06, sellParts: 0.04 }], ['Show Stock', { sellParts: 0.07 }], ['Back Room', { sellMinerals: 0.15, sellOre: 0.15, make: 0.04 }]],
        },
        {
          name: 'Paperwork',
          steps: [['Due Date', { orderTime: 0.08 }], ['Rubber Stamp', { techPrice: 0.005 }], ['Long List', { orderSize: 0.065 }], ['Reply Slip', { makeOrdered: 0.016 }], ['Prompt', { orderEarly: 0.013, sellParts: 0.003 }]],
          notables: [['Two at Once', { orderMax: 3, orderChoice: 1 }], ['On the Nail', { orderEarly: 0.05 }], ['Word of Mouth', { orderChoice: 2 }], ['Trusted Name', { bulkPrice: 0.03, techPrice: 0.02 }]],
        },
        {
          name: 'Supply roads',
          steps: [['Shuttle Run', { lineHours: 0.4, sellParts: 0.003 }], ['Axles', { haul: 0.03 }], ['Tarpaulin', { cargoLoss: 0.05 }], ['Full Trucks', { lineMake: 0.05, sellParts: 0.003 }], ['Cheap Fuel', { buyInputs: 0.002 }]],
          notables: [['Long Route', { lineReach: 2, lineHours: 1, haul: 0.1, makeModules: 0.08 }], ['Regular Freight', { lineMake: 0.25, buyInputs: 0.015, make: 0.06 }], ['House Account', { buyInputs: 0.01, sellParts: 0.01 }]],
        },
      ],
    },
  ],
};
