import { PaymentGatewayError } from "./port";
import { maskPan, ZarinpalGateway } from "./zarinpal";

/**
 * The adapter against canned HTTP: the success bodies are the shapes in Zarinpal's v4 documentation, the
 * error shapes the two it shows (`errors: {code, ...}` and `errors: {field: [message, code]}`). Nothing here
 * touches the network.
 */
const MERCHANT = "00000000-0000-4000-8000-000000000000";
const AUTHORITY = "A0000000000000000000000000000wwOGYpd";

interface Sent {
  url: string;
  init: RequestInit;
}

function gateway(
  reply: string | object | Error,
  options: { sandbox?: boolean; status?: number } = {},
) {
  const sent: Sent[] = [];
  const fetchStub = ((url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), init: init ?? {} });
    if (reply instanceof Error) return Promise.reject(reply);
    const text = typeof reply === "string" ? reply : JSON.stringify(reply);
    return Promise.resolve(new Response(text, { status: options.status ?? 200 }));
  }) as typeof fetch;
  const zarinpal = new ZarinpalGateway({
    merchantId: MERCHANT,
    sandbox: options.sandbox ?? false,
    fetch: fetchStub,
  });
  return { zarinpal, sent };
}

const ok = (data: object) => ({ data, errors: [] });
const refused = (code: number) => ({
  data: [],
  errors: { code, message: "refused", validations: [] },
});

async function failure(work: Promise<unknown>): Promise<PaymentGatewayError> {
  try {
    await work;
  } catch (err) {
    expect(err).toBeInstanceOf(PaymentGatewayError);
    return err as PaymentGatewayError;
  }
  throw new Error("expected a PaymentGatewayError");
}

