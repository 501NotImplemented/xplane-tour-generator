/**
 * `@xtour/platform`: everything that differs between operating systems, behind
 * small interfaces. Business logic never imports `node:os` or tests
 * `process.platform`; it receives what it needs from here (plan, section 2).
 */
export * from './platform';
export * from './app-directories';
export * from './ui-window';
export * from './open-link';
export * from './print-to-pdf';
export * from './little-navmap';
export * from './xplane-logbook-reader';
export * from './lnm-logbook-reader';
export * from './path-picker';
export * from './archive/archive.constants';
export * from './archive/archive-error';
export * from './archive/archive-tools';
export * from './archive/archive';
