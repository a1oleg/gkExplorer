# gkExplorer

gkExplorer is the renamed `drawio-inspector` repository. It contains:

- a read-only draw.io coordinate explorer with a JavaScript API, CLI and stdio
  MCP server;
- the relocated graphKoda VS Code extension, now focused on process diagrams;
- two source-backed Telegram `userUpdate` process diagrams generated from
  ProcessModel v0 logic.

## VS Code extension

The extension lives in [`extension/`](extension/) and is packaged as
`local.gk-explorer`. Its sidebar exposes **only two buttons**:

- **Нарисовать userUpdate — macOS** — macOS/Swift reference process;
- **Нарисовать userUpdate — TS** — Telegram web/TypeScript legacy process.

Each click builds a real editable draw.io file in the active gkExplorer workspace
and opens it with the Draw.io extension:

- [`diagrams/userUpdate-macos.drawio`](diagrams/userUpdate-macos.drawio)
- [`diagrams/userUpdate-ts.drawio`](diagrams/userUpdate-ts.drawio)

The old sidebar buttons (Fisher-Yates, project function list, runtime analysis,
stub app, helpers segment and refresh) were removed from the view. Legacy helper
modules remain in `extension/` for compatibility with graphKoda checkouts, but
they are not exposed in the sidebar.

```powershell
npm run extension:test
npm run extension:package
npm run diagrams:user-update
```

The extension reads the actual ProcessModel v0 JSON bundled in
`extension/processes/`; it does not re-extract source code when drawing. The
diagrams show the normalized states, ordered logic steps and alignment status:
`CORE`, `macOS ONLY`, `TS ONLY`, plus the Jaccard score and evidence counts.

## Telegram userUpdate process diagrams

Both diagrams come from the logic-only alignment pilot:

- macOS/Swift reference: 6 logic atoms, 5 state slots;
- Telegram TS legacy: 7 logic atoms, 3 state slots;
- shared core, present on both sides: 4 atoms;
- reference-only: story subscription reconciliation and presence update;
- legacy-only: identity validation, undefined-field cleanup and deep-equal username skip;
- all-atoms Jaccard 0.4444, required-core coverage 100% / 100%.

The shared atoms are `guard.min_preserves_full`,
`transform.merge_user_snapshot`, `conditional.contact_update` and
`effect.persist_user_record`. Alignment reads only those semantic atom ids;
function names, file names and AST labels do not enter the score.

The committed diagrams are validated through gkExplorer's own draw.io engine:
macOS has 6 orthogonal flow edges and TS has 7, zero findings for the full core
rule set in rendered mode, and only engine-generated routes reported by
`compare_geometry`.

```powershell
node src/cli.mjs validate_diagram --file diagrams/userUpdate-macos.drawio --mode rendered
node src/cli.mjs validate_diagram --file diagrams/userUpdate-ts.drawio --mode rendered
```

## Draw.io inspector

A thin, read-only coordinate explorer for draw.io diagrams. It exposes stored and
draw.io-runtime geometry through a JavaScript API, CLI and stdio MCP server. It
does not read screenshots, classify collisions or prescribe layout fixes.

### Why

A layout pipeline can leave most placement and routing to draw.io, then inspect
the result without paying for pixel-based image analysis:

1. A caller supplies a bounded set of relevant cells or a coordinate region.
2. The inspector returns rectangles, text bounds, edge routes and sampled shape
   contours from XML or the local draw.io runtime.
3. The caller applies its own project-specific collision, clearance and layout
   rules.
4. Only the elements selected by that policy are sent back with strict placement
   or routing constraints.

This boundary is intentional. The MCP server is an observation layer, not a
collision library or an automatic repair engine. It does no unbounded all-pairs
search. Candidate generation, spatial indexes and remediation policy belong to
the orchestrating pipeline.

Every response states `inspectionBasis.kind: "coordinates"`, the coordinate
source, and `screenshotsUsed: false`.

### Coordinate sources

- `xml` reads stored `mxGeometry`, including nested parents, relative vertices,
  offsets and explicit waypoints. It is fast and needs no browser. XML waypoints
  are not claimed to be the final routed path.
- `rendered` executes a trusted local `viewer.min.js` in headless Chrome and reads
  draw.io runtime cell states: absolute bounds, final edge points, text bounds,
  visible terminals and sampled contours.
- `compare_geometry` reports factual deltas between the two sources.

No remote viewer is downloaded. The browser context blocks network requests, so
remote fonts, images, plugins and stencils are not loaded. Built-in shapes and
inline SVG images are supported.

## Setup

Requires Node.js 22+. XML mode has no browser dependency.

```powershell
npm ci
npm test
```

Rendered mode requires Google Chrome and a local draw.io `viewer.min.js`. On
Windows the installed `hediet.vscode-drawio` extension is detected automatically.
Alternatively set `DRAWIO_VIEWER_PATH` to its absolute path. Set
`DRAWIO_BROWSER_CHANNEL` to choose another installed Playwright browser channel
(default: `chrome`).

## MCP

```json
{
  "mcpServers": {
    "gkExplorer": {
      "command": "node",
      "args": ["C:/GitHub/gkExplorer/src/mcp.mjs"]
    }
  }
}
```

