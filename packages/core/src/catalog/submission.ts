/**
 * The pull request description for submitting a tour to a catalog
 * (Phase 4, "Publish flow"). It goes to GitHub, read by the catalog's
 * maintainers, so it is in English whatever the UI language; it tells
 * only what the tour itself says.
 */
import { testFlightResults } from '../flight/test-fly';
import { fileSlug } from '../tour/file-slug';
import { CheckSeverity, type CheckFinding } from '../tour/tour-check';
import type { Tour } from '../tour/tour-types';
import { CatalogPaths } from './catalog-types';

const IdPrefixLength = 8;

/**
 * Where the package goes in a catalog repository: the tour's name in
 * Latin letters, or (for a name in another script) the start of its id,
 * so the path reads the same in every URL and shell.
 */
export function catalogPackagePath(tour: Pick<Tour, 'name' | 'id'>): string {
  const slug = fileSlug(tour.name);
  const name = /^[a-z0-9-]+$/.test(slug) ? slug : `tour-${tour.id.slice(0, IdPrefixLength)}`;
  return `${CatalogPaths.toursFolder}/${name}.xtour`;
}

const MinutesPerHour = 60;

function findingLine(finding: CheckFinding): string {
  const leg = finding.leg === undefined ? '' : ` (leg ${finding.leg + 1})`;
  const values = Object.entries(finding.values ?? {})
    .map(([key, value]) => `${key} ${value}`)
    .join(', ');
  return `- \`${finding.code}\`${leg}${values === '' ? '' : `: ${values}`}`;
}

export function submissionText(tour: Tour, findings: readonly CheckFinding[]): string {
  const countries = [
    ...new Set(tour.stops.flatMap((stop) => (stop.isoCountry === null ? [] : [stop.isoCountry]))),
  ];
  const languages = Object.entries(tour.briefings ?? {})
    .filter(([, briefing]) => briefing.text.trim() !== '')
    .map(([language]) => language);
  const hours = (tour.totals.flightMinutes / MinutesPerHour).toFixed(1);
  const problems = findings.filter((finding) => finding.severity === CheckSeverity.problem);
  const notes = findings.filter((finding) => finding.severity === CheckSeverity.note);
  const flown = testFlightResults(tour);
  const lines = [
    `## ${tour.name} (v${tour.version})`,
    '',
    `- Route: ${tour.stops.map((stop) => stop.ident).join(' ')}`,
    `- ${tour.legs.length} legs, ${Math.round(tour.totals.totalNm)} NM, about ${hours} h of flying`,
    `- Aircraft class: ${tour.aircraft.classId}`,
    `- Countries: ${countries.join(', ') || 'none given'}`,
    `- Briefing languages: ${languages.join(', ') || 'none'}`,
    `- Author: ${tour.author.name ?? 'not given'}`,
    `- Package: \`${catalogPackagePath(tour)}\`, licence CC BY 4.0 (its LICENSE file)`,
    `- Tour id: \`${tour.id}\``,
    '',
    '### Check before publishing',
    '',
    ...(findings.length === 0
      ? ['Nothing found.']
      : [
          ...(problems.length === 0 ? [] : ['Problems:', ...problems.map(findingLine), '']),
          ...(notes.length === 0 ? [] : ['Notes:', ...notes.map(findingLine)]),
        ]),
    '',
    '### Test flights',
    '',
    ...(flown.length === 0
      ? ['Not test-flown.']
      : flown.map(
          (entry) => `- Leg ${entry.index + 1} ${entry.from}–${entry.to}: ${entry.outcome}`,
        )),
    '',
    '### Confirmations',
    '',
    '- [ ] I made this tour, or have the right to share it.',
    '- [ ] Its images and texts respect their sources’ licences.',
    '- [ ] It holds no content of IVAO, VATSIM or other organizations without their permission.',
    '',
  ];
  return lines.join('\n');
}

const Confirmations = [
  '### Confirmations',
  '',
  '- [ ] I made these tours, or have the right to share them.',
  '- [ ] Their images and texts respect their sources’ licences.',
  '- [ ] They hold no content of IVAO, VATSIM or other organizations without their permission.',
  '',
];

/**
 * One pull request description for every tour of a series (plan,
 * section 13): a line per tour with its package, and the problems of
 * each tour's check.
 */
export function seriesSubmissionText(
  name: string,
  tours: readonly { readonly tour: Tour; readonly findings: readonly CheckFinding[] }[],
): string {
  const lines = [
    `## Series: ${name} (${tours.length} tours)`,
    '',
    '| Tour | Route | Legs | NM | Package | Problems |',
    '| --- | --- | --- | --- | --- | --- |',
    ...tours.map(({ tour, findings }) => {
      const problems = findings
        .filter((finding) => finding.severity === CheckSeverity.problem)
        .map((finding) => `\`${finding.code}\``);
      return (
        `| ${tour.name} | ${tour.stops.map((stop) => stop.ident).join(' ')} | ` +
        `${tour.legs.length} | ${Math.round(tour.totals.totalNm)} | ` +
        `\`${catalogPackagePath(tour)}\` | ${problems.join(', ') || 'none'} |`
      );
    }),
    '',
    `Aircraft classes: ${[...new Set(tours.map(({ tour }) => tour.aircraft.classId))].join(', ')}. ` +
      'Licence CC BY 4.0 (each package’s LICENSE file).',
    '',
    ...Confirmations,
  ];
  return lines.join('\n');
}
