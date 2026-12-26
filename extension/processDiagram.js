'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PROCESS_ACTIONS = [
  {
    side: 'macos',
    command: 'gkExplorer.drawUserUpdateMacos',
    label: 'Нарисовать userUpdate — macOS',
    description: 'Telegram macOS · Swift reference',
    title: 'userUpdate — macOS',
    fileName: 'userUpdate-macos.drawio',
    modelFile: 'userUpdate-macos.process.json',
    platform: 'macos-swift',
  },
  {
    side: 'ts',
    command: 'gkExplorer.drawUserUpdateTs',
    label: 'Нарисовать userUpdate — TS',
    description: 'Telegram Web/TS · legacy',
    title: 'userUpdate — TS',
    fileName: 'userUpdate-ts.drawio',
    modelFile: 'userUpdate-ts.process.json',
    platform: 'web-ts-legacy',
  },
];

const ATOM_VIEW = {
  'guard.min_preserves_full': {
    title: 'min-обновление не затирает полный User',
    detail: 'incoming.min && existing.full → preserve',
  },
  'transform.merge_user_snapshot': {
    title: 'частичный snapshot сливается с UserRecord',
    detail: 'existing fields + incoming update',
  },
  'conditional.contact_update': {
    title: 'contact-флаг ветвит обновление состояния',
    detail: 'isContact → secondary state update',
  },
  'effect.reconcile_story_subscriptions': {
    title: 'согласование story-видимости и подписок',
    detail: 'hidden / filtered / subscriptions',
  },
  'effect.persist_user_record': {
    title: 'UserStore сохраняет итоговую запись',
    detail: 'write merged user to reducer/transaction store',
  },
  'effect.update_presence': {
    title: 'обновление presence/status',
    detail: 'presence merged as a separate effect',
  },
  'validation.require_identity': {
    title: 'валидация id и type результата',
    detail: 'id + type must survive normalization',
  },
  'cleanup.omit_undefined_fields': {
    title: 'удаление undefined-полей',
    detail: 'omitUndefined → clean user record',
  },
  'guard.skip_equal_usernames': {
    title: 'deep-equal username пропускает запись',
    detail: 'no redundant username write',
  },
};

const STATE_TARGETS = {
  'guard.min_preserves_full': 'UserRecord',
  'transform.merge_user_snapshot': 'UserRecord',
  'validation.require_identity': 'UserRecord',
  'cleanup.omit_undefined_fields': 'UserRecord',
  'guard.skip_equal_usernames': 'UserRecord',
  'conditional.contact_update': 'ContactState',
  'effect.reconcile_story_subscriptions': 'StoryVisibility',
  'effect.persist_user_record': 'UserStore',
  'effect.update_presence': 'PresenceRecord',
};

const FILL_BY_KIND = {
  guard: { fill: '#fef3c7', stroke: '#d97706', accent: '#b45309' },
  validation: { fill: '#fee2e2', stroke: '#dc2626', accent: '#b91c1c' },
  transform: { fill: '#dbeafe', stroke: '#2563eb', accent: '#1d4ed8' },
  effect: { fill: '#dcfce7', stroke: '#16a34a', accent: '#15803d' },
  call: { fill: '#e0e7ff', stroke: '#4f46e5', accent: '#4338ca' },
  mutate: { fill: '#fae8ff', stroke: '#a21caf', accent: '#86198f' },
};

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function actionFor(side) {
  const action = PROCESS_ACTIONS.find(item => item.side === side);
  if (!action) throw new Error(`Unknown userUpdate side: ${side}`);
  return action;
}

function loadUserUpdateBundle(extensionPath, side) {
  const action = actionFor(side);
  const directory = path.join(extensionPath, 'processes');
  const model = JSON.parse(fs.readFileSync(path.join(directory, action.modelFile), 'utf8'));
  const alignment = JSON.parse(fs.readFileSync(path.join(directory, 'userUpdate.alignment.json'), 'utf8'));
  if (model.processKey !== 'user.update') throw new Error(`Unexpected process key: ${model.processKey}`);
  if (model.platform !== action.platform) throw new Error(`Model platform mismatch for ${side}: ${model.platform}`);
  return { action, model, alignment };
}

