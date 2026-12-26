import { overlaps, rectangle, segmentCrossesInterior, distance } from './geometry.mjs';
import { diagramIndex, resolveCellRef } from './model.mjs';

const EPS = 0.5;

function finding(rule, severity, participants, message, evidence = {}) {
  return {
    rule,
    ruleId: rule,
    severity,
    participants: participants.map(cell => ({ cellId: cell.id, stableId: cell.stableId })),
    message,
    ...evidence,
  };
}

function isVisibleCell(cell, mode) {
  return cell.metadata.visible !== '0' && cell.style.opacity !== '0'
    && !(cell.style.fillOpacity === '0' && cell.style.strokeOpacity === '0')
    && (mode !== 'rendered' || Boolean(cell.rendered));
}

function selectedEdges(model, ctx) {
  return model.cells.filter(edge => edge.kind === 'edge' && (!ctx.scope || ctx.scope.has(edge.id)
    || ctx.scope.has(edge.sourceId) || ctx.scope.has(edge.targetId)));
}

function geometryAnalysis(model, ctx) {
  if (ctx.geometry) return ctx.geometry;
  const edges = selectedEdges(model, ctx);
  const parents = new Set(model.cells.map(cell => cell.parentId));
  const vertices = model.cells.filter(cell => cell.kind === 'vertex' && !parents.has(cell.id)
    && isVisibleCell(cell, model.source.mode) && cell.bounds);
  const rules = new Map();
  const add = (rule, severity, participants, message, evidence) => {
    const rows = rules.get(rule) || [];
    rows.push(finding(rule, severity, participants, message, evidence));
    rules.set(rule, rows);
  };
  let checkedSegments = 0;
  for (const edge of edges) {
    const points = edge.route;
    if (!points || points.length < 2) {
      add('route-unresolved', 'unknown', [edge],
        'Final route requires rendered mode; XML waypoints are not a complete path.');
      continue;
    }
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (distance(a, b) < 0.01) continue;
      checkedSegments++;
      if (Math.abs(a.x - b.x) > EPS && Math.abs(a.y - b.y) > EPS) {
        add('non-orthogonal-segment', 'info', [edge],
          'Edge route contains a diagonal segment.', { segment: [a, b] });
      }
      const envelope = {
        x: Math.min(a.x, b.x) - 0.1,
        y: Math.min(a.y, b.y) - 0.1,
        width: Math.abs(b.x - a.x) + 0.2,
        height: Math.abs(b.y - a.y) + 0.2,
      };
      for (const vertex of vertices) {
        if (!overlaps(envelope, vertex.bounds)) continue;
        const contour = vertex.rendered?.contour;
        const length = distance(a, b);
        const t = Math.min(1 / length, 0.25);
        const start = vertex.id === edge.sourceId && i === 1
          ? { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t } : a;
        const end = vertex.id === edge.targetId && i === points.length - 1
          ? { x: b.x + (a.x - b.x) * t, y: b.y + (a.y - b.y) * t } : b;
        if (segmentCrossesInterior(start, end, contour?.points || rectangle(vertex.bounds))) {
          add('edge-crosses-node', 'warning', [edge, vertex],
            'Edge segment crosses the interior of a visible vertex.', {
              segmentIndex: i - 1,
              segment: [a, b],
              terminal: vertex.id === edge.sourceId || vertex.id === edge.targetId,
              accuracy: contour?.accuracy || 'bounds-only',
              caveat: contour?.caveat || null,
            });
        }
      }
    }
  }
  for (const vertex of vertices.filter(cell => !ctx.scope || ctx.scope.has(cell.id))) {
    const textBounds = vertex.rendered?.textBounds;
    const bounds = vertex.bounds;
    if (textBounds && (textBounds.x < bounds.x - 1 || textBounds.y < bounds.y - 1
      || textBounds.x + textBounds.width > bounds.x + bounds.width + 1
      || textBounds.y + textBounds.height > bounds.y + bounds.height + 1)) {
      add('text-outside-bounds', 'warning', [vertex],
        'Rendered text extends outside the vertex bounds.', { bounds, textBounds });
    }
  }
  ctx.geometry = {
    rules,
    stats: {
      checkedEdges: edges.length,
      checkedSegments,
      checkedVertices: vertices.length,
    },
  };
  return ctx.geometry;
}

function fromGeometryAnalysis(rule) {
  return (model, ctx) => geometryAnalysis(model, ctx).rules.get(rule) || [];
}

function boundsOf(cell) {
  return cell?.bounds || null;
}

function centerX(cell) {
  const b = boundsOf(cell);
  return b ? b.x + b.width / 2 : null;
}

