import { describe, expect, it } from "vitest";
import { sanitizeHref, sanitizeRichHtml } from "@/lib/security/html-sanitizer";

describe("HTML allowlist sanitizer XSS vectors", () => {
  it("strips javascript: and data: URIs across case, whitespace, and encoded variants", () => {
    const vectors = [
      '<a href="javascript:alert(1)">x</a>',
      '<a href="JaVaScRiPt:alert(1)">x</a>',
      '<a href="  java\tscript:alert(1)">x</a>',
      '<a href="&#106;avascript:alert(1)">x</a>',
      '<a href="&#x6a;&#x61;vascript:alert(1)">x</a>',
      '<a href="javascript&colon;alert(1)">x</a>',
      '<a href="data:text/html,<script>alert(1)</script>">x</a>',
      '<a href="vbscript:msgbox(1)">x</a>',
      '<img src="javascript:alert(1)" />',
      '<img src="data:image/svg+xml;base64,PHN2Zz4=" />',
    ];

    for (const payload of vectors) {
      const clean = sanitizeRichHtml(payload);
      expect(clean.toLowerCase()).not.toContain("javascript:");
      expect(clean.toLowerCase()).not.toContain("data:");
      expect(clean.toLowerCase()).not.toContain("vbscript:");
      expect(clean.toLowerCase()).not.toContain("<img");
      expect(clean.toLowerCase()).not.toContain("<script");
    }

    expect(sanitizeHref("&#x6a;avascript:alert(1)")).toBeNull();
    expect(sanitizeHref("data:text/plain;base64,SGVsbG8=")).toBeNull();
  });

  it("strips onerror, onclick, onload, and style attributes in all tag forms", () => {
    const dirty = [
      '<p onclick="alert(1)" onmouseover="fetch(1)" style="background:url(javascript:alert(1))">آمن</p>',
      '<img src="x" onerror="alert(1)">',
      "<img/onerror=alert(1) src=x>",
      '<a href="https://itqan.example" onclick="steal()">رابط</a>',
      '<strong ONFOCUS="alert(1)">نص</strong>',
    ].join("\n");

    const clean = sanitizeRichHtml(dirty);
    expect(clean.toLowerCase()).not.toContain("onclick");
    expect(clean.toLowerCase()).not.toContain("onerror");
    expect(clean.toLowerCase()).not.toContain("onmouseover");
    expect(clean.toLowerCase()).not.toContain("onfocus");
    expect(clean.toLowerCase()).not.toContain("style=");
    expect(clean).toContain("<p>آمن</p>");
    expect(clean).toContain("<strong>نص</strong>");
    expect(clean).toContain('href="https://itqan.example/"');
  });

  it("strips <script>, <iframe>, <style>, and SVG payloads including uppercase and nested obfuscated tags", () => {
    const vectors = [
      "<script>alert(1)</script><p>بعد</p>",
      "<SCRIPT SRC='https://evil.test/x.js'></SCRIPT>",
      "<scr<script>ipt>alert(1)</scr</script>ipt>",
      "<<script>alert(1)//<</script>",
      "<script>alert(1)",
      '<iframe src="https://evil.test"></iframe>',
      '<IFRAME srcdoc="<script>alert(1)</script>"></IFRAME>',
      "<style>body{display:none}</style>",
      "<STYLE>@import 'https://evil.test/x.css';</STYLE>",
      '<svg onload="alert(1)"><circle /></svg>',
      "<svg><script>alert(1)</script></svg>",
      "<SVG/ONLOAD=alert(1)>",
      "<math><mtext><img src=x onerror=alert(1)></mtext></math>",
    ];

    for (const payload of vectors) {
      const clean = sanitizeRichHtml(payload);
      expect(clean.toLowerCase()).not.toContain("<script");
      expect(clean.toLowerCase()).not.toContain("<iframe");
      expect(clean.toLowerCase()).not.toContain("<style");
      expect(clean.toLowerCase()).not.toContain("<svg");
      expect(clean.toLowerCase()).not.toContain("<math");
      expect(clean.toLowerCase()).not.toContain("onload");
      expect(clean.toLowerCase()).not.toContain("onerror");
    }
  });
});
