/**
 * Small conversions of the Simulator card, kept apart from the component so
 * they can be tested without a browser.
 */
import type { XPlaneAircraft } from '@xtour/core';

const XPlaneVersionMajorDivisor = 1000;
const XPlaneVersionMinorDivisor = 100;
const XPlaneVersionPatchDivisor = 10;

/**
 * XPLMGetVersions packs major·1000 + minor·100 + patch·10 + release:
 * 12441 is 12.4.4 release 1 (seen in X-Plane 12.4.4), 11550 is 11.55.
 */
export function formatXPlaneVersion(version: number): string {
  const major = Math.floor(version / XPlaneVersionMajorDivisor);
  const minor = Math.floor((version % XPlaneVersionMajorDivisor) / XPlaneVersionMinorDivisor);
  const patch = Math.floor((version % XPlaneVersionMinorDivisor) / XPlaneVersionPatchDivisor);
  return `${major}.${minor}.${patch}`;
}

/**
 * "C172 · N172SP"; without a type designator, the .acf file's name
 * ("Cessna_172SP"), since many authors leave acf_ICAO empty.
 */
export function aircraftLabel(aircraft: XPlaneAircraft): string {
  const file = aircraft.relativePath.split(/[\\/]/).pop() ?? '';
  const type = aircraft.icao.trim() || file.replace(/\.acf$/i, '');
  return [type, aircraft.tailNumber.trim()].filter((part) => part !== '').join(' · ');
}
