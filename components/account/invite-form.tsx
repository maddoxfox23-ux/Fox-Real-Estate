"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-start">
        <div className="grid gap-1.5">
          <Label htmlFor="invite-email">Email</Label>
          <Input
            id="invite-email"
            type="email"
            autoComplete="off"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "invite-email-error" : undefined}
            {...register("email")}
          />
          {errors.email?.message ? (
            <p id="invite-email-error" role="alert" className="text-sm text-destructive">
              {errors.email.message}
            </p>
          ) : null}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="invite-role">Role</Label>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <Select
                items={ROLE_ITEMS}
                value={field.value ?? "member"}
                onValueChange={(value) => field.onChange(value ?? "member")}
              >
                <SelectTrigger id="invite-role" className="w-36" onBlur={field.onBlur}>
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
          {errors.role?.message ? (
            <p role="alert" className="text-sm text-destructive">
              {errors.role.message}
            </p>
          ) : null}
        </div>
        <div className="sm:pt-[1.375rem]">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Creating..." : "Create invite"}
          </Button>
        </div>
      </form>

      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      {token ? (
        <div className="grid gap-2 rounded-lg border bg-muted/40 p-3" role="status">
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
