import {
  Field,
  FieldContent,
  FieldError,
  FieldLabel,
  FieldTitle,
} from '@ploutizo/ui/components/field';
import { Checkbox } from '@ploutizo/ui/components/checkbox';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { HouseholdSettingsFormSchema } from '@ploutizo/validators';
import {
  RadioGroup,
  RadioGroupItem,
} from '@ploutizo/ui/components/radio-group';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { Text } from '@ploutizo/ui/components/text';
import { formatCurrency } from '@ploutizo/utils/currency';
import {
  DEFAULT_SETTLEMENT_THRESHOLD_CENTS,
  settlementThresholdCentsFromMode,
  settlementThresholdDollarsFromCents,
  settlementThresholdModeFromCents,
} from '@ploutizo/utils/settlement-threshold';
import type { SettlementThresholdMode } from '@ploutizo/types';
import type { HouseholdSettingsForm as HouseholdSettingsFormType } from '@ploutizo/validators';
import {
  schemaSubmitValidator,
  useEntityForm,
} from '@/lib/forms/useEntityForm';
import { FormSubmitError } from '@/components/FormSubmitError';
import { LoadError } from '@/components/LoadError';
import { CurrencyInput } from '@/components/currency/CurrencyInput';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import {
  useGetHouseholdSettings,
  useUpdateHouseholdSettings,
} from '@/lib/data-access/household';

interface HouseholdSettingsFormFieldsProps {
  settlementThreshold: number | null;
  autoCheckImportRowWhenReady: boolean;
}

const toHouseholdSettingsFormDefaults = (
  settlementThreshold: number | null,
  autoCheckImportRowWhenReady: boolean
): HouseholdSettingsFormType => {
  const thresholdMode = settlementThresholdModeFromCents(settlementThreshold);
  const autoCheck = { autoCheckImportRowWhenReady };

  if (thresholdMode === 'app_default' || thresholdMode === 'immediate') {
    return { thresholdMode, ...autoCheck };
  }

  return {
    thresholdMode,
    thresholdDollars:
      settlementThresholdDollarsFromCents(settlementThreshold) ?? 0,
    ...autoCheck,
  };
};

const thresholdModeInputId = (mode: SettlementThresholdMode) =>
  `settlement-threshold-mode-${mode}`;

const ThresholdModeOption = ({
  mode,
  title,
  description,
}: {
  mode: SettlementThresholdMode;
  title: string;
  description: string;
}) => {
  const id = thresholdModeInputId(mode);

  return (
    <FieldLabel htmlFor={id}>
      <Field
        orientation="horizontal"
        className="h-full rounded-md border border-input p-2.5 has-[>[data-slot=field-content]]:items-start [&>[role=radio]]:mt-0.5"
      >
        <RadioGroupItem value={mode} id={id} className="shrink-0" />
        <FieldContent className="gap-0">
          <FieldTitle className="text-sm">{title}</FieldTitle>
          <Text variant="caption" className="text-xs leading-snug tabular-nums">
            {description}
          </Text>
        </FieldContent>
      </Field>
    </FieldLabel>
  );
};

