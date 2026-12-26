import fs from "node:fs";
import path from "node:path";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import QRCode from "qrcode";

export interface CertificatePdfInput {
  platformNameAr: string;
  taglineAr: string;
  studentName: string;
  hideStudentName: boolean;
  courseTitleAr: string;
  verificationCode: string;
  issuedAtIso: string;
  verifyUrl: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function readLocalFileAsDataUri(relPath: string, mime: string): string | null {
  try {
    const full = path.resolve(process.cwd(), relPath);
    if (!fs.existsSync(full)) return null;
    const b64 = fs.readFileSync(full).toString("base64");
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  }
}

function resolveLocalChromiumPath(): string | null {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROMIUM_EXECUTABLE_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter((x): x is string => Boolean(x && x.trim()));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  // Fallback to locally installed Playwright Chromium cache on Windows/macOS/Linux
  try {
    const homeDir = process.env.LOCALAPPDATA || process.env.HOME || "";
    const msPwDir = process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "ms-playwright")
      : path.join(homeDir, ".cache", "ms-playwright");
    if (fs.existsSync(msPwDir)) {
      const entries = fs
        .readdirSync(msPwDir)
        .filter((d) => d.startsWith("chromium-"))
        .sort()
        .reverse();
      for (const entry of entries) {
        const winExe = path.join(msPwDir, entry, "chrome-win64", "chrome.exe");
        const linuxExe = path.join(msPwDir, entry, "chrome-linux", "chrome");
        if (fs.existsSync(winExe)) return winExe;
        if (fs.existsSync(linuxExe)) return linuxExe;
      }
    }
  } catch {
    // Ignore filesystem scan failures
  }

  return null;
}

/**
 * Generates self-contained Arabic RTL certificate HTML with embedded local WOFF2 fonts,
 * brand emblem/logo, dynamic site settings, and SVG QR verification badge so headless
 * Chromium shapes all Arabic ligatures natively with zero external network calls.
 */
