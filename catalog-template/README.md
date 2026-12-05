# X-Plane tour catalog

Tours for [X-Plane Tour Generator](https://github.com/501NotImplemented/xplane-tour-generator),
shared by their authors. Each tour is one `.xtour` package under `tours/`;
`index.json` lists them with their checksums.

## Following this catalog

In the application, open **Catalog** and download the tours you like.
The application follows this catalog by default; its address is

```
https://raw.githubusercontent.com/501NotImplemented/xplane-tours/main/index.json
```

Another catalog in the same format is added there by the address of its
`index.json`. A downloaded tour works
offline; a newer version in the catalog can replace it and keeps the
progress of the legs that did not change.

## Format

`index.json`:

| Field                     | Meaning                                                                                                                                                                                                                                                                                   |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`, `formatVersion` | `"xtour-catalog"`, `1`                                                                                                                                                                                                                                                                    |
| `name`                    | The catalog's name, shown in the application                                                                                                                                                                                                                                              |
| `generatedAt`             | When the index was built                                                                                                                                                                                                                                                                  |
| `tours[]`                 | One entry per package: id, version, name, titles by language, description, authors, licence, briefing languages, countries, aircraft class, tour type, route, legs, total NM, flight minutes, days, tags, `updatedAt`, and `package` (`path` relative to `index.json`, `sha256`, `bytes`) |

The application downloads a package only when the user asks, and keeps
it only when its size and SHA-256 match the index.

The index is built from the packages, never by hand:

```sh
npx tsx apps/cli/src/main.ts catalog <path-to-this-repository>
```

(run in a checkout of the application). CI runs the same command with
`--check` on every pull request.

See [CONTRIBUTING.md](CONTRIBUTING.md) to add a tour.