function atomStatus(atomId, alignment) {
  if ((alignment.sharedAtoms || []).includes(atomId)) return { label: 'CORE', color: '#166534' };
  if ((alignment.referenceOnlyAtoms || []).includes(atomId)) return { label: 'macOS ONLY', color: '#6d28d9' };
  if ((alignment.legacyOnlyAtoms || []).includes(atomId)) return { label: 'TS ONLY', color: '#b45309' };
  return { label: 'LOGIC', color: '#475569' };
}

function stateTargetFor(atomId, model) {
  const target = STATE_TARGETS[atomId];
  if (target && (model.states || []).some(state => state.id === target)) return target;
  return null;
}

function renderStepValue(step, alignment) {
  const view = ATOM_VIEW[step.logicAtom] || {
    title: step.label || step.logicAtom,
    detail: step.kind || 'logic step',
  };
  const status = atomStatus(step.logicAtom, alignment);
  const target = stateTargetFor(step.logicAtom, { states: step._states || [] });
  const stateLine = target ? `state: ${target}` : 'state: derived/other';
  return [
    `<div style="font-family:monospace;font-size:11px;font-weight:700;color:${status.color}">`,
    `${String(step.sequence).padStart(2, '0')} · ${escapeXml((step.kind || 'logic').toUpperCase())} · ${status.label} · evidence ${step.evidenceIds.length}`,
    '</div>',
    `<div style="font-size:16px;font-weight:700;color:#0f172a;margin-top:3px">${escapeXml(view.title)}</div>`,
    `<div style="font-size:11px;color:#475569;margin-top:3px">${escapeXml(view.detail)}</div>`,
    `<div style="font-family:monospace;font-size:10px;color:#64748b;margin-top:3px">${escapeXml(step.logicAtom)} · ${escapeXml(stateLine)}</div>`,
  ].join('');
}

function renderStateValue(state) {
  const operations = (state.operations || []).join(' · ') || '—';
  const fields = (state.fields || []).join(' · ') || '—';
  return [
    `<div style="font-size:15px;font-weight:700;color:#0f172a">${escapeXml(state.id)}</div>`,
    `<div style="font-family:monospace;font-size:10px;color:#475569;margin-top:3px">ops: ${escapeXml(operations)}</div>`,
    `<div style="font-family:monospace;font-size:10px;color:#155e75;margin-top:4px">fields: ${escapeXml(fields)}</div>`,
  ].join('');
}

function vertexCell({ id, value, style, x, y, width, height, stableId }) {
  return [
    `<mxCell id="${escapeXml(id)}" value="${escapeXml(value)}" style="${escapeXml(style)}" vertex="1" parent="1" stableId="${escapeXml(stableId || id)}">`,
    `<mxGeometry x="${x}" y="${y}" width="${width}" height="${height}" as="geometry"/>`,
    '</mxCell>',
  ].join('');
}

function edgeCell({ id, source, target, stableId }) {
  const style = [
    'edgeStyle=orthogonalEdgeStyle', 'rounded=0', 'orthogonalLoop=1', 'jettySize=auto', 'html=1',
    'endArrow=block', 'endFill=1', 'strokeWidth=2', 'strokeColor=#475569',
    'exitX=0.5', 'exitY=1', 'exitDx=0', 'exitDy=0',
    'entryX=0.5', 'entryY=0', 'entryDx=0', 'entryDy=0',
  ].join(';') + ';';
  return [
    `<mxCell id="${escapeXml(id)}" edge="1" parent="1" source="${escapeXml(source)}" target="${escapeXml(target)}" style="${escapeXml(style)}" stableId="${escapeXml(stableId)}">`,
    '<mxGeometry relative="1" as="geometry"/>',
    '</mxCell>',
  ].join('');
}