function centerY(cell) {
  const b = boundsOf(cell);
  return b ? b.y + b.height / 2 : null;
}

function relationHolds(relation, a, b, tolerance) {
  const ab = boundsOf(a);
  const bb = boundsOf(b);
  if (!ab || !bb) return false;
  if (relation === 'above') return ab.y + ab.height < bb.y - tolerance;
  if (relation === 'below') return ab.y > bb.y + bb.height + tolerance;
  if (relation === 'left-of') return ab.x + ab.width < bb.x - tolerance;
  if (relation === 'right-of') return ab.x > bb.x + bb.width + tolerance;
  if (relation === 'same-x-axis') return Math.abs(centerX(a) - centerX(b)) <= tolerance;
  if (relation === 'same-y-axis') return Math.abs(centerY(a) - centerY(b)) <= tolerance;
  throw new Error(`Unknown position constraint relation: ${relation}`);
}

function evaluatePositionConstraints(model, ctx) {
  const constraints = ctx.options.constraints || [];
  if (!Array.isArray(constraints)) throw new Error('options.constraints must be an array');
  const findings = [];
  for (const [index, constraint] of constraints.entries()) {
    const id = constraint.id || `position-${index}`;
    const severity = constraint.severity || 'error';
    const tolerance = Number.isFinite(constraint.tolerance)
      ? constraint.tolerance
      : String(constraint.relation).startsWith('same-') ? 1 : 0;
    const aRows = resolveCellRef(ctx.index, constraint.a);
    const bRows = resolveCellRef(ctx.index, constraint.b);
    if (aRows.length !== 1 || bRows.length !== 1) {
      const unresolved = [aRows.length !== 1 ? constraint.a : null, bRows.length !== 1 ? constraint.b : null]
        .filter(Boolean);
      findings.push(finding('position-constraint', severity, unresolved.filter(v => typeof v === 'object' && !Array.isArray(v) && (v.cellId || v.stableId)).map(v => {
        const rows = resolveCellRef(ctx.index, v);
        return rows.length === 1 ? rows[0] : { id: v.cellId || v.stableId, stableId: v.stableId || null };
      }), `Constraint ${id}: target must resolve to exactly one cell.`, {
        constraintId: id,
        a: constraint.a,
        b: constraint.b,
        aCount: aRows.length,
        bCount: bRows.length,
      }));
      continue;
    }
    const [a] = aRows;
    const [b] = bRows;
    if (!relationHolds(constraint.relation, a, b, tolerance)) {
      findings.push(finding('position-constraint', severity, [a, b],
        constraint.message || `Constraint ${id}: ${constraint.relation} is not satisfied.`, {
          constraintId: id,
          relation: constraint.relation,
          tolerance,
          aBounds: a.bounds,
          bBounds: b.bounds,
        }));
    }
  }
  return findings;
}

function evaluateRowGroups(model, ctx) {
  const groups = ctx.options.rowGroups || [];
  if (!Array.isArray(groups)) throw new Error('options.rowGroups must be an array');
  const findings = [];
  for (const [index, config] of groups.entries()) {
    const id = config.id || `row-${index}`;
    const severity = config.severity || 'error';
    const tolerance = Number.isFinite(config.tolerance) ? config.tolerance : 1;
    const rows = resolveCellRef(ctx.index, config.group);
    if (rows.length !== 1) {
      findings.push(finding('group-children-in-row', severity, [], `Row ${id}: group must resolve to exactly one cell.`, {
        rowId: id, group: config.group, count: rows.length,
      }));
      continue;
    }
    const group = rows[0];
    const parts = model.cells.filter(cell => cell.kind === 'vertex' && cell.parentId === group.id
      && isVisibleCell(cell, model.source.mode) && cell.bounds
      && (config.includeEmptyText === true || String(cell.text).trim() !== ''))
      .sort((left, right) => left.bounds.x - right.bounds.x || left.bounds.y - right.bounds.y);
    const evidence = { rowId: id, groupStableId: group.stableId, groupCellId: group.id };
    if (config.expectedTexts && parts.map(part => part.text).join('|') !== config.expectedTexts.join('|')) {
      findings.push(finding('group-children-in-row', severity, [group, ...parts],
        `Row ${id}: child texts do not match the expected row.`, {
          ...evidence, expectedTexts: config.expectedTexts, actualTexts: parts.map(part => part.text),
        }));
    }
    if (!parts.length) {
      findings.push(finding('group-children-in-row', severity, [group], `Row ${id}: group has no visible vertex children.`, evidence));
      continue;
    }
    const y = parts[0].bounds.y;
    if (parts.some(part => Math.abs(part.bounds.y - y) > tolerance)) {
      findings.push(finding('group-children-in-row', severity, [group, ...parts],
        `Row ${id}: children do not share one horizontal row.`, {
          ...evidence, y: parts.map(part => part.bounds.y),
        }));
    }
    if (config.contiguous === true) {
      for (let i = 1; i < parts.length; i++) {
        const previous = parts[i - 1];
        const current = parts[i];
        if (Math.abs((previous.bounds.x + previous.bounds.width) - current.bounds.x) > tolerance) {
          findings.push(finding('group-children-in-row', severity, [group, previous, current],
            `Row ${id}: children are not horizontally contiguous.`, {
              ...evidence, previousBounds: previous.bounds, currentBounds: current.bounds,
            }));
        }
      }
    }
  }
  return findings;
}

