@echo off
rem 오피스/건물 매일 수집 (Windows 예약 작업 "Boospatch_Office_Daily" 가 매일 04:00 에 실행)
rem 출력은 data\office\logs\run_daily_YYYYMMDD.log, 단계별 결과는 data\office\logs\last_run.json
chcp 65001 >nul
cd /d "%~dp0..\.."
if not exist "data\office\logs" mkdir "data\office\logs"
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd"') do set D=%%i
set PYTHONIOENCODING=utf-8
"C:\Users\Hoon\AppData\Local\Programs\Python\Python312\python.exe" -u -m scripts.office.run_daily >> "data\office\logs\run_daily_%D%.log" 2>&1
exit /b %ERRORLEVEL%
