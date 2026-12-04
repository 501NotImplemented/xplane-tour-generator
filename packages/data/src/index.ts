/**
 * `@xtour/data`: the data the application reads and keeps. X-Plane's
 * `apt.dat` is the primary airport source (plan, section 5); the SQLite
 * database, its migrations and the importers live here too.
 */
export * from './apt-dat/apt-dat.constants';
export * from './apt-dat/apt-dat-types';
export * from './apt-dat/apt-dat-parser';
