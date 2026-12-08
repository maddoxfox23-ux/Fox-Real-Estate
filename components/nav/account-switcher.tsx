"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronsUpDownIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/validations/result";

export type SwitcherAccount = {
  id: string;
  name: string;
  role: "owner" | "member";
  isActive: boolean;
};

type Props = {
  accounts: SwitcherAccount[];
  action: (input: { accountId: string }) => Promise<ActionResult<{ accountId: string }>>;
};

export function AccountSwitcher({ accounts, action }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (accounts.length <= 1) return null;

  const active = accounts.find((account) => account.isActive) ?? accounts[0];

  const select = (accountId: string) => {
    if (accountId === active.id) return;
    startTransition(async () => {
      const result = await action({ accountId });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Switch account, current: ${active.name}`}
        disabled={pending}
        className={cn(
          "inline-flex h-8 max-w-48 items-center gap-1.5 rounded-md border bg-background px-2.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        )}
      >
        <span className="truncate">{active.name}</span>
        <ChevronsUpDownIcon className="size-3.5 shrink-0" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Portfolios</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={active.id} onValueChange={select}>
            {accounts.map((account) => (
              <DropdownMenuRadioItem key={account.id} value={account.id}>
                <span className="truncate">{account.name}</span>
                <span className="text-xs text-muted-foreground">
                  {account.role === "owner" ? "Owner" : "Member"}
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
