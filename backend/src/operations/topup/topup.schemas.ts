import { z } from "zod";
import { TOPUP_STATUSES } from "./topup.rules";

const minorString = z
  .string()
  .regex(/^[1-9]\d{0,17}$/)
  .describe("Rial minor units as a decimal string");
const isoDate = z.string().describe("ISO 8601, UTC");

export const createTopupBody = z.strictObject({
  pocketId: z.uuid().describe("The customer's own pocket the money goes into"),
  amountMinor: minorString,
});

export const topupView = z.object({
  id: z.uuid(),
  status: z
    .enum(TOPUP_STATUSES)
    .describe("`succeeded` means the money is in the pocket; `needs_review` waits for staff"),
  amountMinor: minorString,
  pocketId: z.uuid(),
  createdAt: isoDate,
  updatedAt: isoDate,
  transactionRef: z.string().nullable().describe("The ledger reference once credited"),
  gatewayRefId: z.string().nullable().describe("The bank's tracking number"),
  cardMasked: z.string().nullable(),
  redirectUrl: z
    .string()
    .nullable()
    .describe("The gateway's payment page, while the payment can still be made"),
});

export const createTopupResponse = z.object({
  topup: topupView,
  redirectUrl: z.string().describe("Send the browser here"),
});

export const topupParams = z.object({ id: z.uuid() });

/** What the gateway appends to the callback address. Nothing here is trusted; extra values are ignored. */
export const pspCallbackQuery = z.object({
  Authority: z.string().max(200).optional(),
  Status: z.string().max(20).optional(),
});
