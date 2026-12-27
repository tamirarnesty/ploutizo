import { toast } from '@ploutizo/ui/components/sonner-api';
import { InviteMemberFormSchema } from '@ploutizo/validators';
import { Field, FieldError } from '@ploutizo/ui/components/field';
import { Input } from '@ploutizo/ui/components/input';
import { Label } from '@ploutizo/ui/components/label';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { useInviteMember } from '@/lib/data-access/org';
import { useEntityForm } from '@/lib/forms/useEntityForm';
import { getApiErrorCode } from '@/lib/queryClient';
import { useMembersInviteEmailInputRef } from './members-invite-focus';

const INVITE_ERROR_MESSAGES: Partial<Record<string, string>> = {
  INVALID_EMAIL: 'Enter a valid email address.',
  ALREADY_MEMBER: 'Already a member of this household.',
  INVITATION_PENDING: 'An invitation is already pending for this email.',
  QUOTA_EXCEEDED: 'Member limit reached for this household.',
};

export const InviteMemberForm = () => {
  const inviteEmailInputRef = useMembersInviteEmailInputRef();
  const inviteMutation = useInviteMember();

  const { form, formRef } = useEntityForm({
    defaultValues: { email: '' },
    toPayload: ({ email }) => email,
    create: inviteMutation,
    onClose: () => {
      toast.success(`Invite sent to ${form.state.values.email}.`);
      form.reset();
    },
    mapMutationError: (error) => ({
      field: 'email',
      message:
        INVITE_ERROR_MESSAGES[getApiErrorCode(error) ?? ''] ??
        "Couldn't send the invite. Try again.",
    }),
  });

  return (
    <form
      ref={formRef}
      // The browser's own email check would stop the submit before ours runs.
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
      className="flex flex-col gap-2"
    >
      <Label htmlFor="invite-email" className="text-sm font-medium">
        Invite member
      </Label>
      <form.Subscribe selector={(s) => s.isSubmitting}>
        {(isSubmitting) => (
          <div className="flex gap-2">
            <form.AppField
              name="email"
              validators={{ onSubmit: InviteMemberFormSchema.shape.email }}
            >
              {(field) => (
                <Field
                  data-invalid={field.state.meta.errors.length > 0 || undefined}
                  className="flex-1 gap-1"
                >
                  <Input
                    ref={inviteEmailInputRef}
                    id="invite-email"
                    type="email"
                    autoComplete="email"
                    placeholder="Email address"
                    value={field.state.value}
                    // What comes back is about the email that was sent.
                    readOnly={isSubmitting}
                    onChange={(e) => field.handleChange(e.target.value)}
                    // Not `handleBlur`, which would clear a message that is
                    // still true. A change clears it.
                    onBlur={() => {
                      if (field.state.value && field.state.meta.isValid) {
                        void field.validate('submit');
                      }
                    }}
                    aria-invalid={field.state.meta.errors.length > 0}
                    className="flex-1"
                  />
                  <FieldError errors={field.state.meta.errors} />
                </Field>
              )}
            </form.AppField>
            <LoadingButton type="submit" loading={isSubmitting}>
              Send invite
            </LoadingButton>
          </div>
        )}
      </form.Subscribe>
    </form>
  );
};
