"use client";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Banner, Button, Card, KeyValueList, Page, PageHead, Pill } from "@/components/ui";
import { Loaded } from "@/features/errors/QueryState";
import { problemText } from "@/features/errors/problem-text";
import type { KycCase, KycStatus, Limits } from "@/lib/api/types";
import { formatAmount } from "@/lib/format";
import { safeExternalUrl } from "@/lib/safe-href";
import { useIntentKey } from "@/lib/use-intent-key";
import { startCase, useKyc, useLimits, useRefreshIdentity } from "./api";
import { IdentityForm } from "./IdentityForm";
import { KYC_LEVELS, kycLabel } from "./levels";

const rialText = (minor: string) => `${formatAmount(minor)} ریال`;

function CurrentLimits({ limits }: { limits: Limits }) {
  return (
    <Card className="mb-5">
      <KeyValueList
        rows={[
          { k: "سطح فعلی", v: kycLabel(limits.level), strong: true },
          { k: "سقف روزانه‌ی تراکنش", v: rialText(limits.dailyTxMinor) },
          { k: "سقف روزانه‌ی برداشت", v: rialText(limits.dailyWithdrawMinor) },
          ...(limits.perTxMinor ? [{ k: "سقف هر تراکنش", v: rialText(limits.perTxMinor) }] : []),
        ]}
      />
    </Card>
  );
}

function StartCase({ level }: { level: "2" | "3" }) {
  const intent = useIntentKey();
  const refresh = useRefreshIdentity();
  const start = useMutation({
    mutationFn: () => startCase(level, intent.keyFor({ level })),
    onSuccess: async () => {
      intent.done();
      await refresh();
    },
  });
  return (
    <>
      {start.isError && (
        <div role="alert">
          <Banner tone="bad">{problemText(start.error)}</Banner>
        </div>
      )}
      <Button className="mt-2" disabled={start.isPending} onClick={() => start.mutate()}>
        شروع این سطح
      </Button>
    </>
  );
}

function PendingCase({ c }: { c: KycCase }) {
  const url = safeExternalUrl(c.redirectUrl);
  return (
    <div className="mt-2 text-sm">
      <p>درخواست شما در حال بررسی است؛ نتیجه همین‌جا دیده می‌شود.</p>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="press mt-2 inline-flex min-h-12 items-center rounded-full bg-lapis px-6 font-bold text-white"
        >
          ادامه‌ی احراز هویت
        </a>
      )}
    </div>
  );
}

function Levels({ kyc }: { kyc: KycStatus }) {
  return (
    <ol>
      {KYC_LEVELS.slice(1).map((l) => {
        const done = kyc.level >= l.level;
        const next = kyc.nextLevel === l.level;
        const cases = kyc.cases.filter((c) => c.level === l.level);
        const pending = cases.find((c) => c.status === "pending");
        // The server lists cases newest first.
        const rejected = !done && !pending && cases[0]?.status === "rejected";
        return (
          <li key={l.level} className="border-t border-line py-4 first:border-t-0">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold">سطح {l.label}</h2>
              {done ? (
                <Pill tone="good">تکمیل‌شده</Pill>
              ) : pending ? (
                <Pill tone="warn">در حال بررسی</Pill>
              ) : (
                <Pill tone="warn">{l.eta}</Pill>
              )}
            </div>
            <p className="text-sm text-muted">{l.needs}</p>
            {rejected && <p className="text-sm text-bad">درخواست قبلی تأیید نشد.</p>}
            {!done && pending && <PendingCase c={pending} />}
            {next && !pending && l.level === 1 && <IdentityForm />}
            {next && !pending && kyc.canStartNext && l.level > 1 && (
              <StartCase level={l.level === 2 ? "2" : "3"} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function VerifyScreen() {
  const kyc = useKyc();
  const limits = useLimits(kyc.data?.level);
  const refresh = useRefreshIdentity();
  // A case decided while the page was open changes the level elsewhere too (header, limits, wallet).
  const level = kyc.data?.level;
  const seen = useRef(level);
  useEffect(() => {
    if (seen.current !== undefined && level !== undefined && level !== seen.current) void refresh();
    if (level !== undefined) seen.current = level;
  }, [level, refresh]);

  return (
    <Page>
      <PageHead title="احراز هویت" sub="فقط چیزی که کم دارید پرسیده می‌شود." back="/home" />
      <Loaded queries={{ kyc, limits }}>
        {(data) => (
          <>
            <CurrentLimits limits={data.limits} />
            {data.kyc.identity.verified && (
              <Banner tone="good">
                هویت تأییدشده: {data.kyc.identity.firstName} {data.kyc.identity.lastName}
                {data.kyc.identity.nationalId && (
                  <>
                    {" "}
                    (<bdi dir="ltr">{data.kyc.identity.nationalId}</bdi>)
                  </>
                )}
              </Banner>
            )}
            <Levels kyc={data.kyc} />
          </>
        )}
      </Loaded>
    </Page>
  );
}
