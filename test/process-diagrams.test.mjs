import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadDiagram } from '../src/inspector.mjs';

const require = createRequire(import.meta.url);
const { PROCESS_ACTIONS, buildUserUpdateDiagram } = require('../extension/processDiagram.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extensionRoot = path.join(root, 'extension');
const normalizeNewlines = value => value.replace(/\r\n/g, '\n');

test('committed userUpdate diagrams are current outputs of the real ProcessModels', () => {
  for (const action of PROCESS_ACTIONS) {
    const fresh = buildUserUpdateDiagram(extensionRoot, action.side);
    const committedPath = path.join(root, 'diagrams', action.fileName);
    assert.equal(normalizeNewlines(fs.readFileSync(committedPath, 'utf8')), normalizeNewlines(fresh.xml), `${action.fileName} is stale; run npm run diagrams:user-update`);
    const model = JSON.parse(fs.readFileSync(path.join(extensionRoot, 'processes', action.modelFile), 'utf8'));
    assert.equal(model.processKey, 'user.update');
    assert(model.steps.some(step => step.logicAtom === 'guard.min_preserves_full'));
    assert(model.steps.some(step => step.logicAtom === 'transform.merge_user_snapshot'));
    assert(model.steps.some(step => step.logicAtom === 'conditional.contact_update'));
    assert(model.steps.some(step => step.logicAtom === 'effect.persist_user_record'));
  }
});

test('drawio inspector parses both process diagrams and sees all flow edges', async () => {
  for (const action of PROCESS_ACTIONS) {
    const file = path.join(root, 'diagrams', action.fileName);
    const diagram = await loadDiagram(file);
    assert.equal(diagram.warnings.length, 0);
    const vertices = diagram.cells.filter(cell => cell.kind === 'vertex');
    const edges = diagram.cells.filter(cell => cell.kind === 'edge');
    const model = JSON.parse(fs.readFileSync(path.join(extensionRoot, 'processes', action.modelFile), 'utf8'));
    assert.equal(edges.length, model.steps.length);
    assert(vertices.length >= 13);
    const stableIds = diagram.cells.map(cell => cell.stableId).filter(Boolean);
    assert(stableIds.includes(`gkExplorer:userUpdate:${action.side}:trigger`));
    assert(stableIds.includes(`gkExplorer:userUpdate:${action.side}:footer`));
    assert(stableIds.some(id => id.includes(`:state:UserRecord`)));
    assert(diagram.cells.some(cell => cell.label.includes(action.title)));
    assert.strictEqual(edges.every(edge => edge.source && edge.target), true);
  }
});