The included `.vscode/mcp.json` is an equivalent workspace example. Legacy
`drawio-inspector`/`drawio-inspector-mcp` bin aliases remain available alongside
the new `gk-explorer` names.

### Tools

- `inspect_element` returns facts for one `cellId` or `stableId`. A repeated
  stable ID may match several visual cells.
- `inspect_elements` accepts up to 200 explicit `{cellId}` / `{stableId}`
  selectors and returns one deduplicated bounded result.
- `inspect_region` discovers cells intersecting either an explicit
  `{x,y,width,height}` rectangle or a padded rectangle around supplied selectors.
- `inspect_model` returns the portable `diagram-model/v1` representation.
- `validate_geometry` runs the portable geometry rule set over DiagramModel.
- `validate_diagram` runs the full declarative rule registry with optional
  `ruleIds`, `profile` and `options`.
- `compare_geometry` compares stored and runtime geometry for an optional bounded
  set; without selectors it compares the page.

All tools are read-only. `limit` bounds returned items. `page` is zero-based.
Sampled contour points are omitted by default; request `includeContours: true`
only for the bounded candidate set that needs shape-level precision.
The process can read files available to its OS user; MCP registration is not a
filesystem sandbox.

Example batch request:

```json
{
  "file": "C:/diagrams/example.drawio",
  "mode": "rendered",
  "selectors": [
    { "cellId": "edge-17" },
    { "stableId": "code:payment-service" }
  ]
}
```

The response contains raw evidence such as:

```json
{
  "inspectionBasis": {
    "kind": "coordinates",
    "source": "drawio-runtime-cell-state",
    "screenshotsUsed": false
  },
  "elements": [
    { "cellId": "edge-17", "route": [{ "x": 120, "y": 80 }] },
    { "cellId": "node-4", "bounds": { "x": 180, "y": 60, "width": 120, "height": 50 } }
  ]
}
```

Whether that route collides with that node is deliberately a decision for the
consumer's validation profile.

## CLI

```powershell
node src/cli.mjs inspect_element --file C:/diagrams/example.drawio --cellId n6
node src/cli.mjs inspect_elements --file C:/diagrams/example.drawio --mode rendered --selectors '[{"cellId":"e10"},{"cellId":"n6"}]'
node src/cli.mjs inspect_region --file C:/diagrams/example.drawio --region '{"x":100,"y":50,"width":500,"height":300}'
node src/cli.mjs inspect_model --file C:/diagrams/example.drawio --limit 100
node src/cli.mjs validate_geometry --file C:/diagrams/example.drawio --mode rendered
node src/cli.mjs validate_diagram --file C:/diagrams/example.drawio --mode rendered --ruleIds edge-crosses-node --options "{\"rowGroups\":[]}"
node src/cli.mjs compare_geometry --file C:/diagrams/example.drawio --cellId e10
```

All commands print JSON.

## Diagram Model and Rules

`src/model.mjs` normalizes XML and rendered evidence into `diagram-model/v1`.
Rules consume this model and never parse XML themselves. `src/rules.mjs` is the
executable rule registry: each rule has an id, severity, check and evidence.
`validate_diagram` accepts `ruleIds` and per-profile `options`; a finding carries
`rule`, `ruleId`, `severity`, participants and evidence.

Portable rules include geometry checks (`route-unresolved`,
`non-orthogonal-segment`, `edge-crosses-node`, `text-outside-bounds`), parser
facts (`missing-terminal`, `edge-relative-child-requires-engine`), declarative
`position-constraint`, `group-children-in-row`, `edge-center-gap` and
`route-over-free-horizontal-corridors`. Position/row/corridor rules are driven
by profile options, so project-specific expectations stay data while the rule
implementation stays shared.

## Accuracy and limits

Runtime SVG contours are sampled at roughly two-unit intervals and capped at
1024 points. For inline SVG images, the largest closed filled path is used.
Transforms, clipping, disjoint components and holes are not resolved and carry a
caveat. Unsupported shapes expose their bounding rectangle with `bounds-only`
accuracy. Text is represented by rectangles, not glyph outlines. Edge-relative
children require rendered mode for authoritative positions.

Inputs are limited to 32 MiB and 15,000 cells per page. DTD/entity declarations,
invalid coordinates, duplicate IDs, missing parents and parent cycles fail
explicitly. Runtime geometry is cached by content hash, page and viewer mtime,
with at most three entries per process.

This is a geometry inspector, not a proof of diagram correctness. It does not
infer execution semantics, family axes, permitted port sharing or
project-specific clearances. Those policies should become explicit validation
profiles, not name heuristics. Frame/group rectangles are not treated as solid
obstacles.

## Verification

`npm test` covers compressed and uncompressed pages, nested and relative
coordinates, invalid documents, bounded batch and region queries, runtime routes,
contours, XML/runtime comparison, the MCP stdio client, the Portable DiagramModel
rules and the committed userUpdate process diagrams. `npm run extension:test`
covers the two-button manifest, Loom-independent ProcessModel rendering,
deterministic draw.io output and the absence of the old sidebar buttons.

No credentials, editor profile or browser cache are committed.
