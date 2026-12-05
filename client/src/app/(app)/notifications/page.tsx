import { Empty, Page, PageHead } from "@/components/ui";

/** Notifications arrive with Phase 24; until then there is nothing to list. */
export default function Notifications() {
  return (
    <Page>
      <PageHead title="اعلان‌ها" back="/home" />
      <Empty title="اعلانی ندارید." />
    </Page>
  );
}
