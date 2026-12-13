# Branches and releases

```text
main                  released code; every push to it publishes a release
release/<version>     the next release, e.g. release/0.2.0
fix/<name>            one fix, branched from the release branch
feature/<name>        one feature, branched from the release branch
```

## A fix or a feature

1. Branch from the release branch: `git switch -c fix/<name> release/<version>`.
2. Commit the change with its tests, and add a line for it to the
   version's section of `CHANGELOG.md`.
3. `npm run check`, then merge it into the release branch with
   `git merge --no-ff fix/<name>`, push the release branch and delete the
   fix branch.

## A release

1. A minor release starts a new branch from main,
   `release/<major>.<minor+1>.0`, whose first commit sets the version: in
   every `package.json` (`npm version <version> --no-git-tag-version
--workspaces --include-workspace-root`) and in
   `packages/core/src/application.constants.ts`. A patch release works the
   same way with `<major>.<minor>.<patch+1>`.
2. When the release branch is done, merge it into main with
   `git merge --no-ff release/<version>` and push main.
3. CI builds the Windows zip on a Windows runner and the Linux tarball
   on an Ubuntu runner (`npm run package` makes the archive of the
   platform it runs on), starts the Linux binary once to check that it
   serves the page, and publishes the GitHub release `v<version>` with
   both archives and the version's section of `CHANGELOG.md` as its
   notes. A version already released is not published again.

The release carries:

- `XTourGenerator-<version>-windows.zip`: `XTourGenerator.exe` with the
  Windows plugin, `XTourTray.exe` (the tray icon, started by the program
  from beside it, not embedded: antivirus behaviour checks flag a program
  that writes another one to disk and starts it), `README.txt`,
  `THIRD-PARTY-NOTICES.txt`.
- `XTourGenerator-<version>-linux.tar.gz`: a folder
  `XTourGenerator-<version>/` with `xtour-generator` (x86-64, the Linux
  plugin inside), `README.txt`, `THIRD-PARTY-NOTICES.txt`.

Not yet checked on Linux by hand: the path picker (Windows-only, it
refuses on Linux), printing a booklet to PDF with Chrome or Chromium,
reading X-Plane's logbooks, Little Navmap's paths, and the plugin
running in X-Plane on Linux.

CI checks every branch the same way, including that `CHANGELOG.md` has a
section for the version in `package.json`.
