# Adding a tour

1. In the application, open the tour, fix what **Check before
   publishing** lists as problems, and fill in the author.
2. Open **Submit to a catalog**: save the `.xtour` package and copy the
   pull request description.
3. Fork this repository, put the package under `tours/` at the path the
   application shows, and rebuild `index.json`:

   ```sh
   npx tsx apps/cli/src/main.ts catalog <path-to-your-fork>
   ```

4. Open a pull request with the copied description and tick the
   confirmations. CI checks the package and the index; a maintainer
   reviews and merges.

A newer version of a tour keeps the same tour id and a higher version
number (the application raises it on each route change); replace the old
package file with the new one.

## Rules

- Share only tours you made or have the right to share; images and
  briefing texts must respect their sources' licences. Packages are
  CC BY 4.0.
- No content of IVAO, VATSIM or other organizations (tours, briefings,
  badges) without the owner's permission; their names and logos are not
  used as branding. Your own tours on the same routes are welcome.
- Tours over airspace closed to civil traffic in reality stay marked as
  simulation-only.
- Maintainers may delist a tour that breaks these rules or is reported
  as broken.