const HouseholdSettingsFormFields = ({
  settlementThreshold,
  autoCheckImportRowWhenReady,
}: HouseholdSettingsFormFieldsProps) => {
  const mutation = useUpdateHouseholdSettings();
  const defaultThresholdLabel = formatCurrency(
    DEFAULT_SETTLEMENT_THRESHOLD_CENTS,
    { minimumFractionDigits: 0, maximumFractionDigits: 0 }
  );

  const { form, formRef, submitError } = useEntityForm<
    HouseholdSettingsFormType,
    {
      settlementThreshold: number | null;
      autoCheckImportRowWhenReady: boolean;
    }
  >({
    defaultValues: toHouseholdSettingsFormDefaults(
      settlementThreshold,
      autoCheckImportRowWhenReady
    ),
    validate: schemaSubmitValidator(HouseholdSettingsFormSchema),
    toPayload: (value) => ({
      settlementThreshold: settlementThresholdCentsFromMode(
        value.thresholdMode,
        value.thresholdDollars
      ),
      autoCheckImportRowWhenReady: value.autoCheckImportRowWhenReady,
    }),
    update: mutation,
  });

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex max-w-xl flex-col gap-4">
        <form.AppField name="thresholdMode">
          {(field) => (
            <RadioGroup
              value={field.state.value}
              onValueChange={(next) => field.handleChange(next)}
              className="grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]"
            >
              <ThresholdModeOption
                mode="app_default"
                title="Default"
                description={`Use ${defaultThresholdLabel}`}
              />
              <ThresholdModeOption
                mode="immediate"
                title="Immediate"
                description="Any card balance"
              />
              <ThresholdModeOption
                mode="custom"
                title="Custom"
                description="Set your own amount"
              />
            </RadioGroup>
          )}
        </form.AppField>

        <form.AppField name="autoCheckImportRowWhenReady">
          {(field) => (
            <Field orientation="horizontal">
              <Checkbox
                id="auto-check-import-row-when-ready"
                checked={field.state.value}
                onCheckedChange={(checked) =>
                  field.handleChange(checked === true)
                }
              />
              <FieldContent>
                <FieldLabel htmlFor="auto-check-import-row-when-ready">
                  Auto-check import rows when ready
                </FieldLabel>
                <Text variant="caption" className="text-muted-foreground">
                  During Review import, rows that become ready are checked
                  automatically.
                </Text>
              </FieldContent>
            </Field>
          )}
        </form.AppField>

        <form.Subscribe
          selector={(s) => ({
            thresholdMode: s.values.thresholdMode,
            autoCheckImportRowWhenReady: s.values.autoCheckImportRowWhenReady,
          })}
        >
          {({
            thresholdMode,
            autoCheckImportRowWhenReady: autoCheckFromForm,
          }) =>
            thresholdMode === 'custom' ? (
              <form.AppField
                name="thresholdDollars"
                validators={{
                  onChange: ({ value }: { value: number | undefined }) => {
                    const result = HouseholdSettingsFormSchema.safeParse({
                      thresholdMode: 'custom',
                      thresholdDollars: value,
                      autoCheckImportRowWhenReady: autoCheckFromForm,
                    });
                    if (!result.success) {
                      return result.error.issues
                        .map((issue) => issue.message)
                        .join(', ');
                    }
                  },
                }}
              >
                {(field) => (
                  <Field
                    data-invalid={
                      field.state.meta.errors.length > 0 || undefined
                    }
                  >
                    <FieldLabel htmlFor="settlement-threshold">
                      Amount
                    </FieldLabel>
                    <CurrencyInput
                      id="settlement-threshold"
                      className="w-auto min-w-32"
                      aria-invalid={field.state.meta.errors.length > 0}
                      value={field.state.value}
                      onChange={(v) => field.handleChange(v)}
                      onBlur={field.handleBlur}
                    />
                    {field.state.meta.errors.length > 0 ? (
                      <FieldError errors={field.state.meta.errors} />
                    ) : null}
                  </Field>
                )}
              </form.AppField>
            ) : null
          }
        </form.Subscribe>

        <div>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(isSubmitting) => (
              <LoadingButton type="submit" loading={isSubmitting}>
                Save changes
              </LoadingButton>
            )}
          </form.Subscribe>
        </div>
        <FormSubmitError message={submitError} />
      </div>
    </form>
  );
};

export const HouseholdSettingsForm = () => {
  const settingsQuery = useGetHouseholdSettings();
  const { data, isLoading } = settingsQuery;

  // Saving a form drawn from defaults would overwrite the stored settings.
  if (hasLoadFailed(settingsQuery)) {
    return (
      <LoadError
        label="household settings"
        isRetrying={settingsQuery.isFetching}
        onRetry={() => void settingsQuery.refetch()}
      />
    );
  }

  if (isLoading) {
    return <Skeleton className="h-9 w-48" />;
  }

  return (
    <HouseholdSettingsFormFields
      key={`${String(data?.settlementThreshold ?? 'unset')}-${String(data?.autoCheckImportRowWhenReady ?? true)}`}
      settlementThreshold={data?.settlementThreshold ?? null}
      autoCheckImportRowWhenReady={data?.autoCheckImportRowWhenReady ?? true}
    />
  );
};
