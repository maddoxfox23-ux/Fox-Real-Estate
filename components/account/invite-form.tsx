"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { FormActions, FormErrorBanner } from "@/components/layout/form-kit";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CopyLinkButton } from "@/components/account/copy-link-button";
import {
  accountRoleSchema,
  inviteSchema,
  type InviteInput,
  type InviteValues,
} from "@/lib/validations/account";
import type { ActionResult } from "@/lib/validations/result";
import type { Tables } from "@/src/types/supabase";

const ROLE_ITEMS = accountRoleSchema.options.map((value) => ({
  value,
  label: value === "owner" ? "Owner" : "Member",
}));

type Props = {
  action: (input: InviteInput) => Promise<ActionResult<Tables<"account_invites">>>;
};

export function InviteForm({ action }: Props) {
  const [formError, setFormError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InviteInput, unknown, InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: "member" },
  });

  const onSubmit = async (values: InviteValues) => {
    setFormError(null);
    setToken(null);
    const result = await action(values);
    if (!result.ok) {
      const emailError = result.fieldErrors?.email?.[0];
      const roleError = result.fieldErrors?.role?.[0];
      if (emailError) setError("email", { type: "server", message: emailError });
      if (roleError) setError("role", { type: "server", message: roleError });
      if (!emailError && !roleError) setFormError(result.error);
      return;
    }
    setOrigin(window.location.origin);
    setToken(result.data.token);
    reset({ email: "", role: values.role });
  };

  return (
    <div className="grid gap-4">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid max-w-2xl gap-5">
        {formError ? <FormErrorBanner message={formError} /> : null}
        <FormField id="invite-email" label="Email" required error={errors.email?.message}>
          <Input
            id="invite-email"
            type="email"
            autoComplete="off"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "invite-email-error" : undefined}
            {...register("email")}
          />
        </FormField>
        <FormField id="invite-role" label="Role" error={errors.role?.message}>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <Select
                items={ROLE_ITEMS}
                value={field.value ?? "member"}
                onValueChange={(value) => field.onChange(value ?? "member")}
              >
                <SelectTrigger
                  id="invite-role"
                  className="w-full"
                  onBlur={field.onBlur}
                  aria-invalid={errors.role ? true : undefined}
                  aria-describedby={errors.role ? "invite-role-error" : undefined}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        <FormActions>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Creating..." : "Create invite"}
          </Button>
        </FormActions>
      </form>

      {token ? (
        <div className="grid max-w-2xl gap-2 rounded-xl border bg-muted/40 p-4" role="status">
          <p className="text-sm font-medium">Invite created. Share this link:</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-background px-2 py-1 text-xs">
              {origin}/invite/{token}
            </code>
            <CopyLinkButton token={token} />
          </div>
          <p className="text-xs text-muted-foreground">No email is sent. Send the link to the invitee yourself.</p>
        </div>
      ) : null}
    </div>
  );
}
