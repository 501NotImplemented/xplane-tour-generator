# Working on the X-Plane Tour Generator

How to build, test and release: [docs/development.md](docs/development.md)
and [docs/releasing.md](docs/releasing.md).

## Update the documentation at the end

A change is not done until its documentation is updated as well. Every
change updates it as its last step, in the same branch, before the merge.
A CHANGELOG line alone is not enough:

- `CHANGELOG.md`: a line under the release branch's version.
- `docs/help/*.md` and `README.md`: wherever the feature is described to
  the pilot. Search them for the feature's name.
- `docs/features/*.md`: the feature's design notes, if it has a page.
- `.claude/skills/xplane-tour-planning/SKILL.md` and the MCP tool
  descriptions (`apps/cli/src/mcp-server.ts`), when what the MCP server
  does changes.
- The owner's product plan, kept outside the repository (ask the owner
  for its path if you do not know it): what was done, what is left, and
  what was not tried.

When a document does not need a change, check it anyway and say so.
