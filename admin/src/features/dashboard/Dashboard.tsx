"use client";
import { Card, PageHeader, StatusPill } from "@/components/ui";
import { t } from "@/copy/fa";
import { useMe } from "@/features/auth/hooks";

/** پیشخوان: placeholder cards until the queues and key numbers exist (Phases 13, 14, 19, 27). */
export function Dashboard() {
  const me = useMe();
  const cards = [
    t.dashboard.cards.approvals,
    t.dashboard.cards.disputes,
    t.dashboard.cards.alerts,
    t.dashboard.cards.numbers,
  ];
  return (
    <>
      <PageHeader
        title={t.dashboard.title}
        description={me.data ? t.dashboard.welcome(me.data.fullName) : undefined}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((title) => (
          <Card key={title} title={title}>
            <StatusPill>{t.dashboard.soon}</StatusPill>
          </Card>
        ))}
      </div>
    </>
  );
}