function evaluateLargeGap(model, ctx) {
  const threshold = Number(ctx.options.largeGap);
  if (!Number.isFinite(threshold) || threshold <= 0) return [];
  const findings = [];
  for (const edge of model.cells.filter(cell => cell.kind === 'edge')) {
    const source = ctx.index.byId.get(edge.sourceId);
    const target = ctx.index.byId.get(edge.targetId);
    if (!source?.bounds || !target?.bounds) continue;
    const dy = centerY(target) - centerY(source);
    if (Math.abs(dy) < threshold) continue;
    findings.push(finding('edge-center-gap', 'info', [edge, source, target],
      `Edge spans a center-to-center vertical gap of ${Math.round(Math.abs(dy))}.`, {
        dy: Math.round(dy), dx: Math.round(centerX(target) - centerX(source)),
        sourcePort: portFromStyle(edge.style, 'exit'),
        targetPort: portFromStyle(edge.style, 'entry'),
      }));
  }
  return findings;
}

function portFromStyle(style, prefix) {
  const x = Number(style[`${prefix}X`]);
  const y = Number(style[`${prefix}Y`]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x === 0.5 && y === 0) return 'top';
  if (x === 1 && y === 0.5) return 'right';
  if (x === 0.5 && y === 1) return 'bottom';
  if (x === 0 && y === 0.5) return 'left';
  return `${prefix}(${x},${y})`;
}

function evaluateFreeCorridors(model, ctx) {
  const minFreeCorridors = Number(ctx.options.minFreeCorridors);
  if (!Number.isFinite(minFreeCorridors) || minFreeCorridors <= 0) return [];
  const tolerance = Number.isFinite(Number(ctx.options.corridorTolerance))
    ? Number(ctx.options.corridorTolerance) : 2;
  const minVertical = Number.isFinite(Number(ctx.options.minVertical)) ? Number(ctx.options.minVertical) : 0;
  const nodes = model.cells.filter(cell => cell.kind === 'vertex' && cell.bounds);
  const axes = [...new Set(nodes.flatMap(cell => {
    const box = cell.bounds;
    return [box.y, box.y + box.height / 2, box.y + box.height];
  }).map(value => Math.round(value * 10) / 10))].sort((a, b) => a - b);
  const intersectsBand = (box, y, x) => box && box.x - tolerance <= x && x <= box.x + box.width + tolerance
    && box.y - tolerance <= y && y <= box.y + box.height + tolerance;
  const nodeOnCorridor = (y, x1, x2) => {
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    return nodes.some(cell => {
      const box = cell.bounds;
      if (box.x + box.width < left - tolerance || box.x > right + tolerance) return false;
      return box.y - tolerance <= y && y <= box.y + box.height + tolerance;
    });
  };
  const findings = [];
  for (const edge of model.cells.filter(cell => cell.kind === 'edge' && cell.route?.length >= 2)) {
    const source = ctx.index.byId.get(edge.sourceId);
    const target = ctx.index.byId.get(edge.targetId);
    if (!source?.bounds || !target?.bounds) continue;
    const targetCenterX = centerX(target);
    for (let index = 0; index < edge.route.length - 1; index++) {
      const from = edge.route[index];
      const to = edge.route[index + 1];
      if (Math.abs(from.x - to.x) > tolerance) continue;
      const yMin = Math.min(from.y, to.y);
      const yMax = Math.max(from.y, to.y);
      if (yMax - yMin < Math.max(1, minVertical)) continue;
      const freeAxes = axes.filter(y => {
        if (y <= yMin + tolerance || y >= yMax - tolerance) return false;
        if (intersectsBand(source.bounds, y, from.x)) return false;
        if (intersectsBand(target.bounds, y, from.x)) return false;
        return !nodeOnCorridor(y, from.x, targetCenterX);
      });
      if (freeAxes.length < minFreeCorridors) continue;
      findings.push(finding('route-over-free-horizontal-corridors', 'info', [edge, source, target],
        `Vertical edge segment ignores ${freeAxes.length} free horizontal corridor(s).`, {
          verticalSegment: { index, x: from.x, y1: yMin, y2: yMax, length: Math.round(yMax - yMin) },
          freeHorizontalCorridorCount: freeAxes.length,
          firstFreeHorizontalCorridors: freeAxes.slice(0, 8),
        }));
    }
  }
  return findings;
}

