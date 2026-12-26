import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('MCP exposes the batch, model and validation tools and executes inspection', { timeout: 30000 }, async () => {
  const transport = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../src/mcp.mjs', import.meta.url))] });
  const client = new Client({ name: 'smoke-test', version: '1.0.0' });
  try {
    await client.connect(transport);
    const list = await client.listTools();
    assert.equal(list.tools.length, 7);
    assert(list.tools.every(tool => tool.annotations.readOnlyHint));
    assert(list.tools.some(tool => tool.name === 'inspect_elements'));
    assert(list.tools.some(tool => tool.name === 'validate_geometry'));
    assert(list.tools.some(tool => tool.name === 'validate_diagram'));

    const batch = await client.callTool({
      name: 'inspect_elements',
      arguments: { file: fileURLToPath(new URL('./fixture.drawio', import.meta.url)), selectors: [{ cellId: 'a' }, { cellId: 'b' }] },
    });
    assert.deepEqual(batch.structuredContent.elements.map(element => element.stableId), ['code:a', 'code:b']);

    const model = await client.callTool({
      name: 'inspect_model',
      arguments: { file: fileURLToPath(new URL('./fixture.drawio', import.meta.url)), limit: 5 },
    });
    assert.equal(model.structuredContent.schemaVersion, 'diagram-model/v1');

    const validation = await client.callTool({
      name: 'validate_diagram',
      arguments: {
        file: fileURLToPath(new URL('./fixture.drawio', import.meta.url)),
        ruleIds: ['group-children-in-row'],
        options: { rowGroups: [{ group: { cellId: 'group' }, expectedTexts: ['A', 'Obstacle', 'B'] }] },
      },
    });
    assert.equal(validation.structuredContent.totalFindings, 0);

    const error = await client.callTool({ name: 'inspect_element', arguments: { file: 'nonexistent.drawio', cellId: 'a' } });
    assert.equal(error.isError, true);
  } finally {
    await client.close();
  }
});
