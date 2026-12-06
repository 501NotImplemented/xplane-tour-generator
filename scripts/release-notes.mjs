// The release notes of the version in package.json: its section of
// CHANGELOG.md, from its "## <version>" heading to the next "## " heading.
// CI checks every branch with it, so a release branch cannot reach main
// without notes, and the release job publishes them.
//
//   node scripts/release-notes.mjs              print the notes
//   node scripts/release-notes.mjs notes.md     write them to a file
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n');

const lines = changelog.split('\n');
const heading = new RegExp(`^## \\[?${version.replaceAll('.', '\\.')}\\]?(\\s|$)`);
const start = lines.findIndex((line) => heading.test(line));
if (start === -1) fail(`CHANGELOG.md has no "## ${version}" section.`);
const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
const notes = lines
  .slice(start + 1, end === -1 ? undefined : end)
  .join('\n')
  .trim();
if (notes === '') fail(`The "## ${version}" section of CHANGELOG.md is empty.`);

const output = process.argv[2];
if (output) writeFileSync(output, `${notes}\n`);
else console.log(notes);

function fail(message) {
  console.error(message);
  process.exit(1);
}
