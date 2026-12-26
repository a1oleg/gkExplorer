#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PROCESS_ACTIONS, buildUserUpdateDiagram } = require('../extension/processDiagram.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = path.join(root, 'diagrams');
fs.mkdirSync(outputDirectory, { recursive: true });

for (const action of PROCESS_ACTIONS) {
  const diagram = buildUserUpdateDiagram(path.join(root, 'extension'), action.side);
  const outputPath = path.join(outputDirectory, diagram.fileName);
  fs.writeFileSync(outputPath, diagram.xml, 'utf8');
  console.log(`${action.side}: ${path.relative(root, outputPath)} (${diagram.xml.length} bytes)`);
}
