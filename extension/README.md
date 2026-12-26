# gkExplorer VS Code extension

`gkExplorer` is the relocated graphKoda VS Code explorer. Its sidebar is now a
focused process explorer with **two buttons**:

- **Нарисовать userUpdate — macOS** — builds the macOS/Swift reference process
  diagram for the Telegram `user.update` logic;
- **Нарисовать userUpdate — TS** — builds the legacy Telegram web/TypeScript
  process diagram for the same logic.

Both buttons write a real, editable `.drawio` file into the active gkExplorer
workspace under `diagrams/` and open it with the Draw.io VS Code extension
(falling back to the normal text editor):

- `diagrams/userUpdate-macos.drawio`
- `diagrams/userUpdate-ts.drawio`

The diagrams are generated from the source-backed ProcessModel v0 JSON bundled
in `processes/`. No function or file names participate in alignment: both
diagrams render the same semantic atoms (`CORE`), plus each platform's explicit
extensions (`macOS ONLY` / `TS ONLY`) and the normalized state slots.

The old sidebar actions (Fisher-Yates, project function list, runtime analysis,
interactive stub app, helpers segment, refresh) are no longer shown. The
legacy graphKoda helper modules remain in this folder for compatibility, but
the active sidebar exposes only the two process diagram commands.

## Development

```powershell
# from the gkExplorer repository root
npm test
npm run extension:test
npm run diagrams:user-update
npx @vscode/vsce package --cwd extension
```

The generated diagrams are committed under `diagrams/` and can be inspected or
validated with the repository's own draw.io inspector:

```powershell
node src/cli.mjs validate_diagram --file diagrams/userUpdate-macos.drawio --mode rendered --ruleIds route-unresolved,non-orthogonal-segment,edge-crosses-node,text-outside-bounds
node src/cli.mjs validate_diagram --file diagrams/userUpdate-ts.drawio --mode rendered --ruleIds route-unresolved,non-orthogonal-segment,edge-crosses-node,text-outside-bounds
```
