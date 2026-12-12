import { describe, expect, it } from "vitest";
import {
  couponFormSchema,
  emailTemplateVersionSchema,
  manualEnrollmentSchema,
  updateOrderPaymentSchema,
} from "@/features/admin/phase2c3-schemas";
import {
  buildCsvDocument,
  formatCsvCell,
  neutralizeCsvFormula,
} from "@/lib/security/csv";

describe("CSV export formula injection neutralization", () => {
  it("prefixes cells starting with =, +, -, @, tab, or CR with a leading single quote", () => {
    expect(neutralizeCsvFormula("=CMD|' /C calc'!A0")).toBe(
      "'=CMD|' /C calc'!A0"
    );
    expect(neutralizeCsvFormula("+1+1")).toBe("'+1+1");
    expect(neutralizeCsvFormula("-2+3")).toBe("'-2+3");
    expect(neutralizeCsvFormula("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(neutralizeCsvFormula("\t=1")).toBe("'\t=1");
    expect(neutralizeCsvFormula("\r=1")).toBe("'\r=1");
    expect(neutralizeCsvFormula("أحمد علي")).toBe("أحمد علي");
  });

  it("formats quoted cells and prepends UTF-8 BOM in buildCsvDocument", () => {
    expect(formatCsvCell('=HYPERLINK("http://evil","click")')).toBe(
      '"\'=HYPERLINK(""http://evil"",""click"")"'
    );
    const doc = buildCsvDocument(["الاسم", "الحالة"], [["=SUM(1,2)", "مفعل"]]);
    expect(doc.startsWith("\uFEFF")).toBe(true);
    expect(doc).toContain('"\'=SUM(1,2)"');
  });

  it("neutralizes =HYPERLINK(...), @SUM(...), +cmd, and -1+1 across every text column", () => {
    const doc = buildCsvDocument(
      ["العمود الأول", "العمود الثاني", "العمود الثالث", "العمود الرابع"],
      [
        [
          '=HYPERLINK("https://evil.test","اضغط")',
          "@SUM(A1:B2)",
          "+cmd|' /C calc'!A0",
          "-1+1",
        ],
      ]
    );
    const lines = doc.replace("\uFEFF", "").split("\r\n");
    const rowLine = lines[1] ?? "";
    expect(rowLine).toContain("\"'=HYPERLINK");
    expect(rowLine).toContain('"\'@SUM(A1:B2)"');
    expect(rowLine).toContain("\"'+" + "cmd|' /C calc'!A0\"");
    expect(rowLine).toContain('"\'-1+1"');
  });
});

describe("Phase 2c-3 Zod schemas", () => {
  it("rejects percent coupons > 100 and invalid date windows", () => {
    expect(
      couponFormSchema.safeParse({
        code: "bad150",
        discountType: "percent",
        discountValue: 150,
      }).success
    ).toBe(false);

    expect(
      couponFormSchema.safeParse({
        code: "EID20",
        discountType: "percent",
        discountValue: 20,
        validFrom: "2026-12-20T00:00:00Z",
        validUntil: "2026-12-10T00:00:00Z",
      }).success
    ).toBe(false);

    expect(
      couponFormSchema.safeParse({
        code: "eid20",
        discountType: "percent",
        discountValue: 20,
      }).success
    ).toBe(true);
  });

  it("requires refundReason when marking an order or payment refunded", () => {
    expect(
      updateOrderPaymentSchema.safeParse({
        orderId: "11111111-1111-4111-8111-111111111111",
        orderStatus: "refunded",
        refundReason: "",
      }).success
    ).toBe(false);

    expect(
      updateOrderPaymentSchema.safeParse({
        orderId: "11111111-1111-4111-8111-111111111111",
        orderStatus: "refunded",
        paymentStatus: "refunded",
        refundReason: "طلب الطالب استرداد المبلغ خلال فترة الضمان",
      }).success
    ).toBe(true);
  });

  it("requires manual enrollment reason and valid email template keys", () => {
    expect(
      manualEnrollmentSchema.safeParse({
        userId: "11111111-1111-4111-8111-111111111111",
        courseId: "22222222-2222-4222-8222-222222222222",
        grantReason: "ab",
      }).success
    ).toBe(false);

    expect(
      emailTemplateVersionSchema.safeParse({
        templateKey: "Welcome Email!",
        subjectAr: "مرحباً",
        bodyHtml: "<p>أهلاً بكم</p>",
      }).success
    ).toBe(false);

    expect(
      emailTemplateVersionSchema.safeParse({
        templateKey: "welcome_student",
        subjectAr: "مرحباً بك",
        bodyHtml: "<p>أهلاً بكم في أثر القرآن</p>",
        variables: ["full_name"],
      }).success
    ).toBe(true);
  });
});
