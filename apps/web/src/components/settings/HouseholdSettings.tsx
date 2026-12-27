import { Label } from '@ploutizo/ui/components/label';
import { Page } from '@ploutizo/ui/components/page';
import { Text } from '@ploutizo/ui/components/text';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { HouseholdSettingsForm } from './HouseholdSettingsForm';
import { HouseholdOverviewSection } from './HouseholdOverviewSection';
import { MembersSection } from './MembersSection';

export const HouseholdSettings = () => (
  <Page>
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <AreaBoundary label="the household">
          <HouseholdOverviewSection />
        </AreaBoundary>
        <AreaBoundary label="members">
          <MembersSection />
        </AreaBoundary>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="settlement-threshold" className="text-sm font-medium">
            Settlement reminder threshold
          </Label>
          <Text variant="caption">
            Choose when card balance reminders start for this household.
          </Text>
        </div>
        <AreaBoundary label="household settings">
          <HouseholdSettingsForm />
        </AreaBoundary>
      </section>
    </div>
  </Page>
);