export const RULES = [
  {
    id: 'route-unresolved',
    profiles: ['core'],
    severity: 'unknown',
    description: 'XML waypoints do not prove a final route; rendered points are required.',
    check: fromGeometryAnalysis('route-unresolved'),
  },
  {
    id: 'non-orthogonal-segment',
    profiles: ['core'],
    severity: 'info',
    description: 'Edge route has a diagonal segment.',
    check: fromGeometryAnalysis('non-orthogonal-segment'),
  },
  {
    id: 'edge-crosses-node',
    profiles: ['core'],
    severity: 'warning',
    description: 'Edge segment crosses the interior of a visible vertex.',
    check: fromGeometryAnalysis('edge-crosses-node'),
  },
  {
    id: 'text-outside-bounds',
    profiles: ['core'],
    severity: 'warning',
    description: 'Rendered text extends outside its vertex bounds.',
    check: fromGeometryAnalysis('text-outside-bounds'),
  },
  {
    id: 'missing-terminal',
    profiles: ['core'],
    severity: 'warning',
    description: 'An edge references a source/target cell that is absent from the page.',
    check(model, ctx) {
      return model.source.warnings.filter(warning => warning.rule === 'missing-terminal').map(warning => {
        const edge = ctx.index.byId.get(warning.cellId);
        return finding('missing-terminal', 'warning', edge ? [edge] : [],
          'Edge terminal references a missing cell.', { terminal: warning.terminal });
      });
    },
  },
  {
    id: 'edge-relative-child-requires-engine',
    profiles: ['core'],
    severity: 'unknown',
    description: 'XML geometry cannot resolve a child relative to an edge without rendered mode.',
    check(model, ctx) {
      return model.source.warnings.filter(warning => warning.rule === 'edge-relative-child-requires-engine')
        .map(warning => {
          const cell = ctx.index.byId.get(warning.cellId);
          return finding('edge-relative-child-requires-engine', 'unknown', cell ? [cell] : [],
            'Edge-relative child needs rendered geometry.');
        });
    },
  },
  {
    id: 'position-constraint',
    profiles: ['core'],
    severity: 'error',
    description: 'Declarative relative-position constraints between named cells.',
    check: evaluatePositionConstraints,
  },
  {
    id: 'group-children-in-row',
    profiles: ['core'],
    severity: 'error',
    description: 'Direct visible child vertices of a group form one contiguous horizontal row.',
    check: evaluateRowGroups,
  },
  {
    id: 'edge-center-gap',
    profiles: ['core'],
    severity: 'info',
    description: 'Edge spans a center-to-center vertical gap above options.largeGap.',
    check: evaluateLargeGap,
  },
  {
    id: 'route-over-free-horizontal-corridors',
    profiles: ['core'],
    severity: 'info',
    description: 'Vertical route segment ignores available horizontal node axes.',
    check: evaluateFreeCorridors,
  },
];

export const GEOMETRY_RULE_IDS = [
  'route-unresolved',
  'non-orthogonal-segment',
  'edge-crosses-node',
  'text-outside-bounds',
];

export function runRules(model, { ruleIds, options = {}, scope, profile = 'core' } = {}) {
  const available = RULES.filter(rule => rule.profiles.includes(profile));
  if (ruleIds) {
    const known = new Set(available.map(rule => rule.id));
    const unknown = ruleIds.filter(id => !known.has(id));
    if (unknown.length) throw new Error(`Unknown rule(s): ${unknown.join(', ')}`);
  }
  const selected = ruleIds ? available.filter(rule => ruleIds.includes(rule.id)) : available;
  const index = diagramIndex(model);
  const ctx = {
    index,
    options,
    scope: scope ? new Set(scope) : null,
    mode: model.source.mode,
  };
  const findings = [];
  for (const rule of selected) {
    for (const item of rule.check(model, ctx) || []) {
      if (item.rule !== rule.id || item.ruleId !== rule.id) {
        throw new Error(`Rule ${rule.id} returned a finding for ${item.ruleId || item.rule}.`);
      }
      findings.push(item);
    }
  }
  return {
    findings,
    stats: ctx.geometry?.stats || { checkedEdges: 0, checkedSegments: 0, checkedVertices: 0 },
    appliedRules: selected.map(rule => rule.id),
  };
}