describe("Zarinpal request", () => {
  const payment = {
    amountRialMinor: 1_000_000n,
    description: "top-up",
    callbackUrl: "https://api.example.ir/psp/callback",
  };

  it("sends rial, the stored amount as an integer, and auto_verify off", async () => {
    const { zarinpal, sent } = gateway(
      ok({ code: 100, message: "Success", authority: AUTHORITY, fee_type: "Merchant", fee: 100 }),
    );
    await expect(zarinpal.request(payment)).resolves.toEqual({
      authority: AUTHORITY,
      redirectUrl: `https://payment.zarinpal.com/pg/StartPay/${AUTHORITY}`,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe("https://payment.zarinpal.com/pg/v4/payment/request.json");
    expect(sent[0]?.init.method).toBe("POST");
    expect(sent[0]?.init.redirect).toBe("error");
    expect(sent[0]?.init.signal).toBeInstanceOf(AbortSignal);
    const body = String(sent[0]?.init.body);
    expect(body).toContain('"amount":1000000');
    expect(JSON.parse(body)).toEqual({
      merchant_id: MERCHANT,
      currency: "IRR",
      description: "top-up",
      callback_url: payment.callbackUrl,
      metadata: { auto_verify: false },
      amount: 1_000_000,
    });
  });

  it("writes an amount beyond 2^53 digit for digit", async () => {
    const { zarinpal, sent } = gateway(ok({ code: 100, authority: AUTHORITY }));
    await zarinpal.request({ ...payment, amountRialMinor: 9_007_199_254_740_993n });
    expect(String(sent[0]?.init.body)).toContain('"amount":9007199254740993');
  });

  it("uses the sandbox host for the call and the payment page", async () => {
    const authority = "S00000000000000000000000000000000000";
    const { zarinpal, sent } = gateway(ok({ code: 100, authority }), { sandbox: true });
    const started = await zarinpal.request(payment);
    expect(sent[0]?.url).toBe("https://sandbox.zarinpal.com/pg/v4/payment/request.json");
    expect(started.redirectUrl).toBe(`https://sandbox.zarinpal.com/pg/StartPay/${authority}`);
    expect(zarinpal.sandbox).toBe(true);
  });

  it.each([-9, -10, -11, -12, -14, -15, -41])("reports error %i as a refusal", async (code) => {
    const { zarinpal } = gateway(refused(code), { status: 422 });
    const err = await failure(zarinpal.request(payment));
    expect(err).toMatchObject({ reason: "refused", code: String(code) });
    expect(err.message).not.toContain(MERCHANT);
  });

  it.each([
    ["an HTML error page", "<html>502</html>"],
    ["an empty object", {}],
    ["a success without an authority", ok({ code: 100 })],
    ["an authority that is not one", ok({ code: 100, authority: "../../x" })],
  ])("treats %s as no payment", async (_name, reply) => {
    const { zarinpal } = gateway(reply, { status: 502 });
    await failure(zarinpal.request(payment));
  });

  it("treats a network failure or a timeout as unavailable, without repeating the request body", async () => {
    const timeout = Object.assign(new Error(`aborted ${MERCHANT}`), { name: "TimeoutError" });
    const { zarinpal, sent } = gateway(timeout);
    const err = await failure(zarinpal.request(payment));
    expect(err.reason).toBe("unavailable");
    expect(err.message).toContain("TimeoutError");
    expect(err.message).not.toContain(MERCHANT);
    expect(sent).toHaveLength(1);
  });
});

describe("Zarinpal verify", () => {
  const success = (code: number) =>
    `{"data":{"code":${code},"message":"Verified","card_hash":"1EBE3EBE","card_pan":"502229******5995",` +
    `"ref_id":90071992547409931,"fee_type":"Merchant","fee":3500},"errors":[]}`;

  it.each([
    [100, false],
    [101, true],
  ])(
    "code %i is paid (already verified: %s), keeping every digit of ref_id",
    async (code, again) => {
      const { zarinpal, sent } = gateway(success(code));
      await expect(zarinpal.verify(AUTHORITY, 250_000n)).resolves.toEqual({
        kind: "paid",
        alreadyVerified: again,
        refId: "90071992547409931",
        cardPanMasked: "502229******5995",
        cardHash: "1EBE3EBE",
        feeMinor: 3500n,
        feeType: "Merchant",
      });
      expect(sent[0]?.url).toBe("https://payment.zarinpal.com/pg/v4/payment/verify.json");
      expect(JSON.parse(String(sent[0]?.init.body))).toEqual({
        merchant_id: MERCHANT,
        authority: AUTHORITY,
        amount: 250_000,
      });
    },
  );

  it.each([
    [-50, "amount_mismatch"],
    [-51, "not_paid"],
    [-53, "unknown_payment"],
    [-54, "unknown_payment"],
    [-55, "unknown_payment"],
  ])("code %i is a verdict: %s", async (code, kind) => {
    const { zarinpal } = gateway(refused(code), { status: 401 });
    await expect(zarinpal.verify(AUTHORITY, 1n)).resolves.toEqual({ kind, code: String(code) });
  });

  it("reads a verdict from the field-list error shape too", async () => {
    const { zarinpal } = gateway({
      message: "Invalid authority",
      errors: { authority: ["Invalid authority.", "-54"] },
    });
    await expect(zarinpal.verify(AUTHORITY, 1n)).resolves.toEqual({
      kind: "unknown_payment",
      code: "-54",
    });
  });

  it.each([
    ["an unexpected error", refused(-52)],
    ["too many attempts", refused(-12)],
    ["an inactive terminal", refused(-11)],
    ["an unlisted code", ok({ code: 200 })],
    ["a success code inside errors", refused(100)],
    ["nothing at all", ""],
  ])("never reads %s as a verdict", async (_name, reply) => {
    const { zarinpal } = gateway(reply, { status: 500 });
    expect((await failure(zarinpal.verify(AUTHORITY, 1n))).reason).toBe("unavailable");
  });
});

describe("Zarinpal inquiry and unVerified", () => {
  it.each(["VERIFIED", "PAID", "IN_BANK", "FAILED", "REVERSED"])("reads status %s", async (s) => {
    const { zarinpal, sent } = gateway(ok({ status: s, code: 100, message: "Success" }));
    await expect(zarinpal.inquiry(AUTHORITY)).resolves.toBe(s);
    expect(sent[0]?.url).toBe("https://payment.zarinpal.com/pg/v4/payment/inquiry.json");
    expect(JSON.parse(String(sent[0]?.init.body))).toEqual({
      merchant_id: MERCHANT,
      authority: AUTHORITY,
    });
  });

  it("treats an error or an unknown status as no answer", async () => {
    const invalid = gateway({
      message: "Invalid authority",
      errors: { authority: ["Invalid authority.", "-54"] },
    });
    expect((await failure(invalid.zarinpal.inquiry(AUTHORITY))).code).toBe("-54");
    const odd = gateway(ok({ status: "SOMETHING", code: 100 }));
    await failure(odd.zarinpal.inquiry(AUTHORITY));
  });

  it("lists the authorities the gateway holds as unverified", async () => {
    const { zarinpal, sent } = gateway(
      ok({
        code: "100",
        message: "Success",
        authorities: [
          { authority: AUTHORITY, amount: 1000, callback_url: "https://x", referer: "", date: "" },
          { authority: 5 },
        ],
      }),
    );
    await expect(zarinpal.listUnverified()).resolves.toEqual([AUTHORITY]);
    expect(sent[0]?.url).toBe("https://payment.zarinpal.com/pg/v4/payment/unVerified.json");
    await failure(gateway(refused(-10)).zarinpal.listUnverified());
  });
});

describe("card numbers", () => {
  it("are never kept beyond the first six and last four digits", () => {
    expect(maskPan("502229******5995")).toBe("502229******5995");
    expect(maskPan("5022291234565995")).toBe("502229******5995");
    expect(maskPan("50222912****5995")).toBe("502229******5995");
    expect(maskPan("5022-29xx-xxxx-5995")).toBe("502229******5995");
    expect(maskPan("junk")).toBeNull();
    expect(maskPan(undefined)).toBeNull();
  });
});
