"use client";

import { useRef } from "react";
import { Controller, useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PhoneCall } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/textarea";
import FormField from "@/components/panel/FormField";
import PanelCard from "@/components/panel/PanelCard";
import SimpleSelect from "@/components/panel/SimpleSelect";
import { focusFirstInvalid } from "@/components/panel/mock";
import { LEAD_STATUSES, logCallSchema, type LogCallInput } from "@/lib/schemas/developer-leads";
import type { DeveloperLead } from "@/types/developer-leads";
import { logCallAction } from "@/app/[locale]/admin/promotoras-llamadas/[id]/server/actions";
import { LEAD_STATUS_LABELS, PHONE_TYPE_LABELS } from "./lead-ui";

const NO_NUMBER = "__none__";

type Props = {
  lead: DeveloperLead;
  /** "card": the panel on the developer page; "plain": just the form (inside the list's "Called" dialog). */
  variant?: "card" | "plain";
  /** After a call is saved (the page data is refreshed either way). */
  onLogged?: () => void;
};

/** "Log call": number used (one of the developer's), outcome, note and an optional callback date. */
export default function LogCallForm({ lead, variant = "card", onLogged }: Props) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const empty: LogCallInput = { numberUsed: lead.mainPhone?.number ?? "", outcome: "no_answer", note: "", nextCallAt: "" };
  const form = useForm<LogCallInput>({ resolver: zodResolver(logCallSchema), defaultValues: empty });
  const { register, control, handleSubmit, formState, setError, reset } = form;
  const e = formState.errors;
  const outcome = useWatch({ control, name: "outcome" });

  const onSubmit = handleSubmit(
    async (values) => {
      const res = await logCallAction(lead.id, values).catch(() => null);
      if (res?.ok) {
        toast.success(`Call logged: ${lead.company} · ${LEAD_STATUS_LABELS[values.outcome]}.`);
        reset({ ...empty, numberUsed: values.numberUsed });
        router.refresh();
        onLogged?.();
        return;
      }
      if (res?.fieldErrors) {
        for (const [path, message] of Object.entries(res.fieldErrors)) setError(path as FieldPath<LogCallInput>, { type: "server", message });
        focusFirstInvalid(formRef.current);
        return;
      }
      toast.error(res?.error === "not_found" ? "This developer no longer exists." : "Couldn't log the call. Try again.");
    },
    () => focusFirstInvalid(formRef.current)
  );

  const fields = (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Number used" error={e.numberUsed?.message}>
          {(p) => (
            <Controller
              control={control}
              name="numberUsed"
              render={({ field }) => (
                <SimpleSelect
                  id={p.id}
                  value={field.value || NO_NUMBER}
                  onChange={(v) => field.onChange(v === NO_NUMBER ? "" : v)}
                  options={[
                    ...lead.phones.map((ph) => ({ value: ph.number, label: `${ph.number} · ${PHONE_TYPE_LABELS[ph.type]}${ph.label ? ` (${ph.label})` : ""}` })),
                    { value: NO_NUMBER, label: "Not recorded" },
                  ]}
                />
              )}
            />
          )}
        </FormField>
        <FormField label="Outcome" error={e.outcome?.message}>
          {(p) => (
            <Controller
              control={control}
              name="outcome"
              render={({ field }) => <SimpleSelect id={p.id} value={field.value} onChange={field.onChange} options={LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_LABELS[s] }))} />}
            />
          )}
        </FormField>
      </div>
      <FormField label="Note" hint="Optional" error={e.note?.message}>
        {(p) => <Textarea {...p} rows={3} placeholder="What was said, who to ask for next time…" {...register("note")} />}
      </FormField>
      <FormField
        label="Call back on"
        required={outcome === "callback"}
        hint={outcome === "callback" ? "Spain time" : "Spain time · optional; empty clears the next call"}
        error={e.nextCallAt?.message}
      >
        {(p) => <Input {...p} type="datetime-local" {...register("nextCallAt")} />}
      </FormField>
      <Button type="submit" className="justify-self-start" disabled={formState.isSubmitting}>
        {formState.isSubmitting ? "Saving…" : "Log call"}
      </Button>
    </form>
  );

  if (variant === "plain") return fields;
  return (
    <PanelCard className="p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <PhoneCall aria-hidden className="size-4" />
        Log call
      </h2>
      {fields}
    </PanelCard>
  );
}
