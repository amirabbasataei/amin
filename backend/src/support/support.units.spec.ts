import { decodeCursor, encodeCursor, toPage } from "../platform/db/cursor";
import { DISPUTE_STATUSES, findTransition, transitionsFrom } from "./disputes.rules";
import {
  localPhone,
  maskIbanForStaff,
  maskNameForStaff,
  maskNationalIdForStaff,
  maskPhoneForStaff,
} from "./masking";
import { revealBody } from "./support.schemas";
import { parseUserQuery } from "./user-query";

describe("masking for staff", () => {
  it("keeps only enough of each value to recognise it", () => {
    expect(maskPhoneForStaff("+989121234567")).toBe("0912•••4567");
    expect(maskIbanForStaff("IR580540105180021273113007")).toBe("IR•• •••• … 13007");
    expect(maskNationalIdForStaff("0012345678")).toBe("••••••5678");
    expect(localPhone("+989121234567")).toBe("09121234567");
  });

  it("masks names down to the first word and one initial", () => {
    expect(maskNameForStaff("علی رضایی")).toBe("علی ر•••");
    expect(maskNameForStaff("  مریم   سادات  حسینی ")).toBe("مریم ح•••");
    expect(maskNameForStaff("علی")).toBe("ع•••");
    expect(maskNameForStaff("")).toBeNull();
    expect(maskNameForStaff(null)).toBeNull();
  });
});

describe("the search box", () => {
  const read = (q: string) => parseUserQuery(q);

  it("reads a mobile number however it is typed", () => {
    for (const q of ["09121234567", "+989121234567", "۰۹۱۲ ۱۲۳ ۴۵۶۷", "0098-912-123-4567"]) {
      expect(read(q)).toMatchObject({ phone: "+989121234567", kinds: ["phone"] });
    }
  });

  it("reads a valid national ID, and tries both when ten digits could be either", () => {
    expect(read("0012345679").kinds).toEqual(["nationalId"]);
    // 9123456787 is a mobile number without its zero and passes the national-ID checksum.
    expect(read("9123456787").kinds).toEqual(["phone", "nationalId"]);
    expect(read("0012345678").kinds).toEqual([]);
  });

  it("reads a user id and a transaction reference as only that", () => {
    expect(read("3F2B8C1E-1111-4222-8333-444455556666")).toMatchObject({
      userId: "3f2b8c1e-1111-4222-8333-444455556666",
      kinds: ["userId"],
    });
    expect(read("kf 7h2k 9qxm 4b")).toMatchObject({
      transactionRef: "KF-7H2K9QXM4B",
      kinds: ["transactionRef"],
    });
  });

  it("reads nothing else: there is no search by name or by part of a number", () => {
    for (const q of ["علی رضایی", "0912", "' OR 1=1 --", ""]) expect(read(q).kinds).toEqual([]);
  });
});

describe("the dispute workflow", () => {
  it("closes only with a note and reopens only with a note", () => {
    expect(findTransition("open", "in_progress")).toEqual({
      to: "in_progress",
      noteRequired: false,
    });
    expect(findTransition("open", "resolved")?.noteRequired).toBe(true);
    expect(findTransition("resolved", "in_progress")?.noteRequired).toBe(true);
  });

  it("never stays put and never leaves a closed case except to reopen it", () => {
    for (const from of DISPUTE_STATUSES) {
      expect(findTransition(from, from)).toBeUndefined();
    }
    expect(transitionsFrom("resolved").map((t) => t.to)).toEqual(["in_progress"]);
    expect(transitionsFrom("rejected").map((t) => t.to)).toEqual(["in_progress"]);
    expect(findTransition("open", "waiting_customer")).toBeUndefined();
  });
});

describe("a reveal request", () => {
  const id = "00000000-0000-4000-8000-000000000001";

  it("needs a reason of some substance", () => {
    expect(revealBody.safeParse({ field: "phone" }).success).toBe(false);
    expect(revealBody.safeParse({ field: "phone", reason: "   ab  " }).success).toBe(false);
    expect(revealBody.safeParse({ field: "phone", reason: "تماس مشتری" }).success).toBe(true);
  });

  it("names a bank account for an IBAN and only then", () => {
    const reason = "customer call";
    expect(revealBody.safeParse({ field: "iban", reason }).success).toBe(false);
    expect(revealBody.safeParse({ field: "iban", bankAccountId: id, reason }).success).toBe(true);
    expect(revealBody.safeParse({ field: "phone", bankAccountId: id, reason }).success).toBe(false);
  });

  it("knows only the four fields", () => {
    expect(revealBody.safeParse({ field: "password_hash", reason: "curious" }).success).toBe(false);
  });
});

describe("keyset cursors", () => {
  const row = {
    id: "00000000-0000-4000-8000-000000000002",
    cursor_at: "2026-06-01T08:00:00.123456Z",
  };

  it("round-trips and keeps microseconds", () => {
    expect(decodeCursor(encodeCursor(row))).toEqual({ at: row.cursor_at, id: row.id });
  });

  it("refuses anything it did not produce", () => {
    for (const bad of ["", "abc", Buffer.from("x|y").toString("base64url")]) {
      expect(() => decodeCursor(bad)).toThrow("Invalid cursor");
    }
  });

  it("says there is a next page only when there is one", () => {
    expect(toPage([row, row], 2).nextCursor).toBeNull();
    expect(toPage([row, row, row], 2)).toMatchObject({ page: [row, row] });
    expect(toPage([row, row, row], 2).nextCursor).not.toBeNull();
  });
});
