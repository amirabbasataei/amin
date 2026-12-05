import type { PublicPaths } from "@amin/contracts";
import { api, CSRF_PLACEHOLDER, intentHeaders } from "@/lib/api/client";
import type { Me } from "@/lib/api/types";
import { newIdempotencyKey } from "@/lib/idempotency";
import type { PasskeyApi } from "./passkey";
import type { StepUpApi } from "./StepUpDialog";

/**
 * Sign-in, sign-out, passkeys and step-up over the API. The server makes every challenge, checks every code
 * and signature and owns the session; these only carry the requests. The CSRF token is bound to the session,
 * so the one a sign-in returns replaces the old one.
 */
type Json<P extends keyof PublicPaths> = PublicPaths[P] extends {
  post: { requestBody: { content: { "application/json": infer B } } };
}
  ? B
  : never;

export const fetchMe = (): Promise<Me> => api.call(api.client.GET("/me"));

export const requestOtp = (phone: string, key: string) =>
  api.call(
    api.client.POST("/auth/otp/request", {
      params: { header: intentHeaders(key) },
      body: { phone },
    }),
  );

export async function verifyOtp(phone: string, code: string): Promise<Me> {
  const res = await api.call(
    api.client.POST("/auth/otp/verify", {
      params: { header: CSRF_PLACEHOLDER },
      body: { phone, code },
    }),
  );
  api.setCsrfToken(res.csrfToken);
  return res.user;
}

export async function logout(): Promise<void> {
  // Fetch a token that matches the cookies as they are now (another tab may have signed in since).
  api.clearCsrfToken();
  await api.call(api.client.POST("/auth/logout", { params: { header: CSRF_PLACEHOLDER } }));
  // The token was bound to the session that just ended.
  api.clearCsrfToken();
}

export const passkeyApi: PasskeyApi = {
  async registrationOptions() {
    const res = await api.call(
      api.client.POST("/me/passkeys/options", { params: { header: CSRF_PLACEHOLDER } }),
    );
    return res as unknown as Awaited<ReturnType<PasskeyApi["registrationOptions"]>>;
  },
  async register(body) {
    // The challenge in the body is single use, so each ceremony is its own intent.
    await api.call(
      api.client.POST("/me/passkeys", {
        params: { header: intentHeaders(newIdempotencyKey()) },
        body: body as unknown as Json<"/me/passkeys">,
      }),
    );
  },
  async loginOptions() {
    const res = await api.call(
      api.client.POST("/auth/passkey/login/options", { params: { header: CSRF_PLACEHOLDER } }),
    );
    return res as unknown as Awaited<ReturnType<PasskeyApi["loginOptions"]>>;
  },
  async login(body) {
    const res = await api.call(
      api.client.POST("/auth/passkey/login/verify", {
        params: { header: CSRF_PLACEHOLDER },
        body: body as unknown as Json<"/auth/passkey/login/verify">,
      }),
    );
    api.setCsrfToken(res.csrfToken);
  },
  async stepUpOptions(purpose) {
    const res = await api.call(
      api.client.POST("/auth/step-up/passkey/options", {
        params: { header: CSRF_PLACEHOLDER },
        body: { purpose },
      }),
    );
    return res as unknown as Awaited<ReturnType<PasskeyApi["stepUpOptions"]>>;
  },
  async stepUp(body) {
    await api.call(
      api.client.POST("/auth/step-up/passkey", {
        params: { header: CSRF_PLACEHOLDER },
        body: body as unknown as Json<"/auth/step-up/passkey">,
      }),
    );
  },
};

export const stepUpApi: StepUpApi = {
  stepUpOptions: passkeyApi.stepUpOptions,
  stepUp: passkeyApi.stepUp,
  requestOtp(purpose) {
    return api.call(
      api.client.POST("/auth/step-up/otp/request", {
        // Every tap is its own request for a code; the server's cooldown guards the rest.
        params: { header: intentHeaders(newIdempotencyKey()) },
        body: { purpose },
      }),
    );
  },
  async verifyOtp(purpose, code) {
    await api.call(
      api.client.POST("/auth/step-up/otp", {
        params: { header: CSRF_PLACEHOLDER },
        body: { purpose, code },
      }),
    );
  },
};

export const fetchPasskeys = () => api.call(api.client.GET("/me/passkeys"));

export const removePasskey = (id: string, key: string) =>
  api.call(
    api.client.DELETE("/me/passkeys/{id}", {
      params: { header: intentHeaders(key), path: { id } },
    }),
  );