export async function buildCertificateHtmlDocument(
  input: CertificatePdfInput
): Promise<string> {
  const regularFont = readLocalFileAsDataUri(
    "public/fonts/ibm-plex-sans-arabic-400.woff2",
    "font/woff2"
  );
  const boldFont = readLocalFileAsDataUri(
    "public/fonts/ibm-plex-sans-arabic-700.woff2",
    "font/woff2"
  );
  const kufiFont = readLocalFileAsDataUri(
    "public/fonts/reem-kufi-700.woff2",
    "font/woff2"
  );
  const logoDataUri = readLocalFileAsDataUri(
    "public/brand/logo-navbar.png",
    "image/png"
  );

  const qrSvg = await QRCode.toString(input.verifyUrl, {
    type: "svg",
    margin: 1,
    width: 112,
    color: {
      dark: "#002057",
      light: "#ffffff",
    },
  });

  const displayName =
    input.hideStudentName || !input.studentName.trim()
      ? "طالب أتمّ الدورة بنجاح"
      : input.studentName.trim();

  const formattedDate = new Date(input.issuedAtIso).toLocaleDateString(
    "ar-EG",
    {
      year: "numeric",
      month: "long",
      day: "numeric",
    }
  );

  const fontCss = [
    regularFont
      ? `@font-face { font-family: 'AtharSans'; src: url('${regularFont}') format('woff2'); font-weight: 400; font-style: normal; }`
      : "",
    boldFont
      ? `@font-face { font-family: 'AtharSans'; src: url('${boldFont}') format('woff2'); font-weight: 700; font-style: normal; }`
      : "",
    kufiFont
      ? `@font-face { font-family: 'AtharDisplay'; src: url('${kufiFont}') format('woff2'); font-weight: 700; font-style: normal; }`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(input.platformNameAr)} - شهادة إتمام</title>
  <style>
    ${fontCss}
    @page {
      size: A4 landscape;
      margin: 0;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 297mm;
      height: 210mm;
      background: #ffffff;
      color: #002057;
      font-family: 'AtharSans', 'Tahoma', 'Arial', sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      position: relative;
      width: 100%;
      height: 100%;
      padding: 14mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
    }
    .outer-frame {
      position: absolute;
      inset: 8mm;
      border: 2.5px solid #002057;
      pointer-events: none;
    }
    .inner-frame {
      position: absolute;
      inset: 10.5mm;
      border: 1.5px solid #ca8e2b;
      pointer-events: none;
    }
    .header {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(202, 142, 43, 0.4);
      padding: 4mm 6mm 5mm;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .brand img {
      height: 52px;
      width: auto;
      object-fit: contain;
    }
    .brand-title {
      font-family: 'AtharDisplay', 'AtharSans', sans-serif;
      font-size: 20px;
      font-weight: 700;
      color: #002057;
      margin: 0;
    }
    .brand-sub {
      font-size: 12px;
      color: #8a5c12;
      margin: 2px 0 0;
    }
    .badge {
      border: 1px solid #ca8e2b;
      background: #f4f7fb;
      color: #002057;
      border-radius: 999px;
      padding: 6px 16px;
      font-size: 12px;
      font-weight: 700;
    }
    .body {
      position: relative;
      z-index: 1;
      text-align: center;
      padding: 8mm 16mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
    }
    .cert-heading {
      font-family: 'AtharDisplay', 'AtharSans', sans-serif;
      font-size: 32px;
      font-weight: 700;
      color: #002057;
      margin: 0;
    }
    .lead {
      font-size: 16px;
      color: #3b527a;
      margin: 6px 0 0;
    }
    .student-name {
      font-family: 'AtharDisplay', 'AtharSans', sans-serif;
      font-size: 34px;
      font-weight: 700;
      color: #002057;
      margin: 8px 0;
      padding: 6px 28px;
      border-bottom: 2px solid #ca8e2b;
    }
    .course-title {
      font-size: 22px;
      font-weight: 700;
      color: #8a5c12;
      margin: 4px 0 0;
    }
    .footer {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      padding: 4mm 6mm 2mm;
      border-top: 1px solid rgba(202, 142, 43, 0.4);
    }
    .meta {
      font-size: 12px;
      line-height: 1.8;
      color: #3b527a;
    }
    .meta strong {
      color: #002057;
    }
    .code {
      font-family: monospace;
      font-weight: 700;
      color: #002057;
      direction: ltr;
      display: inline-block;
    }
    .qr-wrap {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .qr-note {
      text-align: left;
      font-size: 11px;
      color: #3b527a;
      line-height: 1.5;
    }
    .qr-box {
      border: 1px solid rgba(0, 32, 87, 0.2);
      border-radius: 10px;
      padding: 4px;
      background: #ffffff;
      width: 96px;
      height: 96px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-box svg {
      width: 88px;
      height: 88px;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="outer-frame"></div>
    <div class="inner-frame"></div>

    <header class="header">
      <div class="brand">
        ${logoDataUri ? `<img src="${logoDataUri}" alt="${escapeHtml(input.platformNameAr)}" />` : ""}
        <div>
          <p class="brand-title">${escapeHtml(input.platformNameAr)}</p>
          <p class="brand-sub">${escapeHtml(input.taglineAr)}</p>
        </div>
      </div>
      <div class="badge">شهادة إتمام إلكترونية موثَّقة</div>
    </header>

    <main class="body">
      <h1 class="cert-heading">شهادة إتمام دورة تعليمية</h1>
      <p class="lead">تشهد ${escapeHtml(input.platformNameAr)} بأن الدارس / الدارسة</p>
      <div class="student-name">${escapeHtml(displayName)}</div>
      <p class="lead">قد أتمّ بنجاح كافة المتطلبات المقررة لدورة:</p>
      <p class="course-title">${escapeHtml(input.courseTitleAr)}</p>
    </main>

    <footer class="footer">
      <div class="meta">
        <div>تاريخ الإصدار: <strong>${escapeHtml(formattedDate)}</strong></div>
        <div>رمز التحقق: <span class="code">${escapeHtml(input.verificationCode)}</span></div>
      </div>
      <div class="qr-wrap">
        <div class="qr-note">
          <div>تحقق فوري عبر رمز الاستجابة</div>
          <div style="direction:ltr;font-size:10px;">${escapeHtml(input.verifyUrl)}</div>
        </div>
        <div class="qr-box">${qrSvg}</div>
      </div>
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Renders the shaped Arabic RTL certificate to a real A4 landscape PDF buffer
 * using headless Chromium (`@sparticuz/chromium` in serverless Linux, or local Chrome/Edge/Playwright).
 */
export async function generateCertificatePdfBuffer(
  input: CertificatePdfInput
): Promise<Uint8Array> {
  const html = await buildCertificateHtmlDocument(input);
  const localPath = resolveLocalChromiumPath();
  const isVercelOrLinuxContainer =
    Boolean(process.env.VERCEL) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_VERSION);

  const executablePath =
    localPath && !isVercelOrLinuxContainer
      ? localPath
      : await chromium.executablePath();

  const browser = await puppeteer.launch({
    args:
      localPath && !isVercelOrLinuxContainer ? ["--no-sandbox"] : chromium.args,
    executablePath,
    headless: true,
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1122, height: 793, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const pdfBytes = await page.pdf({
      format: "A4",
      landscape: true,
      printBackground: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });
    return pdfBytes;
  } finally {
    await browser.close();
  }
}
