"use client";
import type { ReactNode } from "react";
import { Button, Card, Page, PageHead, type KeyValue } from "@/components/ui";
import type { Problem } from "@/lib/problem";
import type { Tx } from "@/lib/types";
import { Blocker } from "./Blocker";
import { Invoice } from "./Invoice";
import { problemMessage } from "./problem-messages";
import { Receipt } from "./Receipt";
import type { Operation, Submit } from "./use-operation";

export interface FlowHead {
  title: string;
  sub?: string;
  back?: string;
}

/** What the review step shows, and how its confirm button submits. */
export interface InvoiceSpec {
  title: string;
  rows: KeyValue[];
  terms?: string[];
  /** Shown above the invoice, e.g. a pending-legal-review notice. */
  banner?: ReactNode;
  confirm: ReactNode;
  submit: Submit;
}

/** What the final step shows for a finished operation. */
export type DoneSpec =
  | { heading: string; note?: string }
  /** The operation was accepted but ended badly (failed payment, returned payout). */
  | { problem: Problem }
  /** A page-specific result, e.g. the gift card. */
  | { custom: ReactNode; head: FlowHead };

function ExpiredQuote({ onRefresh }: { onRefresh: () => void }) {
  const m = problemMessage({ code: "QUOTE_EXPIRED" });
  return (
    <Card>
      <h2 className="text-lg font-bold">{m.title}</h2>
      <p className="mb-3 text-muted">{m.next}</p>
      <Button onClick={onRefresh}>گرفتن نرخ جدید</Button>
    </Card>
  );
}

/**
 * The one flow every money operation goes through: form -> review (invoice) -> receipt, with
 * the blocked, expired and failed states in between. The page supplies only what differs:
 * the form fields, the invoice rows and the receipt wording. State lives in `useOperation`.
 *
 * `form`, `invoice` and `done` are functions so each is evaluated only in its own step; they
 * can therefore use values that exist only then (the chosen asset, the computed quote).
 */
export function OperationFlow({
  op,
  head,
  doneTitle,
  frame,
  gate,
  problem,
  form,
  invoice,
  done,
}: {
  op: Operation;
  head: FlowHead;
  /** Page title once finished; defaults to the form title. */
  doneTitle?: string;
  /** Wraps the form and review steps (tabs, notices); not the receipt. */
  frame?: (body: ReactNode) => ReactNode;
  /** The operation cannot even start: shown instead of the form, with no way back. */
  gate?: Problem | null;
  /** Found when reviewing: shown instead of the invoice, with a way back to the form. */
  problem?: Problem | null;
  form: () => ReactNode;
  invoice: () => InvoiceSpec;
  /** Left out by a flow that finishes elsewhere (the payment gateway). */
  done?: (tx: Tx) => DoneSpec;
}) {
  if (op.phase === "done" && op.tx && done) {
    const d = done(op.tx);
    if ("custom" in d)
      return (
        <Page>
          <PageHead {...d.head} />
          {d.custom}
        </Page>
      );
    return (
      <Page>
        <PageHead title={doneTitle ?? head.title} />
        {"problem" in d ? (
          <Blocker problem={d.problem} />
        ) : (
          <Receipt tx={op.tx} heading={d.heading} note={d.note} />
        )}
      </Page>
    );
  }

  const blocking = problem ?? op.failure;
  let body: ReactNode;
  if (gate) body = <Blocker problem={gate} />;
  else if (op.phase === "form") body = form();
  else if (blocking) body = <Blocker problem={blocking} onBack={op.back} />;
  else if (op.quote.expired) body = <ExpiredQuote onRefresh={op.quote.refresh} />;
  else {
    const inv = invoice();
    body = (
      <>
        {inv.banner}
        <Invoice
          title={inv.title}
          rows={inv.rows}
          terms={inv.terms}
          confirm={inv.confirm}
          busy={op.submitting}
          onConfirm={() => void op.run(inv.submit)}
          onBack={op.back}
        />
      </>
    );
  }

  return (
    <Page>
      <PageHead {...head} />
      {frame ? frame(body) : body}
    </Page>
  );
}
