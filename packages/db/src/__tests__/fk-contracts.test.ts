import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const script = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../scripts/check-fk-contracts.js'
);

const runChecker = async (sql: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'fk-contracts-'));
  writeFileSync(join(dir, '0000_fixture.sql'), sql);
  try {
    await execFileAsync('node', [script, dir]);
    return 0;
  } catch (error) {
    return (error as { code?: number }).code ?? 1;
  }
};

const parents = `
CREATE TABLE "parents" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL
);
CREATE UNIQUE INDEX "parents_id_org_id_idx" ON "parents" USING btree ("id","org_id");
CREATE TABLE "orgs" (
	"id" text PRIMARY KEY NOT NULL
);
`;

const goodChild = `
CREATE TABLE "children" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"parent_id" text
);
ALTER TABLE "children" ADD CONSTRAINT "children_parent_org_fk" FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id") ON DELETE SET NULL ("parent_id");
`;

describe('check-fk-contracts', () => {
  it('accepts composite FK with column-specific SET NULL', async () => {
    expect(await runChecker(parents + goodChild)).toBe(0);
  });

  it('rejects single-column FK to an org-owned parent', async () => {
    const bad = goodChild.replace(
      'FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id") ON DELETE SET NULL ("parent_id")',
      'FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade'
    );
    expect(await runChecker(parents + bad)).toBe(1);
  });

  it('rejects bare SET NULL on a composite FK', async () => {
    const bad = goodChild.replace('SET NULL ("parent_id")', 'SET NULL');
    expect(await runChecker(parents + bad)).toBe(1);
  });

  it('rejects composite FK when parent lacks UNIQUE (id, org_id)', async () => {
    const noUnique = parents.replace(
      'CREATE UNIQUE INDEX "parents_id_org_id_idx" ON "parents" USING btree ("id","org_id");',
      ''
    );
    expect(await runChecker(noUnique + goodChild)).toBe(1);
  });
});