function buildUserUpdateDiagram(extensionPath, side) {
  const { action, model, alignment } = loadUserUpdateBundle(extensionPath, side);
  const steps = [...(model.steps || [])].sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
  if (!steps.length) throw new Error(`ProcessModel ${model.id} has no steps`);
  const pageWidth = 1120;
  const margin = 64;
  const processX = margin;
  const processWidth = 600;
  const stateX = 712;
  const stateWidth = 344;
  const titleY = 32;
  const triggerY = 136;
  const triggerHeight = 64;
  const stepY = 228;
  const stepHeight = 112;
  const stepGap = 28;
  const lastStepBottom = stepY + steps.length * stepHeight + (steps.length - 1) * stepGap;
  const footerY = lastStepBottom + 34;
  const footerHeight = 78;
  const pageHeight = footerY + footerHeight + 42;
  const cells = [];
  const idPrefix = `userUpdate:${side}`;

  const titleHtml = [
    '<div style="font-size:11px;font-family:monospace;color:#93c5fd">gkExplorer · ProcessModel v0</div>',
    `<div style="font-size:24px;font-weight:700;margin-top:4px">${escapeXml(model.title)}</div>`,
    `<div style="font-size:12px;color:#cbd5e1;margin-top:2px">${escapeXml(action.title)} · ${escapeXml(model.platform)} · logic-atoms-only alignment</div>`,
  ].join('');
  cells.push(vertexCell({
    id: `${idPrefix}:title`, value: titleHtml,
    style: 'rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#0f172a;strokeColor=#0f172a;fontColor=#f8fafc;align=left;verticalAlign=middle;spacingLeft=20;spacingRight=20;spacingTop=8;spacingBottom=8;',
    x: margin, y: titleY, width: pageWidth - margin * 2, height: 88,
    stableId: `gkExplorer:userUpdate:${side}:title`,
  }));
  const trigger = (model.triggers || [])[0] || { kind: 'trigger', description: '' };
  const triggerHtml = [
    '<div style="font-family:monospace;font-size:10px;font-weight:700;color:#64748b">ТРИГГЕР</div>',
    `<div style="font-size:14px;font-weight:600;color:#0f172a;margin-top:3px">${escapeXml(trigger.kind)} — ${escapeXml(trigger.description || '')}</div>`,
  ].join('');
  cells.push(vertexCell({
    id: `${idPrefix}:trigger`, value: triggerHtml,
    style: 'rounded=1;whiteSpace=wrap;html=1;arcSize=10;fillColor=#e2e8f0;strokeColor=#64748b;align=left;verticalAlign=middle;spacingLeft=16;spacingRight=16;',
    x: processX, y: triggerY, width: processWidth, height: triggerHeight,
    stableId: `gkExplorer:userUpdate:${side}:trigger`,
  }));

  steps.forEach((step, index) => {
    const y = stepY + index * (stepHeight + stepGap);
    const palette = FILL_BY_KIND[step.kind] || FILL_BY_KIND.effect;
    const withStates = { ...step, _states: model.states || [] };
    cells.push(vertexCell({
      id: `${idPrefix}:step-${index + 1}`, value: renderStepValue(withStates, alignment),
      style: `rounded=1;whiteSpace=wrap;html=1;arcSize=10;fillColor=${palette.fill};strokeColor=${palette.stroke};strokeWidth=1.5;align=left;verticalAlign=middle;spacingLeft=18;spacingRight=18;spacingTop=6;spacingBottom=6;`,
      x: processX, y, width: processWidth, height: stepHeight,
      stableId: `gkExplorer:userUpdate:${side}:step:${index + 1}:${step.logicAtom}`,
    }));
    const previousId = index === 0 ? `${idPrefix}:trigger` : `${idPrefix}:step-${index}`;
    cells.push(edgeCell({
      id: `${idPrefix}:flow-${index + 1}`, source: previousId, target: `${idPrefix}:step-${index + 1}`,
      stableId: `gkExplorer:userUpdate:${side}:flow:${index + 1}`,
    }));
  });

  const statesHeadingHtml = [
    '<div style="font-family:monospace;font-size:11px;font-weight:700;color:#64748b">СОСТОЯНИЯ · STATE SLOTS</div>',
    `<div style="font-size:12px;color:#475569;margin-top:3px">${(model.states || []).length} нормализованных слотов ProcessModel</div>`,
  ].join('');
  cells.push(vertexCell({
    id: `${idPrefix}:states-heading`, value: statesHeadingHtml,
    style: 'text;html=1;align=left;verticalAlign=top;whiteSpace=wrap;fillColor=none;strokeColor=none;',
    x: stateX, y: triggerY, width: stateWidth, height: 46,
    stableId: `gkExplorer:userUpdate:${side}:states-heading`,
  }));
  let stateY = triggerY + 58;
  for (const state of model.states || []) {
    const fieldLength = (state.fields || []).join(' · ').length;
    const fieldLines = Math.max(1, Math.ceil(fieldLength / 43));
    const height = 48 + fieldLines * 15;
    cells.push(vertexCell({
      id: `${idPrefix}:state:${state.id}`, value: renderStateValue(state),
      style: 'rounded=1;whiteSpace=wrap;html=1;arcSize=10;fillColor=#ecfeff;strokeColor=#0891b2;align=left;verticalAlign=middle;spacingLeft=14;spacingRight=14;spacingTop=6;spacingBottom=6;',
      x: stateX, y: stateY, width: stateWidth, height,
      stableId: `gkExplorer:userUpdate:${side}:state:${state.id}`,
    }));
    stateY += height + 14;
  }

  const referenceOnly = alignment.referenceOnlyAtoms || [];
  const legacyOnly = alignment.legacyOnlyAtoms || [];
  const ownExtra = side === 'macos' ? referenceOnly : legacyOnly;
  const otherExtra = side === 'macos' ? legacyOnly : referenceOnly;
  const footerHtml = [
    `<div style="font-size:12px;font-weight:700;color:#0f172a">Логика сошлась на ${(alignment.sharedAtoms || []).length} core-атомах · Jaccard ${alignment.scores.allAtomsJaccard}</div>`,
    `<div style="font-size:11px;color:#475569;margin-top:3px">${side === 'macos' ? 'macOS only' : 'TS only'}: ${escapeXml(ownExtra.join(', ') || '—')} · ${side === 'macos' ? 'TS only' : 'macOS only'}: ${escapeXml(otherExtra.join(', ') || '—')}</div>`,
    `<div style="font-size:10px;color:#64748b;margin-top:3px">${model.evidence.length} source-backed evidence records · built only from ProcessModel logic atoms, without function-name matching</div>`,
  ].join('');
  cells.push(vertexCell({
    id: `${idPrefix}:footer`, value: footerHtml,
    style: 'rounded=1;whiteSpace=wrap;html=1;arcSize=10;fillColor=#f1f5f9;strokeColor=#cbd5e1;align=left;verticalAlign=middle;spacingLeft=16;spacingRight=16;',
    x: margin, y: footerY, width: pageWidth - margin * 2, height: footerHeight,
    stableId: `gkExplorer:userUpdate:${side}:footer`,
  }));

  const diagramId = `userUpdate-${side}`;
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<mxfile host="gkExplorer">',
    `  <diagram id="${diagramId}" name="${escapeXml(action.title)}">`,
    `    <mxGraphModel dx="1200" dy="1200" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${pageWidth}" pageHeight="${pageHeight}" math="0" shadow="0" background="#f8fafc">`,
    '      <root>',
    '        <mxCell id="0"/>',
    '        <mxCell id="1" parent="0"/>',
    ...cells.map(cell => `        ${cell}`),
    '      </root>',
    '    </mxGraphModel>',
    '  </diagram>',
    '</mxfile>',
    '',
  ].join('\n');
  return {
    xml, fileName: action.fileName, title: action.title, side, action,
    summary: `${(model.states || []).length} states · ${steps.length} logic steps · ${model.evidence.length} evidence records`,
  };
}

function writeUserUpdateDiagram({ extensionPath, workspaceRoot, side }) {
  const output = buildUserUpdateDiagram(extensionPath, side);
  const directory = path.join(workspaceRoot, 'diagrams');
  fs.mkdirSync(directory, { recursive: true });
  const filePath = path.join(directory, output.fileName);
  fs.writeFileSync(filePath, output.xml, 'utf8');
  return { ...output, filePath };
}

module.exports = {
  PROCESS_ACTIONS,
  ATOM_VIEW,
  loadUserUpdateBundle,
  buildUserUpdateDiagram,
  writeUserUpdateDiagram,
  escapeXml,
};
