/**
 * The three test tours, ready in the library (plan, section 4, "Test tour
 * presets"): once the airport database is ready, each preset is generated
 * and its first candidate saved as a tour, named in the UI language. Its
 * name and text in every installed language go into the briefings, so a
 * page or booklet in another language shows its own (and never one left
 * untranslated); the single-language description stays empty.
 *
 * Each preset is added once. A small file in the data folder remembers which
 * were added, so a test tour the pilot deleted does not come back. A preset
 * the database cannot generate (no X-Plane airports there yet) is tried
 * again on the next start.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TestPresets, type TestPresetId, type TourBriefing } from '@xtour/core';
import { CompleteGeneratorRequest, GenerateCandidatesInput } from './api-inputs';
import type { TourApi } from './tour-api';

export interface TestTourText {
  readonly name: string;
  readonly description: string;
}

/** A test tour's name and text by language code. */
export type TestTourTexts = Readonly<Record<string, TestTourText>>;

const briefingsOf = (texts: TestTourTexts): Record<string, TourBriefing> =>
  Object.fromEntries(
    Object.entries(texts).map(([language, text]) => [
      language,
      { title: text.name, text: text.description },
    ]),
  );

/** The tag of the test tours, to find them in the library. */
export const TestTourTag = 'test';

const MarkerIndentation = 2;

interface Marker {
  readonly added: readonly string[];
}

async function readMarker(file: string): Promise<Set<string>> {
  try {
    const marker = JSON.parse(await readFile(file, 'utf8')) as Partial<Marker>;
    return new Set(Array.isArray(marker.added) ? marker.added : []);
  } catch {
    return new Set();
  }
}

async function writeMarker(file: string, added: ReadonlySet<string>): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  const marker: Marker = { added: [...added].sort() };
  await writeFile(temporary, `${JSON.stringify(marker, null, MarkerIndentation)}\n`, 'utf8');
  await rename(temporary, file);
}

/**
 * Adds the test tours not added before. Answers the presets it added now.
 * `markerFile` remembers them between starts.
 */
export async function addTestTours(
  api: TourApi,
  text: (id: TestPresetId) => TestTourText,
  markerFile: string,
  texts?: (id: TestPresetId) => TestTourTexts,
): Promise<TestPresetId[]> {
  const added = await readMarker(markerFile);
  const now: TestPresetId[] = [];
  for (const preset of TestPresets) {
    if (added.has(preset.id)) continue;
    const result = api.generateCandidates(GenerateCandidatesInput.parse(preset.request));
    if (result.problem !== undefined || result.candidates.length === 0) continue;
    const { name, description } = text(preset.id);
    const { tour } = await api.saveTour({
      name,
      description: texts === undefined ? description : '',
      tags: [TestTourTag],
      request: CompleteGeneratorRequest.parse(result.request),
      rank: 1,
    });
    if (texts !== undefined) {
      await api.updateTour({ id: tour.id, briefings: briefingsOf(texts(preset.id)) });
    }
    added.add(preset.id);
    now.push(preset.id);
  }
  if (now.length > 0) await writeMarker(markerFile, added);
  return now;
}

/**
 * Test tours saved before they had briefings carry their text in one
 * language as the description: each is given its briefings in every
 * language, and the description is emptied. Answers the tours changed.
 */
export async function localizeTestTours(
  api: TourApi,
  texts: (id: TestPresetId) => TestTourTexts,
): Promise<string[]> {
  const changed: string[] = [];
  const { tours } = await api.listTours({ tag: TestTourTag });
  for (const summary of tours) {
    const { tour } = await api.getTour({ id: summary.id });
    if (tour.briefings !== undefined || tour.description === '') continue;
    const preset = TestPresets.find((candidate) =>
      Object.values(texts(candidate.id)).some((text) => text.description === tour.description),
    );
    if (preset === undefined) continue;
    await api.updateTour({
      id: tour.id,
      description: '',
      briefings: briefingsOf(texts(preset.id)),
    });
    changed.push(tour.id);
  }
  return changed;
}
