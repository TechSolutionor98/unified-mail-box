require('../dist/config/env');
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient, Prisma } = require('@prisma/client');
const client = new PrismaClient({ log: [] });

// Compare the checked-in schema; the generated Windows client may be stale or locked.
// Current schema declarations use one-line scalar fields.
const schema = fs.readFileSync(path.join(__dirname, '../prisma/schema.prisma'), 'utf8');
const scalarTypes = new Set(['String', 'Boolean', 'Int', 'BigInt', 'Float', 'Decimal', 'DateTime', 'Json', 'Bytes',
  ...Array.from(schema.matchAll(/^enum\s+(\w+)\s*\{/gm), (match) => match[1])]);
const sourceModels = Array.from(schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm), (match) => ({
  name: match[1],
  dbName: match[2].match(/@@map\("([^"]+)"\)/)?.[1],
  fields: match[2].split(/\r?\n/).flatMap((line) => {
    const field = line.trim().match(/^(\w+)\s+(\w+)[?]?(?:\s|$)/);
    return field && scalarTypes.has(field[2]) ? [{
      name: field[1], dbName: line.match(/@map\("([^"]+)"\)/)?.[1], kind: 'scalar'
    }] : [];
  })
}));

(async () => {
  try {
    await client.$queryRaw`SELECT 1`;
    const rows = await client.$queryRaw`
      SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
      FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
    `;
    const columns = new Set(rows.map((row) => `${row.tableName}.${row.columnName}`));
    if (!sourceModels.length || sourceModels.some((model) => !model.fields.length)) throw new Error('Could not read scalar fields from the source schema');
    const missing = sourceModels.flatMap((model) =>
      model.fields.filter((field) => field.kind !== 'object' &&
        !columns.has(`${model.dbName || model.name}.${field.dbName || field.name}`))
        .map((field) => `${model.name}.${field.name}`)
    );
    const sourceFields = sourceModels.flatMap((model) => model.fields.map((field) => model.name + '.' + field.name));
    const generatedFields = Prisma.dmmf.datamodel.models.flatMap((model) => model.fields
      .filter((field) => field.kind !== 'object').map((field) => model.name + '.' + field.name));
    const generatedClientDrift = {
      extraFields: generatedFields.filter((field) => !sourceFields.includes(field)),
      missingFields: sourceFields.filter((field) => !generatedFields.includes(field))
    };
    console.log(JSON.stringify({ connected: true, modelsChecked: sourceModels.length, missingColumns: missing, generatedClientDrift,
      scope: 'Column existence only; does not validate column types, indexes, constraints, or migrations' }, null, 2));
    if (missing.length || generatedClientDrift.extraFields.length || generatedClientDrift.missingFields.length) process.exitCode = 1;
  } catch (error) {
    const lastLines = String(error.message).split(String.fromCharCode(10)).filter(Boolean).slice(-2).join(' ');
    const safeMessage = lastLines.replace(/(?:mysql|postgresql):[/][/][^ ]+/gi, '[database URL]');
    console.error(JSON.stringify({ connected: false, code: error.code || error.errorCode || 'DATABASE_UNAVAILABLE', error: safeMessage }));
    process.exitCode = 1;
  } finally {
    await client.$disconnect();
  }
})();
