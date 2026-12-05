import { env } from "./env";

/** The sibling products' own sites, keyed by the code of the pocket that holds their assets. */
export const PRODUCT_SITES: Record<string, { name: string; href: string }> = {
  amian: { name: "امیان", href: env.NEXT_PUBLIC_AMIAN_URL },
  qatreh: { name: "کریمان", href: env.NEXT_PUBLIC_KARIMAN_URL },
};
