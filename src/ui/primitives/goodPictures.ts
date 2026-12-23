import type { ShipClass } from '@/types/game.types';
import { hullPicture, type HullPicture } from '@/ui/primitives/hullPictures';
import ferrock from '@/assets/goods/ferrock.webp';
import corite from '@/assets/goods/corite.webp';
import silisite from '@/assets/goods/silisite.webp';
import platonite from '@/assets/goods/platonite.webp';
import darkstone from '@/assets/goods/darkstone.webp';
import hematite from '@/assets/goods/hematite.webp';
import voidite from '@/assets/goods/voidite.webp';
import ionite from '@/assets/goods/ionite.webp';
import arkonite from '@/assets/goods/arkonite.webp';
import crokitite from '@/assets/goods/crokitite.webp';
import ferrite from '@/assets/goods/ferrite.webp';
import silite from '@/assets/goods/silite.webp';
import vexirite from '@/assets/goods/vexirite.webp';
import isorium from '@/assets/goods/isorium.webp';
import noxium from '@/assets/goods/noxium.webp';
import fluxite from '@/assets/goods/fluxite.webp';
import zyridium from '@/assets/goods/zyridium.webp';
import megacite from '@/assets/goods/megacite.webp';
import voidsteel from '@/assets/goods/voidsteel.webp';
import morphite from '@/assets/goods/morphite.webp';
import zydrine from '@/assets/goods/zydrine.webp';
import hullPlate from '@/assets/goods/hull-plate.webp';
import advancedHullPlate from '@/assets/goods/advanced-hull-plate.webp';
import thrusterNode from '@/assets/goods/thruster-node.webp';
import advancedThrusterNode from '@/assets/goods/advanced-thruster-node.webp';
import condenserCoil from '@/assets/goods/condenser-coil.webp';
import advancedCondenserCoil from '@/assets/goods/advanced-condenser-coil.webp';
import sensorCluster from '@/assets/goods/sensor-cluster.webp';
import miningLaser from '@/assets/goods/mining-laser.webp';
import shieldEmitter from '@/assets/goods/shield-emitter.webp';
import armorHoneycomb from '@/assets/goods/armor-honeycomb.webp';
import reactorLattice from '@/assets/goods/reactor-lattice.webp';
import targetingBus from '@/assets/goods/targeting-bus.webp';
import posCore from '@/assets/goods/pos-core.webp';
import miningLaserI from '@/assets/goods/mining-laser-i.webp';
import miningLaserIi from '@/assets/goods/mining-laser-ii.webp';
import salvagerI from '@/assets/goods/salvager-i.webp';
import missileLauncherI from '@/assets/goods/missile-launcher-i.webp';
import shieldExtenderI from '@/assets/goods/shield-extender-i.webp';
import warpScramblerI from '@/assets/goods/warp-scrambler-i.webp';
import surveyScannerI from '@/assets/goods/survey-scanner-i.webp';
import cargoScannerI from '@/assets/goods/cargo-scanner-i.webp';
import scanPinpointingI from '@/assets/goods/scan-pinpointing-i.webp';
import warpTunerI from '@/assets/goods/warp-tuner-i.webp';
import trackingComputerI from '@/assets/goods/tracking-computer-i.webp';
import trackingComputerIi from '@/assets/goods/tracking-computer-ii.webp';
import cargoExpanderI from '@/assets/goods/cargo-expander-i.webp';
import cargoExpanderIi from '@/assets/goods/cargo-expander-ii.webp';
import miningUpgradeI from '@/assets/goods/mining-upgrade-i.webp';
import hullReinforcementI from '@/assets/goods/hull-reinforcement-i.webp';
import warlordCore from '@/assets/goods/warlord-core.webp';
import darkSkyLens from '@/assets/goods/dark-sky-lens.webp';
import datacoreMechanical from '@/assets/goods/datacore-mechanical.webp';
import datacoreElectronic from '@/assets/goods/datacore-electronic.webp';
import datacoreStarship from '@/assets/goods/datacore-starship.webp';

