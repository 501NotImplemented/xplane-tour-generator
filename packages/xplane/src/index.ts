/**
 * `@xtour/xplane`: what the application knows about X-Plane itself — the
 * protocol of the companion plugin, the datarefs it reads, and where X-Plane
 * is installed. It holds no business logic about tours.
 */
export * from './plugin-protocol.constants';
export * from './plugin-messages';
export * from './dataref-registry';
export * from './installation';
export * from './scenery-packs';
export * from './scenery-folder';
export * from './ukrainian-airfields';
