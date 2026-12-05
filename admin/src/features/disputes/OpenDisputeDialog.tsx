"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Banner,
  Button,
  Dialog,
  SelectField,
  TextAreaField,
  TextField,
  useToast,
} from "@/components/ui";
import { t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import type { DisputeCategory } from "@/lib/api/types";
import { newIdempotencyKey } from "@/lib/idempotency";
import { useOpenDispute } from "./hooks";

const CATEGORIES: readonly DisputeCategory[] = [
  "transaction",
  "account",
  "identity",
  "bank",
  "other",
];

export function OpenDisputeDialog({
  userId,
  open,
  onClose,
}: {
  userId: string;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={t.disputes.open.title}>
      <OpenDisputeForm userId={userId} onClose={onClose} />
    </Dialog>
  );
}

/** Mounted only while the dialog is open: the form starts empty with a fresh key for this intent. */
function OpenDisputeForm({ userId, onClose }: { userId: string; onClose: () => void }) {
  const o = t.disputes.open;
  const router = useRouter();
  const create = useOpenDispute();
  const { notify } = useToast();
  const [key] = useState(newIdempotencyKey);
  const [category, setCategory] = useState<DisputeCategory>("transaction");
  const [subject, setSubject] = useState("");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const valid = subject.trim().length >= 3;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        create.mutate(
          {
            key,
            body: {
              userId,
              category,
              subject: subject.trim(),
              ...(ref.trim() ? { transactionRef: ref.trim() } : {}),
              ...(note.trim() ? { note: note.trim() } : {}),
            },
          },
          {
            onSuccess: (res) => {
              notify(o.done, "good");
              onClose();
              router.push(`/disputes/${res.dispute.id}`);
            },
          },
        );
      }}
    >
      {create.isError ? <Banner tone="bad">{problemMessage(create.error)}</Banner> : null}
      <SelectField
        label={o.category}
        value={category}
        onChange={(e) => setCategory(e.target.value as DisputeCategory)}
      >
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {t.disputes.category[c]}
          </option>
        ))}
      </SelectField>
      <TextField
        label={o.subject}
        hint={o.subjectHint}
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
        maxLength={120}
        required
      />
      <TextField
        label={o.ref}
        value={ref}
        onChange={(e) => setRef(e.target.value)}
        dir="ltr"
        autoComplete="off"
        maxLength={40}
      />
      <TextAreaField
        label={o.note}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        maxLength={2000}
      />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button type="submit" loading={create.isPending} disabled={!valid}>
          {o.submit}
        </Button>
      </div>
    </form>
  );
}
