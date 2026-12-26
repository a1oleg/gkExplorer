'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { DOMParser } = require('@xmldom/xmldom');
const {
  PROCESS_ACTIONS,
  buildUserUpdateDiagram,
  loadUserUpdateBundle,
  writeUserUpdateDiagram,
} = require('./processDiagram');

const extensionPath = __dirname;

test('manifest exposes only the two new gkExplorer process buttons', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(extensionPath, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'gk-explorer');
  assert.equal(pkg.displayName, 'gkExplorer');
  assert.deepEqual(pkg.contributes.commands.map(command => command.command), PROCESS_ACTIONS.map(action => action.command));
  assert.deepEqual(pkg.contributes.views.gkExplorer.map(view => view.id), ['gkExplorer.processes']);
  assert.deepEqual(pkg.activationEvents.filter(event => event.startsWith('onCommand:')).sort(), PROCESS_ACTIONS.map(action => `onCommand:${action.command}`).sort());
  assert.equal(pkg.contributes.menus, undefined);
});

test('bundled ProcessModels are the real user.update logic models', () => {
  const macos = loadUserUpdateBundle(extensionPath, 'macos');
  const ts = loadUserUpdateBundle(extensionPath, 'ts');
  assert.equal(macos.model.processKey, 'user.update');
  assert.equal(ts.model.processKey, 'user.update');
  assert.equal(macos.model.platform, 'macos-swift');
  assert.equal(ts.model.platform, 'web-ts-legacy');
  assert.deepEqual(macos.alignment.requiredCore.atoms.sort(), [
    'conditional.contact_update',
    'effect.persist_user_record',
    'guard.min_preserves_full',
    'transform.merge_user_snapshot',
  ]);
  assert.equal(macos.alignment.requiredCore.converged, true);
  assert.deepEqual(macos.alignment.referenceOnlyAtoms.sort(), ['effect.reconcile_story_subscriptions', 'effect.update_presence']);
  assert.deepEqual(ts.alignment.legacyOnlyAtoms.sort(), [
    'cleanup.omit_undefined_fields', 'guard.skip_equal_usernames', 'validation.require_identity',
  ]);
});

test('both buttons produce well-formed, distinct process diagrams with aligned core atoms', () => {
  for (const side of ['macos', 'ts']) {
    const diagram = buildUserUpdateDiagram(extensionPath, side);
    const bundle = loadUserUpdateBundle(extensionPath, side);
    const document = new DOMParser({ onError: message => { throw new Error(message); } }).parseFromString(diagram.xml, 'text/xml');
    const cells = [...document.getElementsByTagName('mxCell')];
    const ids = new Set(cells.map(cell => cell.getAttribute('id')));
    assert.equal(ids.size, cells.length);
    const edges = cells.filter(cell => cell.getAttribute('edge') === '1');
    assert.equal(edges.length, bundle.model.steps.length);
    for (const edge of edges) {
      assert(ids.has(edge.getAttribute('source')));
      assert(ids.has(edge.getAttribute('target')));
    }
    const stableIds = cells.map(cell => cell.getAttribute('stableId')).filter(Boolean);
    assert(stableIds.some(id => id.endsWith(':title')));
    assert(stableIds.some(id => id.endsWith(':footer')));
    assert(stableIds.some(id => id.endsWith(':trigger')));
    assert(stableIds.some(id => id.endsWith(side === 'macos'
      ? ':step:1:guard.min_preserves_full'
      : ':step:1:validation.require_identity')));
    assert(stableIds.some(id => id.endsWith(':state:UserRecord')));
    assert(diagram.xml.includes('CORE'));
    assert(diagram.xml.includes(`Jaccard ${bundle.alignment.scores.allAtomsJaccard}`));
  }
  const macos = buildUserUpdateDiagram(extensionPath, 'macos');
  const ts = buildUserUpdateDiagram(extensionPath, 'ts');
  assert.notEqual(macos.xml, ts.xml);
  assert(macos.xml.includes('macOS ONLY'));
  assert(ts.xml.includes('TS ONLY'));
  assert(macos.xml.includes('story'));
  assert(ts.xml.includes('omit_undefined_fields'));
});

test('writeUserUpdateDiagram writes deterministic editable drawio files', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'gkexplorer-process-'));
  const first = writeUserUpdateDiagram({ extensionPath, workspaceRoot: workspace, side: 'macos' });
  const second = writeUserUpdateDiagram({ extensionPath, workspaceRoot: workspace, side: 'macos' });
  assert.equal(first.filePath, second.filePath);
  assert.equal(first.xml, second.xml);
  assert.equal(path.basename(first.filePath), 'userUpdate-macos.drawio');
  assert.equal(fs.readFileSync(first.filePath, 'utf8'), first.xml);
  assert.match(first.summary, /states · \d+ logic steps · \d+ evidence records/);
});

test('the relocated extension tree no longer contains the old sidebar provider payload', () => {
  const source = fs.readFileSync(path.join(extensionPath, 'extension.js'), 'utf8');
  assert.match(source, /registerTreeDataProvider\('gkExplorer\.processes', provider\)/);
  assert.match(source, /PROCESS_ACTIONS\.map\(action => new GraphNode/);
  assert.doesNotMatch(source, /label: 'Нарисовать Фишера'/);
  assert.doesNotMatch(source, /label: 'Run app \(stub\)'/);
  assert.doesNotMatch(source, /graphKodaGraphExplorer\.functions/);
});
