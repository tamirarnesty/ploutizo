import { CreateOrganization } from '@clerk/tanstack-react-start';
import { Text } from '@ploutizo/ui/components/text';
import { useEffect } from 'react';
import { ClerkCardFallback } from '@/components/ClerkCardFallback';

const HouseholdFormFallback = () => {
  // Clerk focuses the name while this fallback still hides its form, which
  // does nothing, so focus it once the fallback goes away.
  useEffect(() => () => document.getElementById('name-field')?.focus(), []);

  return (
    <ClerkCardFallback
      title="Create organization"
      height="h-[268px]"
      className="w-[27rem] px-[19px] pt-[15px] pb-4 text-left"
    />
  );
};

export const Onboarding = () => {
  return (
    <div className="min-h-screen bg-background pt-[20vh]">
      <div className="mx-auto w-full max-w-md space-y-4 px-6">
        <div className="space-y-2">
          <Text as="h1" variant="h1">
            Create your household
          </Text>
          <Text variant="body-sm" className="text-muted-foreground">
            A household groups your accounts and members together.
          </Text>
        </div>
        <CreateOrganization
          afterCreateOrganizationUrl="/dashboard"
          fallback={<HouseholdFormFallback />}
        />
      </div>
    </div>
  );
};
