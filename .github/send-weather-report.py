import os
import smtplib
import ssl
from datetime import datetime
from email.message import EmailMessage
from pathlib import Path
from zoneinfo import ZoneInfo


address = os.environ["MAIL_ADDRESS"].strip()
password = "".join(os.environ["MAIL_APP_PASSWORD"].split())
if not address or not password:
    raise SystemExit("Weather email needs the WEATHER_MAIL_ADDRESS and WEATHER_MAIL_APP_PASSWORD repository secrets.")

report_file = Path(os.environ["WEATHER_REPORT"])
report = report_file.read_text(encoding="utf-8") if report_file.is_file() else "점검 보고서를 생성하지 못했습니다."
run = f'{os.environ["GITHUB_SERVER_URL"]}/{os.environ["GITHUB_REPOSITORY"]}/actions/runs/{os.environ["GITHUB_RUN_ID"]}'
date = datetime.now(ZoneInfo("Asia/Seoul")).strftime("%m월 %d일")
message = EmailMessage()
message["From"] = address
message["To"] = address
message["Subject"] = f"{date} 산악회 지도 날씨 갱신 점검"
message.set_content(f"{report}\nGitHub 점검 기록\n{run}\n")

with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=20, context=ssl.create_default_context()) as smtp:
    smtp.login(address, password)
    smtp.send_message(message)
