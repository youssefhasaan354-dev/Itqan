@echo off
setlocal
chcp 65001 >nul
echo ======================================================
echo   أثر القرآن — نسخ احتياطي لقاعدة بيانات itqan-dev
echo   Athar Al-Quran — External Backup (outside repo)
echo ======================================================
echo.
cd /d "%~dp0.."
if not exist "..\backups" mkdir "..\backups"
call pnpm tsx scripts/backup-dev.ts --out "..\backups"
if errorlevel 1 (
  echo.
  echo [خطأ] فشل النسخ الاحتياطي. تأكد من وجود .env.local وأن الاتصال بالإنترنت متاح.
  pause
  exit /b 1
)
echo.
echo تم حفظ النسخة الاحتياطية بنجاح خارج المستودع في:
echo %CD%\..\backups
echo تحذير: لا ترفع ملفات النسخ الاحتياطي إلى GitHub أبداً.
pause
