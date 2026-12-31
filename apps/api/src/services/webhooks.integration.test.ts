import { afterAll, describe, expect, it } from 'vitest';
import { orgs } from '@ploutizo/db/schema';
import { createOrgContext, withOrgDb } from '@ploutizo/db/org';
import { systemDb } from '@ploutizo/db/system';
import { eq } from 'drizzle-orm';
import { dispatchWebhookEvent } from './webhooks';
import type { WebhookEvent } from '@clerk/backend';
import { deleteOrg, seedOrg } from '@/__tests__/data';
import { listOrgCategories } from '@/data/categories';

const ORG_ID = 'org_webhooks_household';
const OTHER_ORG_ID = 'org_webhooks_other';

const organizationEvent = (
  type: 'organization.created' | 'organization.updated',
  name: string
) =>
  ({
    type,
    data: { id: ORG_ID, name, image_url: `https://img.test/${name}` },
  }) as unknown as WebhookEvent;

const readOrg = async (id: string) => {
  const rows = await systemDb
    .select({ name: orgs.name, imageUrl: orgs.imageUrl })
    .from(orgs)
    .where(eq(orgs.id, id));
  return rows.at(0);
};

describe('Clerk organization webhooks', () => {
  afterAll(async () => {
    await deleteOrg(ORG_ID);
    await deleteOrg(OTHER_ORG_ID);
  });

  it('creates a household with its default categories, then updates only that household', async () => {
    await seedOrg(OTHER_ORG_ID, 'Other');

    await dispatchWebhookEvent(
      organizationEvent('organization.created', 'Before')
    );
    expect(await readOrg(ORG_ID)).toEqual({
      name: 'Before',
      imageUrl: 'https://img.test/Before',
    });
    const seeded = await listOrgCategories(withOrgDb(createOrgContext(ORG_ID)));
    expect(seeded.length).toBeGreaterThan(0);

    await dispatchWebhookEvent(
      organizationEvent('organization.updated', 'After')
    );
    expect(await readOrg(ORG_ID)).toEqual({
      name: 'After',
      imageUrl: 'https://img.test/After',
    });
    expect((await readOrg(OTHER_ORG_ID))?.name).toBe('Other');
  });
});
