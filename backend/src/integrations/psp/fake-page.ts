import type { FastifyInstance, FastifyReply } from "fastify";
import { FAKE_PENDING_MS, FAKE_PSP_PATH, type FakePaymentGateway } from "./fake";

/** The four outcomes of the fake payment page: what happens at the "bank", and what the browser then claims. */
const ACTIONS = {
  ok: { label: "پرداخت موفق", claims: "OK" },
  cancel: { label: "انصراف", claims: "NOK" },
  pending: { label: "در انتظار بانک", claims: "OK" },
  fail: { label: "پرداخت ناموفق", claims: "OK" },
} as const;
type Action = keyof typeof ACTIONS;

const isAction = (v: string): v is Action => Object.hasOwn(ACTIONS, v);

function act(gateway: FakePaymentGateway, authority: string, action: Action): void {
  if (action === "ok") gateway.pay(authority);
  else if (action === "pending") gateway.pay(authority, FAKE_PENDING_MS);
  // `fail` declines but still returns Status=OK, so only server-side verification can tell.
  else gateway.decline(authority);
}

function html(reply: FastifyReply, status: number, body: string) {
  return reply
    .status(status)
    .header("content-type", "text/html; charset=utf-8")
    .header("cache-control", "no-store")
    .header(
      "content-security-policy",
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    )
    .send(
      `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">` +
        `<meta name="viewport" content="width=device-width, initial-scale=1"><title>درگاه آزمایشی</title><link rel="icon" href="data:,">` +
        `<style>body{font-family:sans-serif;max-width:24rem;margin:3rem auto;padding:0 1rem}` +
        `a{display:block;margin:.6rem 0;padding:.8rem;border:1px solid #888;border-radius:.8rem;` +
        `text-align:center;text-decoration:none}</style></head><body>${body}</body></html>`,
    );
}

/**
 * The fake gateway's hosted page, as plain Fastify routes so they are in no OpenAPI document and exist only
 * where `PSP_PROVIDER=fake` outside production (`bootstrap.ts`). Choices are links: a form post that
 * redirects across origins would run into `form-action`.
 */
export function registerFakePspPage(fastify: FastifyInstance, gateway: FakePaymentGateway): void {
  fastify.get<{ Params: { authority: string } }>(`${FAKE_PSP_PATH}/:authority`, (req, reply) => {
    const payment = gateway.find(req.params.authority);
    if (!payment) return html(reply, 404, "<h1>این پرداخت پیدا نشد</h1>");
    // `payment.authority` is the gateway's own string, never the one from the address.
    const links = Object.entries(ACTIONS)
      .map(([id, a]) => `<a href="${FAKE_PSP_PATH}/${payment.authority}/${id}">${a.label}</a>`)
      .join("");
    return html(
      reply,
      200,
      `<h1>درگاه پرداخت آزمایشی</h1><p>مبلغ: <bdi dir="ltr">${payment.amountRialMinor.toString(10)}</bdi> ریال</p>` +
        `<p>پول واقعی جابه‌جا نمی‌شود.</p>${links}`,
    );
  });

  fastify.get<{ Params: { authority: string; action: string } }>(
    `${FAKE_PSP_PATH}/:authority/:action`,
    (req, reply) => {
      const { authority, action } = req.params;
      if (!gateway.find(authority) || !isAction(action)) {
        return html(reply, 404, "<h1>این پرداخت پیدا نشد</h1>");
      }
      act(gateway, authority, action);
      const back = gateway.returnUrl(authority, ACTIONS[action].claims);
      return reply
        .status(303)
        .header("location", back ?? "/")
        .send();
    },
  );
}
