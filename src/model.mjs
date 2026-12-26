// DiagramModel is the portable representation consumed by rules and by
// Cypher/diff adapters. XML and rendered geometry stay evidence on cells.
export const DIAGRAM_MODEL_VERSION = 'diagram-model/v1';

function renderedCell(cell) {
  if (!cell.rendered) return null;
  const { bounds, textBounds, points, visibleSource, visibleTarget, contour } = cell.rendered;
  return {
    bounds: bounds || null,
    textBounds: textBounds || null,
    points: points || null,
    visibleSource: visibleSource || null,
    visibleTarget: visibleTarget || null,
    contour: contour ? {
      accuracy: contour.accuracy,
      pointCount: contour.points.length,
      caveat: contour.caveat || null,
      points: contour.points,
    } : null,
  };
}

export function buildDiagramModel(diagram) {
  const cells = diagram.cells.map(cell => {
    const visible = cell.metadata.visible !== '0' && cell.style.opacity !== '0'
      && !(cell.style.fillOpacity === '0' && cell.style.strokeOpacity === '0')
      && (diagram.mode !== 'rendered' || Boolean(cell.rendered));
    return {
      id: cell.id,
      stableId: cell.stableId,
      kind: cell.kind,
      parentId: cell.parent,
      sourceId: cell.source,
      targetId: cell.target,
      text: cell.label,
      edgeType: cell.metadata.edgeType || null,
      metadata: cell.metadata,
      style: cell.style,
      visible,
      xml: {
        bounds: cell.bounds || null,
        waypoints: cell.waypoints || [],
        sourcePoint: cell.sourcePoint || null,
        targetPoint: cell.targetPoint || null,
      },
      rendered: renderedCell(cell),
      bounds: cell.kind === 'edge' ? null : (cell.rendered?.bounds || cell.bounds || null),
      route: cell.kind === 'edge' ? (cell.rendered?.points || null) : null,
    };
  });
  return {
    schemaVersion: DIAGRAM_MODEL_VERSION,
    source: {
      file: diagram.file,
      digest: diagram.digest,
      mode: diagram.mode,
      page: diagram.page,
      pageName: diagram.pageName,
      pageCount: diagram.pageCount,
      engineVersion: diagram.engineVersion || null,
      warnings: diagram.warnings || [],
    },
    cells,
  };
}

export function diagramIndex(model) {
  const byId = new Map();
  const byStableId = new Map();
  for (const cell of model.cells) {
    byId.set(cell.id, cell);
    if (cell.stableId) {
      const rows = byStableId.get(cell.stableId) || [];
      rows.push(cell);
      byStableId.set(cell.stableId, rows);
    }
  }
  return { byId, byStableId };
}

export function resolveCellRef(index, ref) {
  if (typeof ref === 'object' && ref) {
    if (ref.cellId && index.byId.has(ref.cellId)) return [index.byId.get(ref.cellId)];
    if (ref.stableId) return index.byStableId.get(ref.stableId) || [];
    return [];
  }
  if (index.byId.has(ref)) return [index.byId.get(ref)];
  return index.byStableId.get(ref) || [];
}

export function serializeDiagramModel(model, { limit = 100, stableId, cellId } = {}) {
  let cells = model.cells;
  const selected = stableId || cellId
    ? cells.filter(cell => cellId ? cell.id === cellId : cell.stableId === stableId)
    : cells;
  cells = selected;
  return {
    schemaVersion: model.schemaVersion,
    source: model.source,
    total: cells.length,
    truncated: cells.length > limit,
    cells: cells.slice(0, limit).map(cell => ({
      id: cell.id,
      stableId: cell.stableId,
      kind: cell.kind,
      parentId: cell.parentId,
      sourceId: cell.sourceId,
      targetId: cell.targetId,
      text: cell.text.slice(0, 500),
      edgeType: cell.edgeType,
      metadata: cell.metadata,
      style: cell.style,
      visible: cell.visible,
      xml: cell.xml,
      bounds: cell.bounds,
      route: cell.route,
      rendered: cell.rendered ? {
        bounds: cell.rendered.bounds,
        textBounds: cell.rendered.textBounds,
        points: cell.rendered.points,
        visibleSource: cell.rendered.visibleSource,
        visibleTarget: cell.rendered.visibleTarget,
        contour: cell.rendered.contour ? {
          accuracy: cell.rendered.contour.accuracy,
          pointCount: cell.rendered.contour.pointCount,
          caveat: cell.rendered.contour.caveat,
        } : null,
      } : null,
    })),
  };
}
