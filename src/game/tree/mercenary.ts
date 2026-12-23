import type { TreeContent } from '@/game/tree/content.types';

/** <summary>The Mercenary tree's skills, region by region.</summary> */
export const MERCENARY_TREE: TreeContent = {
  name: 'Mercenary',
  color: '#ff6f5e',
  regions: [
    {
      name: 'Hard Miles',
      travel: ['Marching Order', { speedPatrol: 0.03 }],
      clusters: [
        {
          name: 'The beat',
          steps: [['Day Rate', { bounty: 0.012 }], ['Quick March', { regroup: 0.01 }]],
          notables: [['Second Shift', { regroup: 0.06 }], ['Street Price', { bounty: 0.08 }], ['No Loitering', { chase: 0.05 }]],
        },
        {
          name: 'Winning runs',
          steps: [['Roll Call', { bountyStreak: 0.001 }], ['Warm Guns', { rating: 0.01 }], ['Next in Line', { respawn: 0.02 }]],
          notables: [['Unbeaten', { bountyStreak: 0.005 }], ['Full Magazines', { regroup: 0.05, rating: 0.01 }], ['Fresh Meat', { respawn: 0.15, bounty: 0.03 }]],
          cornerstone: ['Open Season', { moreGroups: 1, bounty: -0.08, ambush: -0.5 }],
        },
        {
          name: 'Wider rounds',
          steps: [['Dawn Patrol', { speedPatrol: 0.03, bounty: 0.01 }], ['Dry Socks', { regroup: 0.012 }], ['Kill Tally', { bounty: 0.012 }]],
          notables: [['Next Valley', { speedPatrol: 0.15, regroup: 0.04 }]],
        },
        {
          name: 'Small change',
          steps: [['Loose Coin', { bounty: 0.01 }], ['Short Rest', { regroup: 0.012 }], ['Tight Column', { speedPatrol: 0.04 }]],
          notables: [['Paid by the Head', { bounty: 0.06 }]],
        },
        {
          name: 'Kicking the nest',
          steps: [['Nest Hunter', { respawn: 0.02 }], ['Hot Pursuit', { chase: 0.004 }], ['Loud Music', { bounty: 0.01 }], ['Fast Reload', { regroup: 0.01 }]],
          notables: [['Hornets', { respawn: 0.15, regroup: 0.03 }], ['Run Them Down', { chase: 0.05 }]],
          cornerstone: ['No Sleep', { regroup: 0.25, rating: -0.15 }],
        },
        {
          name: 'Out past the lights',
          steps: [['Night Vision', { bountyNull: 0.015 }], ['Rough Roads', { speedNull: 0.02 }], ['Frontier Pay', { bountyNull: 0.01, bounty: 0.005 }], ['Field Kitchen', { regroup: 0.01 }]],
          notables: [['Hazard Pay', { bountyNull: 0.08, rating: 0.02 }], ['Far Garrison', { patrolReach: 1, regroup: 0.05 }]],
          cornerstone: ['No Law Out Here', { bountyNull: 0.25, bounty: -0.15 }],
        },
      ],
    },
    {
      name: 'Cold Trail',
      travel: ['Bloodhound', { rating: 0.01 }],
      clusters: [
        {
          name: 'Most wanted',
          steps: [['Warm Tracks', { speedHunt: 0.04, bounty: 0.01 }], ['Bigger Reward', { leaderBounty: 0.05, bounty: 0.005 }], ['Reputation', { renown: 0.002 }], ['Steady Aim', { rating: 0.01 }], ['Small Fry', { bounty: 0.012 }]],
          notables: [['Price on Their Head', { leaderBounty: 0.45, bounty: 0.05 }], ['Talk of the Docks', { renown: 0.012 }], ['Loose Tongues', { leaderCount: 1 }], ['Trophy Hall', { leaderLoot: 1, leaderMorphite: 2, bounty: 0.015 }], ['Dead Centre', { rating: 0.07 }]],
          cornerstone: ['Wanted List', { leaderCount: 1, bounty: -0.2 }],
        },
        {
          name: 'Worthy enemies',
          steps: [['Old Rival', { leaderBounty: 0.04, rating: 0.005 }], ['Weak Point', { leaderWeak: 0.02, bounty: 0.01 }]],
          notables: [['Know Your Enemy', { leaderWeak: 0.2, leaderBounty: 0.15 }]],
          cornerstone: ['Final Duel', { leaderBounty: 1, leaderWeak: -0.5 }],
        },
        {
          name: 'Bounty board',
          steps: [['Fine Print', { bounty: 0.012 }], ['Poster Money', { leaderBounty: 0.05, bounty: 0.01 }], ['Word Gets Round', { renown: 0.002, bounty: 0.005 }]],
          notables: [['Early Bird', { bounty: 0.06, speedHunt: 0.1 }], ['Local Legend', { renown: 0.01, leaderBounty: 0.15 }]],
        },
        {
          name: 'Warm-up',
          steps: [['Target Practice', { bounty: 0.012 }], ['Clean Shot', { rating: 0.01 }], ['Long Ride', { speedPatrol: 0.03, speedHunt: 0.03 }]],
          notables: [['Big Fish First', { bountyStrong: 0.08, rating: 0.02 }]],
        },
        {
          name: 'The chase',
          steps: [['Head Start', { speedHunt: 0.05 }], ['Spurs', { speedPatrol: 0.03 }], ['Bad News Travels', { renown: 0.0015, bounty: 0.005 }], ['Lead Shot', { rating: 0.01 }]],
          notables: [['No Rest for Them', { speedHunt: 0.4, renown: 0.006 }], ['Cut Off', { chase: 0.05 }], ['Cornered', { leaderWeak: 0.15, rating: 0.03 }], ['Side Work', { bounty: 0.05 }]],
        },
        {
          name: 'Taking trophies',
          steps: [['Keepsake', { leaderLoot: 0.08, bounty: 0.005 }], ['Black Book', { leaderBounty: 0.04, bounty: 0.005 }], ['Gold Teeth', { bounty: 0.01 }], ['Hunting Party', { rating: 0.01 }]],
          notables: [['Hollow Throne', { leaderMorphite: 3 }], ['Captured Ledger', { leaderBounty: 0.25, renown: 0.006 }], ['Second Name', { leaderBounty: 0.3, renown: 0.005 }], ['Taxidermy', { leaderLoot: 1.5, bounty: 0.03 }], ['Fear Goes Ahead', { renown: 0.012 }]],
        },
      ],
    },
    {
      name: 'Hired Shields',
      travel: ['Uniform', { bountyHome: 0.015 }],
      clusters: [
        {
          name: 'Standing guard',
          steps: [['Night Watch', { guardPay: 0.02, bountyHome: 0.01 }], ['Home Fires', { bountyHome: 0.01 }], ['Gratitude', { guardBonus: 0.1, bountyHome: 0.01 }]],
          notables: [['Retainer', { guardPay: 0.17 }], ['Neighbourhood Watch', { bountyHome: 0.08 }]],
          cornerstone: ['Sworn Shield', { guardPay: 0.7, bounty: -0.2 }],
        },
        {
          name: 'Riding along',
          steps: [['Outrider', { escortPay: 0.04, bountyHome: 0.01 }], ['Watchful', { bountyAmbush: 0.08, bountyHome: 0.01 }]],
          notables: [['Toll Road', { escortPay: 0.4, bountyHome: 0.06 }], ['Hidden Guns', { bountyAmbush: 1, rating: 0.04 }]],
        },
        {
          name: 'Short contracts',
          steps: [['First Watch', { guardShort: 0.01, bountyHome: 0.01 }], ['Known Streets', { regroupHome: 0.02 }], ['Side Entrance', { bountyHome: 0.012 }]],
          notables: [['Off by Noon', { guardShort: 0.15, regroupHome: 0.04 }], ['Own Backyard', { regroupHome: 0.065 }]],
        },
        {
          name: 'Own Street',
          steps: [['Porch Light', { bountyHome: 0.01 }], ['Block Party', { regroupHome: 0.02 }], ['Familiar Faces', { rating: 0.01 }]],
          notables: [['Not in This Town', { bountyHome: 0.065 }]],
        },
        {
          name: 'More clients',
          steps: [['Business Card', { guardPay: 0.02, bountyHome: 0.01 }], ['Good References', { guardRating: 0.02, bountyHome: 0.01 }], ['Repeat Client', { guardBonus: 0.15 }], ['Brass Plate', { bountyHome: 0.012 }]],
          notables: [['Waiting Room', { guardOffers: 1, guardPay: 0.1 }], ['Firm Handshake', { guardRating: 0.2, guardBonus: 1 }]],
          cornerstone: ['Double Booked', { guardShort: 0.4, guardRating: -0.4 }],
        },
        {
          name: 'Trouble at the gate',
          steps: [['Gatekeeper', { bountyGuard: 0.05, bountyHome: 0.01 }], ['Tripwire', { bountyAmbush: 0.1 }], ['Sandbags', { rating: 0.01 }], ['Good as Our Word', { guardBonus: 0.15 }]],
          notables: [['Double Watch', { bountyGuard: 0.5, guardPay: 0.08 }], ['Loyal Garrison', { guardBonus: 1.5, rating: 0.03 }]],
          cornerstone: ['Live Bait', { bountyAmbush: 2.5, ambush: -1 }],
        },
      ],
    },
    {
      name: 'Broken Gates',
      travel: ['Heavy Boots', { siege: 0.02, bounty: 0.01 }],
      clusters: [
        {
          name: 'Siege train',
          steps: [['Rangefinder', { siege: 0.02, bountyStrong: 0.01 }], ['Big Shells', { rating: 0.01 }], ['Siege Pay', { holdPay: 0.03, bounty: 0.01 }], ['Hard Targets', { bountyStrong: 0.015, bounty: 0.01 }], ['Trench Work', { siegeHull: 0.02, bounty: 0.01 }], ['Welding Crew', { siegeRepair: 0.05, rating: 0.005 }]],
          notables: [['Big Game', { bountyStrong: 0.06, bounty: 0.055, rating: 0.02 }], ['Battering Ram', { siege: 0.25, rating: 0.03 }], ['Heavy Ordnance', { rating: 0.06 }], ['Keys to the Vault', { holdPay: 0.3, bounty: 0.04 }]],
          cornerstone: ['Weeds Grow Back', { holdAgain: 1, holdPay: -0.3 }],
        },
        {
          name: 'Final assault',
          steps: [['Ladders', { siege: 0.02, rating: 0.005 }], ['Shield Bearers', { siegeHull: 0.03, rating: 0.005 }]],
          notables: [['Over the Top', { siege: 0.2, siegeRest: 10 }]],
          cornerstone: ['All at Once', { siege: 1, siegeHull: -1 }],
        },
        {
          name: 'Outworks',
          steps: [['Soften Up', { bountyStrong: 0.015, bounty: 0.01 }], ['Fieldworks', { rating: 0.01 }], ['Loose Bricks', { siegeSpoils: 20, bounty: 0.01 }]],
          notables: [['Heavyweights', { bountyStrong: 0.12, rating: 0.02 }], ['Brick by Brick', { siegeSpoils: 300, rating: 0.02 }], ['Dug In', { siegeHull: 0.25, bounty: 0.05 }]],
        },
        {
          name: 'Marching up',
          steps: [['Supply Column', { speedPatrol: 0.03, siegeRepair: 0.03 }], ['Weight of Fire', { rating: 0.01 }], ['Advance Pay', { bounty: 0.02 }]],
          notables: [['Punch Above', { dare: 0.04, bountyStrong: 0.06 }], ['Field Forge', { siegeRepair: 0.6, regroup: 0.06 }]],
        },
        {
          name: 'Sacking',
          steps: [['Plunder Rights', { holdLoot: 0.05, bounty: 0.01 }], ['Rich Garrison', { holdPay: 0.03 }], ['Broken Locks', { siegeSpoils: 25 }], ['Strong Backs', { bountyStrong: 0.03 }], ['Victory Lap', { regroup: 0.015 }]],
          notables: [['Open Vaults', { holdLoot: 1 }], ['Governor’s Ransom', { holdPay: 0.35, bountyStrong: 0.06 }]],
        },
        {
          name: 'Holding on',
          steps: [['Steel Nerves', { siegeRest: 1, rating: 0.005 }], ['Hot Rivets', { siegeRepair: 0.06 }], ['Mantlet', { siegeHull: 0.03 }], ['Drill Ground', { rating: 0.01 }], ['Tall Walls', { bountyStrong: 0.03 }]],
          notables: [['To the Last Plank', { siegeRest: 15, siegeHull: 0.1 }], ['Engineers', { siege: 0.15, siegeRepair: 0.4 }]],
        },
      ],
    },
    {
      name: 'Bad Odds',
      travel: ['Swagger', { ratingSmall: 0.025, bounty: 0.018 }],
      clusters: [
        {
          name: 'Small and mean',
          steps: [['Three Musketeers', { ratingSmall: 0.025, bounty: 0.03 }], ['Short Odds', { bountySmall: 0.045, bounty: 0.015 }]],
          notables: [['Bravado', { dare: 0.06, bounty: 0.09 }], ['Knife Fight', { ratingSmall: 0.12, bountySmall: 0.05 }], ['Fewer Shares', { bountySmall: 0.25 }], ['Nothing to Lose', { bountyHurt: 0.15, ratingDamaged: 0.3, rating: 0.03, bounty: 0.05 }]],
        },
        {
          name: 'Against the wall',
          steps: [['Tall Tales', { bountyUnderdog: 0.06, bounty: 0.015 }], ['Dutch Courage', { dare: 0.015 }]],
          notables: [['Giant Killer', { bountyUnderdog: 0.4, dare: 0.05 }], ['Slip Away', { regroupSmall: 0.18 }]],
          cornerstone: ['Mad Dogs', { dare: 0.22, fightDamage: -2 }],
        },
        {
          name: 'Scrappers',
          steps: [['Quick Jab', { regroupSmall: 0.03 }], ['Bare Knuckles', { ratingSmall: 0.03 }], ['Side Bet', { bounty: 0.018 }]],
          notables: [['Punching Up', { dare: 0.04, ratingSmall: 0.08, bounty: 0.04 }]],
        },
        {
          name: 'First blood',
          steps: [['Thick Hide', { fightDamage: 0.045, rating: 0.008 }], ['Prize Money', { bounty: 0.025, bountySmall: 0.015 }], ['Cheap Shot', { rating: 0.015 }]],
          notables: [['Clean Knockout', { rating: 0.06, fightDamage: 0.15, bounty: 0.035 }], ['Hit and Run', { regroupSmall: 0.12, speedSmall: 0.1 }]],
        },
        {
          name: 'Crew of few',
          steps: [['Tight Knit', { ratingSmall: 0.03 }], ['Light Pack', { speedSmall: 0.03, regroupSmall: 0.015 }], ['Even Split', { bountySmall: 0.025 }], ['Spare Seat', { regroupSmall: 0.03 }]],
          notables: [['Old Comrades', { ratingSmall: 0.15 }], ['Double Shares', { bountySmall: 0.15 }]],
          cornerstone: ['One-Ship War', { ratingSolo: 1.5, ratingMany: -0.25 }],
        },
        {
          name: 'Bleeding',
          steps: [['Tourniquet', { ratingDamaged: 0.075 }], ['Red Mist', { ratingHurt: 0.03 }], ['Blood Money', { bountyHurt: 0.025 }], ['Stubborn', { ratingDamaged: 0.06, rating: 0.008 }]],
          notables: [['Adrenaline', { ratingHurt: 0.15, ratingDamaged: 0.2 }], ['Danger Wage', { bountyHurt: 0.15, bounty: 0.02 }]],
          cornerstone: ['Scar Tissue', { bountyHurt: 0.2, ratingHurt: 0.2, scars: 1 }],
        },
      ],
    },
    {
      name: 'Victor’s Share',
      travel: ['Light Fingers', { spoils: 0.03 }],
      clusters: [
        {
          name: 'Picking over wrecks',
          steps: [['Grab Bag', { spoils: 0.03, bounty: 0.025 }], ['Bigger Sacks', { spoilsSize: 0.03 }], ['Shiny Things', { fightMorphite: 0.006 }], ['Tow Cable', { prize: 0.006 }], ['Hard Bargain', { fence: 0.018 }]],
          notables: [['Strip the Wreck', { spoils: 0.25, spoilsSize: 0.1, bounty: 0.035 }], ['Dark Glitter', { fightMorphite: 0.035 }], ['Prize Crew', { prize: 0.035 }], ['Heavy Sacks', { spoilsSize: 0.25, bounty: 0.035 }]],
          cornerstone: ['Take It All', { spoilsSize: 0.5, fightMorphite: 0.05, regroup: -0.4 }],
        },
        {
          name: 'Clean money',
          steps: [['Bank Notes', { bounty: 0.025 }], ['Light Kit', { regroup: 0.015 }]],
          notables: [['Payday', { bounty: 0.09 }]],
          cornerstone: ['Cash Only', { bounty: 0.25, noSpoils: 1 }],
        },
        {
          name: 'Boarding',
          steps: [['Grappling Hook', { prize: 0.008 }], ['Boarding Axe', { rating: 0.015 }], ['Pocket Change', { bounty: 0.018 }]],
          notables: [['Struck Colours', { prize: 0.035, rating: 0.01, bounty: 0.02 }]],
        },
        {
          name: 'Back alley sales',
          steps: [['Unmarked Crates', { fence: 0.015 }], ['Under the Table', { fence: 0.012, spoils: 0.015 }], ['Finder’s Fee', { bounty: 0.018 }]],
          notables: [['Fence', { fence: 0.06, spoils: 0.05, bounty: 0.02 }], ['Warm Goods', { spoilsSize: 0.08, spoils: 0.1, bounty: 0.02 }], ['Honour Among Thieves', { fence: 0.05, bounty: 0.04 }]],
        },
        {
          name: 'Rare finds',
          steps: [['Glint', { fightMorphite: 0.003 }], ['Sifting', { spoils: 0.025 }], ['False Wall', { spoilsSize: 0.025 }], ['Dead Reckoning', { speedPatrol: 0.045 }], ['Keen Buyer', { fence: 0.015 }]],
          notables: [['Black Sand', { fightMorphite: 0.03 }], ['Sunken Chest', { spoilsSize: 0.12 }], ['Sealed Hold', { leaderMorphite: 3, fightMorphite: 0.015 }], ['Magpie', { spoils: 0.1, fightMorphite: 0.005 }]],
        },
        {
          name: 'Salvage crews',
          steps: [['Cutting Torch', { spoils: 0.025 }], ['Tugboat', { prize: 0.006 }], ['Fast Loaders', { regroup: 0.015 }], ['Scrap Weight', { spoilsSize: 0.025 }], ['Dividend', { bounty: 0.015 }]],
          notables: [['Whole Hulls', { prize: 0.035 }], ['Bone Yard', { spoils: 0.08, spoilsSize: 0.06 }], ['Quick Getaway', { regroup: 0.05 }]],
        },
      ],
    },
  ],
};
