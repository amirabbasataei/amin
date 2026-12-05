"use client";
import { useEffect, useState } from "react";
import * as Ic from "@/components/Icons";
import { Button, LinkButton, Page, PageHead } from "@/components/ui";
import { Loaded } from "@/features/errors/QueryState";
import { NewPocketForm } from "@/features/pockets/NewPocketForm";
import PocketCard from "@/features/pockets/PocketCard";
import { usePockets, useWallet } from "@/features/wallet/hooks";
import { useQueryParam } from "@/lib/use-query-param";

export default function Pockets() {
  const pockets = usePockets();
  const wallet = useWallet();
  const q = useQueryParam("new");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (q) setOpen(true);
  }, [q]);

  return (
    <Page wide>
      <PageHead
        back="/home"
        title="جیب‌ها"
        sub="برای هر هدف یک جیب با رنگ خودش بسازید."
        action={!open && <Button onClick={() => setOpen(true)}>جیب جدید</Button>}
      />
      {open && <NewPocketForm onClose={() => setOpen(false)} />}
      <Loaded queries={{ pockets, wallet }}>
        {(data) => (
          <ul className="stagger mb-10 grid gap-x-4 gap-y-6 pt-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.pockets
              .filter((p) => p.code !== "main")
              .map((p) => (
                <li key={p.id}>
                  <PocketCard p={p} holdings={data.wallet.holdings} />
                </li>
              ))}
          </ul>
        )}
      </Loaded>
      <section className="rounded-[28px] border border-line p-5">
        <h2 className="flex items-center gap-2 text-xl font-extrabold">
          <Ic.Gear />
          تنظیمات و قواعد جیب‌ها
        </h2>
        <p className="mb-4 text-sm text-muted">
          گرد کردن پرداخت‌ها، تقسیم پول ورودی و واریز یا پرداخت دوره‌ای. برای قفل کردن، وارد جیب هدف
          شوید.
        </p>
        <LinkButton variant="ghost" href="/auto">
          قواعد خودکار
        </LinkButton>
      </section>
    </Page>
  );
}
