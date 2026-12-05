import { createServer } from 'vite';
import { writeFile } from 'node:fs/promises';
import { z } from 'zod';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { initializationSchema } = await server.ssrLoadModule(
    '/src/domain/initializationSchema.ts',
  );
  const schema = z.toJSONSchema(initializationSchema, { target: 'draft-2020-12' });
  schema.title = 'Finanzas initialization v1';
  schema.description =
    'Canonical local initialization. Cross-reference, accounting and date-order rules are additionally defined in FINANCIAL_IMPORT_SPEC.md.';
  await writeFile('INITIALIZATION_SCHEMA.json', JSON.stringify(schema, null, 2) + '\n');
} finally {
  await server.close();
}
