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

const childTable = `
CREATE TABLE "children" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"parent_id" text
);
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

  it('rejects single-column FK with no ON DELETE clause', async () => {
    const bad = goodChild.replace(
      'FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id") ON DELETE SET NULL ("parent_id")',
      'FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id")'
    );
    expect(await runChecker(parents + bad)).toBe(1);
  });

  it('rejects bad FK recreated under same name after drop', async () => {
    const bad = goodChild.replace(
      'FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id") ON DELETE SET NULL ("parent_id")',
      'FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade'
    );
    expect(
      await runChecker(
        parents +
          goodChild +
          'ALTER TABLE "children" DROP CONSTRAINT "children_parent_org_fk";\n' +
          'ALTER TABLE "children" ADD CONSTRAINT "children_parent_org_fk" ' +
          bad.slice(bad.indexOf('FOREIGN KEY')) +
          '\n'
      )
    ).toBe(1);
  });

  it('rejects inline column REFERENCES single-column FK in CREATE TABLE', async () => {
    const child = `
CREATE TABLE "children" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"parent_id" text REFERENCES "parents"("id")
);
`;
    expect(await runChecker(parents + child)).toBe(1);
  });

  it('rejects inline table-level FOREIGN KEY single-column in CREATE TABLE', async () => {
    const child = `
CREATE TABLE "children" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"parent_id" text,
	CONSTRAINT "children_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "parents"("id")
);
`;
    expect(await runChecker(parents + child)).toBe(1);
  });

  it('accepts composite FK with no ON DELETE clause', async () => {
    const good = goodChild.replace(
      'FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id") ON DELETE SET NULL ("parent_id")',
      'FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id")'
    );
    expect(await runChecker(parents + good)).toBe(0);
  });

  it('rejects bad FK recreated under a grandfathered name after drop', async () => {
    const grandfathered = 'transactions_account_id_accounts_id_fk';
    const good = goodChild.replace('children_parent_org_fk', grandfathered);
    const bad = goodChild
      .replace('children_parent_org_fk', grandfathered)
      .replace(
        'FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id") ON DELETE SET NULL ("parent_id")',
        'FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade'
      );
    expect(
      await runChecker(
        parents +
          good +
          `ALTER TABLE "children" DROP CONSTRAINT "${grandfathered}";\n` +
          bad.slice(bad.indexOf('ALTER TABLE')) +
          '\n'
      )
    ).toBe(1);
  });

  it('accepts bad FK that is dropped and never recreated', async () => {
    const bad = goodChild.replace(
      'FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id") ON DELETE SET NULL ("parent_id")',
      'FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade'
    );
    expect(
      await runChecker(
        parents +
          bad +
          'ALTER TABLE "children" DROP CONSTRAINT "children_parent_org_fk";\n'
      )
    ).toBe(0);
  });

  it('rejects unnamed ADD FOREIGN KEY single-column with ON DELETE cascade', async () => {
    expect(
      await runChecker(
        parents +
          childTable +
          'ALTER TABLE "children" ADD FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade;\n'
      )
    ).toBe(1);
  });

  it('rejects unnamed ADD FOREIGN KEY single-column with no ON DELETE clause', async () => {
    expect(
      await runChecker(
        parents +
          childTable +
          'ALTER TABLE "children" ADD FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id");\n'
      )
    ).toBe(1);
  });

  it('rejects ADD COLUMN REFERENCES single-column to an org-owned parent', async () => {
    expect(
      await runChecker(
        parents +
          childTable +
          'ALTER TABLE "children" ADD COLUMN "other_parent_id" text REFERENCES "parents"("id");\n'
      )
    ).toBe(1);
  });

  it('accepts unnamed ADD FOREIGN KEY composite with column-specific SET NULL', async () => {
    expect(
      await runChecker(
        parents +
          childTable +
          'ALTER TABLE "children" ADD FOREIGN KEY ("parent_id","org_id") REFERENCES "public"."parents"("id","org_id") ON DELETE SET NULL ("parent_id");\n'
      )
    ).toBe(0);
  });

  it('accepts ADD COLUMN REFERENCES to a non-org-owned parent', async () => {
    expect(
      await runChecker(
        parents +
          childTable +
          'ALTER TABLE "children" ADD COLUMN "other_parent_id" text REFERENCES "orgs"("id");\n'
      )
    ).toBe(0);
  });

  it('fails closed on an unrecognized FK declaration shape', async () => {
    expect(
      await runChecker(
        parents +
          'ALTER TABLE children ADD FOREIGN KEY (parent_id) REFERENCES parents(id);\n'
      )
    ).toBe(1);
  });
});
