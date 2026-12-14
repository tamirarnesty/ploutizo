import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { sql } from 'drizzle-orm';

// The dev Neon branch scales to zero. First queries after idle pay
// compute-resume latency, which otherwise lands inside whichever tests
// happen to run first and blows their per-test timeout. Absorb that
// latency once here, before any timed test starts.
loadEnv({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

export default async () => {
  const { db } = await import('@ploutizo/db');
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      await Promise.all(
        Array.from({ length: 4 }, () => db.execute(sql`select 1`))
      );
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
};
