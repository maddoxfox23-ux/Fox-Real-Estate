"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { useReverifiedAction } from "@/components/admin/use-reverified-action";
import { FormErrorBanner } from "@/components/layout/form-kit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/validations/result";

const NONE = "none";

type Props = {
  roles: Array<{ id: string; name: string }>;
  disabled?: boolean;
  action: (input: {
    name: string;
    description: string;
    copyFromRoleId?: string;
  }) => Promise<ActionResult<unknown>>;
};

export function CreateRoleDialog({ roles, disabled = false, action: rawAction }: Props) {
  const action = useReverifiedAction(rawAction);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [copyFrom, setCopyFrom] = useState(NONE);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const copyItems = [
    { value: NONE, label: "Start with no permissions" },
    ...roles.map((r) => ({ value: r.id, label: `Copy permissions from ${r.name}` })),
  ];

  const reset = () => {
    setName("");
    setDescription("");
    setCopyFrom(NONE);
    setFormError(null);
    setFieldErrors({});
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    if (name.trim() === "") {
      setFieldErrors({ name: ["Enter a name for the role."] });
      return;
    }
    setSaving(true);
    try {
      const result = await action({
        name: name.trim(),
        description: description.trim(),
        copyFromRoleId: copyFrom === NONE ? undefined : copyFrom,
      });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setFormError(adminErrorMessage(result.error));
        return;
      }
      toast.success("Role created");
      setOpen(false);
      reset();
      router.refresh();
    } catch {
      setFormError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} disabled={disabled}>
        Create role
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a role</DialogTitle>
            <DialogDescription>
              A role is a set of permissions you can give to members. You can fine-tune the
              permissions after it is created.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} noValidate className="grid gap-4">
            {formError ? <FormErrorBanner message={formError} /> : null}
            <FormField id="new-role-name" label="Name" required error={fieldErrors.name?.[0]}>
              <Input
                id="new-role-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                aria-invalid={fieldErrors.name ? true : undefined}
                aria-describedby={fieldErrors.name ? "new-role-name-error" : undefined}
              />
            </FormField>
            <FormField
              id="new-role-description"
              label="Description (optional)"
              error={fieldErrors.description?.[0]}
            >
              <Textarea
                id="new-role-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </FormField>
            <FormField
              id="new-role-copy"
              label="Starting permissions"
              helper="Copying saves time: you only change what is different."
            >
              <Select
                items={copyItems}
                value={copyFrom}
                onValueChange={(value) => setCopyFrom(value ?? NONE)}
              >
                <SelectTrigger id="new-role-copy" className="w-full" aria-describedby="new-role-copy-hint">
                  <SelectValue placeholder="Start with no permissions" />
                </SelectTrigger>
                <SelectContent>
                  {copyItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Creating..." : "Create role"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
