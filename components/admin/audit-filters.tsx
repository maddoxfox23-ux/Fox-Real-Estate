"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ENTITY_META, ENTITY_ORDER } from "@/components/admin/admin-shared";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  people: Array<{ id: string; name: string }>;
  /** Current (already validated) filter values from the URL. */
  values: { entity: string; action: string; user: string; from: string; to: string };
};

const ALL = "all";

const ACTION_ITEMS = [
  { value: ALL, label: "Any action" },
  { value: "insert", label: "Added" },
  { value: "update", label: "Changed" },
  { value: "delete", label: "Removed" },
];

export function AuditFilters({ people, values }: Props) {
  const router = useRouter();
  const [entity, setEntity] = useState(values.entity || ALL);
  const [action, setAction] = useState(values.action || ALL);
  const [user, setUser] = useState(values.user || ALL);
  const [from, setFrom] = useState(values.from);
  const [to, setTo] = useState(values.to);

  const entityItems = [
    { value: ALL, label: "Everything" },
    ...ENTITY_ORDER.map((e) => ({ value: e, label: ENTITY_META[e].label })),
  ];
  const userItems = [{ value: ALL, label: "Anyone" }, ...people.map((p) => ({ value: p.id, label: p.name }))];

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (entity !== ALL) params.set("entity", entity);
    if (action !== ALL) params.set("action", action);
    if (user !== ALL) params.set("user", user);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const query = params.toString();
    router.push(query ? `/admin/audit?${query}` : "/admin/audit");
  };

  const clear = () => {
    setEntity(ALL);
    setAction(ALL);
    setUser(ALL);
    setFrom("");
    setTo("");
    router.push("/admin/audit");
  };

  return (
    <form
      onSubmit={apply}
      aria-label="Filter the audit log"
      className="grid gap-4 rounded-xl border bg-card p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
    >
      <FormField id="audit-filter-user" label="Who">
        <Select items={userItems} value={user} onValueChange={(v) => setUser(v ?? ALL)}>
          <SelectTrigger id="audit-filter-user" className="w-full">
            <SelectValue placeholder="Anyone" />
          </SelectTrigger>
          <SelectContent>
            {userItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField id="audit-filter-entity" label="What">
        <Select items={entityItems} value={entity} onValueChange={(v) => setEntity(v ?? ALL)}>
          <SelectTrigger id="audit-filter-entity" className="w-full">
            <SelectValue placeholder="Everything" />
          </SelectTrigger>
          <SelectContent>
            {entityItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField id="audit-filter-action" label="Action">
        <Select items={ACTION_ITEMS} value={action} onValueChange={(v) => setAction(v ?? ALL)}>
          <SelectTrigger id="audit-filter-action" className="w-full">
            <SelectValue placeholder="Any action" />
          </SelectTrigger>
          <SelectContent>
            {ACTION_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField id="audit-filter-from" label="From">
        <Input id="audit-filter-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      </FormField>
      <FormField id="audit-filter-to" label="To">
        <Input id="audit-filter-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </FormField>
      <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-5">
        <Button type="submit">Apply</Button>
        <Button type="button" variant="outline" onClick={clear}>
          Clear
        </Button>
      </div>
    </form>
  );
}
