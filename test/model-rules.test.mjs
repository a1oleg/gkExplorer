import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { inspectModel, validateDiagram } from '../src/inspector.mjs';

const file = fileURLToPath(new URL('./fixture.drawio', import.meta.url));

test('inspect_model returns the portable DiagramModel with normalized cells', async () => {
  const model = await inspectModel({ file, limit: 20 });
  assert.equal(model.schemaVersion, 'diagram-model/v1');
  assert.equal(model.truncated, false);
  const a = model.cells.find(cell => cell.id === 'a');
  assert.equal(a.kind, 'vertex');
  assert.equal(a.parentId, 'group');
  assert.equal(a.stableId, 'code:a');
  assert.deepEqual(a.bounds, { x: 100, y: 90, width: 40, height: 40 });
  assert.equal(a.rendered, null);
  const edge = model.cells.find(cell => cell.id === 'edge');
  assert.equal(edge.kind, 'edge');
  assert.equal(edge.sourceId, 'a');
  assert.equal(edge.targetId, 'b');
  assert.equal(edge.edgeType, 'EVAL');
});

test('declarative position constraints and row groups run through the rule engine', async () => {
  const result = await validateDiagram({
    file,
    ruleIds: ['position-constraint', 'group-children-in-row'],
    options: {
      constraints: [
        { id: 'same-row', a: { cellId: 'a' }, b: { cellId: 'b' }, relation: 'same-y-axis', tolerance: 1 },
        { id: 'a-left-of-b', a: { cellId: 'a' }, b: { cellId: 'b' }, relation: 'left-of' },
        { id: 'must-fail', a: { cellId: 'a' }, b: { cellId: 'b' }, relation: 'below' },
      ],
      rowGroups: [
        { id: 'group-row', group: { cellId: 'group' }, expectedTexts: ['A', 'Obstacle', 'B'], tolerance: 0.5 },
      ],
    },
  });
  assert.equal(result.totalFindings, 1);
  assert.equal(result.findings[0].rule, 'position-constraint');
  assert.equal(result.findings[0].constraintId, 'must-fail');
  assert.equal(result.findings[0].ruleId, 'position-constraint');
  assert.deepEqual(result.appliedRules, ['position-constraint', 'group-children-in-row']);
});

test('row group rule reports text and contiguity drift, and unknown rules fail explicitly', async () => {
  const result = await validateDiagram({
    file,
    ruleIds: ['group-children-in-row'],
    options: { rowGroups: [{ id: 'bad-row', group: { cellId: 'group' }, expectedTexts: ['A', 'B'] }] },
  });
  assert.ok(result.findings.some(finding => finding.ruleId === 'group-children-in-row'
    && Array.isArray(finding.actualTexts)));
  await assert.rejects(() => validateDiagram({ file, ruleIds: ['does-not-exist'] }), /Unknown rule/);
});

test('geometry rules remain available through validate_diagram', async () => {
  const result = await validateDiagram({ file, ruleIds: ['route-unresolved'] });
  assert.ok(result.totalFindings > 0);
  assert.ok(result.findings.every(finding => finding.ruleId === 'route-unresolved'));
});