const PICTURES: Readonly<Record<string, HullPicture>> = {
  'ferrock': { src: ferrock, width: 310, height: 261 },
  'corite': { src: corite, width: 236, height: 262 },
  'silisite': { src: silisite, width: 278, height: 261 },
  'platonite': { src: platonite, width: 274, height: 261 },
  'darkstone': { src: darkstone, width: 266, height: 261 },
  'hematite': { src: hematite, width: 244, height: 262 },
  'voidite': { src: voidite, width: 288, height: 261 },
  'ionite': { src: ionite, width: 290, height: 261 },
  'arkonite': { src: arkonite, width: 299, height: 261 },
  'crokitite': { src: crokitite, width: 260, height: 262 },
  'ferrite': { src: ferrite, width: 316, height: 241 },
  'silite': { src: silite, width: 316, height: 231 },
  'vexirite': { src: vexirite, width: 316, height: 239 },
  'isorium': { src: isorium, width: 316, height: 183 },
  'noxium': { src: noxium, width: 264, height: 261 },
  'fluxite': { src: fluxite, width: 316, height: 235 },
  'zyridium': { src: zyridium, width: 266, height: 261 },
  'megacite': { src: megacite, width: 268, height: 261 },
  'voidsteel': { src: voidsteel, width: 316, height: 241 },
  'morphite': { src: morphite, width: 282, height: 261 },
  'zydrine': { src: zydrine, width: 298, height: 261 },
  'hull-plate': { src: hullPlate, width: 316, height: 193 },
  'advanced-hull-plate': { src: advancedHullPlate, width: 316, height: 223 },
  'thruster-node': { src: thrusterNode, width: 316, height: 253 },
  'advanced-thruster-node': { src: advancedThrusterNode, width: 316, height: 253 },
  'condenser-coil': { src: condenserCoil, width: 194, height: 261 },
  'advanced-condenser-coil': { src: advancedCondenserCoil, width: 194, height: 261 },
  'sensor-cluster': { src: sensorCluster, width: 241, height: 261 },
  'mining-laser': { src: miningLaser, width: 316, height: 207 },
  'shield-emitter': { src: shieldEmitter, width: 186, height: 261 },
  'armor-honeycomb': { src: armorHoneycomb, width: 284, height: 261 },
  'reactor-lattice': { src: reactorLattice, width: 232, height: 261 },
  'targeting-bus': { src: targetingBus, width: 316, height: 189 },
  'pos-core': { src: posCore, width: 282, height: 261 },
  'mining-laser-i': { src: miningLaserI, width: 316, height: 231 },
  'mining-laser-ii': { src: miningLaserIi, width: 316, height: 239 },
  'salvager-i': { src: salvagerI, width: 282, height: 261 },
  'missile-launcher-i': { src: missileLauncherI, width: 283, height: 261 },
  'shield-extender-i': { src: shieldExtenderI, width: 248, height: 261 },
  'warp-scrambler-i': { src: warpScramblerI, width: 186, height: 261 },
  'survey-scanner-i': { src: surveyScannerI, width: 218, height: 261 },
  'cargo-scanner-i': { src: cargoScannerI, width: 274, height: 261 },
  'scan-pinpointing-i': { src: scanPinpointingI, width: 282, height: 264 },
  'warp-tuner-i': { src: warpTunerI, width: 210, height: 261 },
  'tracking-computer-i': { src: trackingComputerI, width: 236, height: 261 },
  'tracking-computer-ii': { src: trackingComputerIi, width: 260, height: 261 },
  'cargo-expander-i': { src: cargoExpanderI, width: 280, height: 261 },
  'cargo-expander-ii': { src: cargoExpanderIi, width: 316, height: 243 },
  'mining-upgrade-i': { src: miningUpgradeI, width: 316, height: 177 },
  'hull-reinforcement-i': { src: hullReinforcementI, width: 316, height: 209 },
  'warlord-core': { src: warlordCore, width: 302, height: 261 },
  'dark-sky-lens': { src: darkSkyLens, width: 174, height: 261 },
  'datacore-mechanical': { src: datacoreMechanical, width: 137, height: 261 },
  'datacore-electronic': { src: datacoreElectronic, width: 134, height: 261 },
  'datacore-starship': { src: datacoreStarship, width: 134, height: 261 },
};

const HULLS: Readonly<Record<string, ShipClass>> = {
  'ship-shuttle': 'shuttle',
  'ship-frigate': 'frigate',
  'ship-mining-frigate': 'mining-frigate',
  'ship-hauler': 'hauler',
  'ship-destroyer': 'destroyer',
  'ship-cruiser': 'cruiser',
  'ship-exhumer': 'exhumer',
  'ship-battleship': 'battleship',
  'ship-assault-frigate': 'frigate',
  'ship-covert-ops': 'frigate',
  'ship-command-destroyer': 'destroyer',
};

/** <summary>The picture of an ore, mineral, part, module, research core or built hull, or null for a resource that has none.</summary> */
export function goodPicture(resourceId: string): HullPicture | null {
  const hull = HULLS[resourceId];
  return hull ? hullPicture(hull, 0) : PICTURES[resourceId] ?? null;
}
