// The printer profile (design §10 step 2, research §5.3): one generic gantry,
// kept apart from designs. It also holds the process settings (C19): prime,
// skirt, end moves, speeds, minimum layer time, flow and the refill reservoir.
//
// The values are a draft, not tested on a printer (D4). No template ever holds
// a heater code: clay printers have no hot end to wait for.

import { isObject, num, pick } from './design.js';
import { setAt, valueAt } from './patch.js';

/** Pause command per firmware (research §3.5). */
export const PAUSE_COMMANDS = { marlin: 'M0', rrf: 'M226', klipper: 'PAUSE' };
/** E-mode command (works under G90 on all three firmwares). */
export const E_MODE_COMMANDS = { relative: 'M83', absolute: 'M82' };

const SPEED = { min: 1, max: 500, step: 1 };

/** Every number of the profile, by its path, with its range. */
export const PRINTER_LIMITS = Object.freeze({
  'machine.bedWidthMm': { min: 50, max: 3000, step: 1 },
  'machine.bedDepthMm': { min: 50, max: 3000, step: 1 },
  'machine.maxHeightMm': { min: 20, max: 3000, step: 1 },
  'extrusion.feedDiameterMm': { min: 0.5, max: 50, step: 0.01 },
  'extrusion.eScale': { min: 0.05, max: 20, step: 0.01 },
  // Extra clay in the base infill, so the floor seals; 1 is none.
  'extrusion.baseFlow': { min: 1, max: 1.5, step: 0.01 },
  'prime.volumeMm3': { min: 0, max: 100000, step: 10 },
  'prime.parkX': { min: -3000, max: 3000, step: 1 },
  'prime.parkY': { min: -3000, max: 3000, step: 1 },
  // The prime travels to the park point at park Z: at 0 it would drag the nozzle over the bed.
  'prime.parkZ': { min: 2, max: 3000, step: 1 },
  'prime.liftMm': { min: 0, max: 500, step: 1 },
  'skirt.offsetMm': { min: 0, max: 200, step: 0.5 },
  'skirt.loops': { min: 0, max: 10, step: 1 },
  // The end lift also sets the refill park height above the print. The head
  // crosses the pot after both (G28 X Y, the travel to the park point), so it
  // must clear the rim it has just printed.
  'end.liftMm': { min: 5, max: 500, step: 1 },
  'end.wipeMm': { min: 0, max: 100, step: 1 },
  'speeds.wallMmS': SPEED,
  'speeds.baseMmS': SPEED,
  'speeds.travelMmS': SPEED,
  'speeds.zMmS': SPEED,
  'speeds.minSpeedMmS': SPEED,
  'speeds.minLayerTimeS': { min: 0, max: 600, step: 1 },
  reservoirMl: { min: 0, max: 100000, step: 10 },
  usableFraction: { min: 0.1, max: 1, step: 0.01 },
});
// The fields that are one of a few words, and those that are free text.
const OPTIONS = {
  status: ['verified', 'community', 'draft'],
  'machine.origin': ['frontLeft', 'centre'],
  'machine.firmware': Object.keys(PAUSE_COMMANDS),
  'extrusion.eMode': Object.keys(E_MODE_COMMANDS),
};
const TEXTS = ['id', 'name', 'templates.start', 'templates.end', 'templates.refill'];

const DEFAULT = {
  schema: 'vasecreator/printer',
  version: 1,
  id: 'generic-gantry',
  name: 'Generic gantry',
  status: 'draft',
  machine: { bedWidthMm: 300, bedDepthMm: 300, origin: 'frontLeft', maxHeightMm: 400, firmware: 'marlin' },
  extrusion: { eMode: 'relative', feedDiameterMm: 3.1, eScale: 1, baseFlow: 1.1 },
  prime: { volumeMm3: 300, parkX: 0, parkY: -130, parkZ: 20, liftMm: 50 },
  skirt: { offsetMm: 15, loops: 1 },
  end: { liftMm: 10, wipeMm: 10 },
  speeds: { wallMmS: 25, baseMmS: 20, travelMmS: 40, zMmS: 10, minLayerTimeS: 20, minSpeedMmS: 8 },
  reservoirMl: 0,
  usableFraction: 0.85,
  templates: {
    start: 'G21\nG90\n{e_mode_cmd}\nG28\nG92 E0',
    // Home X and Y only: homing Z at the end would drive the nozzle into the pot.
    end: 'G28 X Y\nM84',
    refill: [
      '; Refill {refill_index} of {refill_count}',
      'G1 Z{park_z} F{z_f}',
      'G1 X{park_x} Y{park_y} F{travel_f}',
      '{pause_cmd}',
      '{prime}',
      'G1 X{resume_x} Y{resume_y} F{travel_f}',
      'G1 Z{resume_z} F{z_f}',
    ].join('\n'),
  },
};

/** @returns {object} a fresh copy of the generic gantry profile */
export function defaultPrinter() {
  return structuredClone(DEFAULT);
}

/**
 * Fills defaults and clamps ranges. Never throws on missing fields.
 * @param {unknown} json
 * @returns {object} a new, normalised printer profile
 * @throws {TypeError} when json is not a printer profile
 */
export function normalisePrinter(json) {
  if (json === undefined || json === null) return defaultPrinter();
  if (!isObject(json)) throw new TypeError('Not a printer profile: expected an object');
  if (json.schema !== undefined && json.schema !== DEFAULT.schema) throw new TypeError(`Not a printer profile: schema ${json.schema}`);
  const printer = defaultPrinter();
  // Each field as it was sent where that can be read, else its default.
  const read = (path, make) => setAt(printer, path, make(valueAt(json, path), valueAt(printer, path)));
  for (const [path, limit] of Object.entries(PRINTER_LIMITS)) read(path, (v, usual) => num(v, usual, limit, path === 'skirt.loops'));
  for (const [path, options] of Object.entries(OPTIONS)) read(path, (v, usual) => pick(v, options, usual));
  for (const path of TEXTS) read(path, (v, usual) => (typeof v === 'string' ? v : usual));
  printer.name ||= DEFAULT.name;
  return printer;
}

/** "Generic gantry (draft, not tested on a printer)" */
export function printerLabel(printer) {
  return printer.status === 'draft' ? `${printer.name} (draft, not tested on a printer)` : printer.name;
}
