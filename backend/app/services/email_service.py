"""Email helper supporting HTTPS Brevo API (port 443) and SMTP fallback."""

from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

BREVO_EMAIL_ENDPOINT = "https://api.brevo.com/v3/smtp/email"


def _resolve_brevo_sender() -> str:
    settings = get_settings()
    return (
        settings.brevo_sender_email
        or (settings.smtp_from if settings.smtp_from != "noreply@taskflow.local" else "")
        or settings.smtp_user
    ).strip()


def brevo_is_configured() -> bool:
    """Return True when Brevo HTTPS API credentials and sender email are configured."""
    settings = get_settings()
    return bool(settings.brevo_api_key and _resolve_brevo_sender())


def smtp_is_configured() -> bool:
    """Return True when either Brevo HTTPS API or SMTP credentials are configured."""
    settings = get_settings()
    return brevo_is_configured() or bool(
        settings.smtp_host and settings.smtp_user and settings.smtp_password
    )


def send_welcome_email(recipient_email: str, display_name: str) -> bool:
    """Send an account creation confirmation email via Brevo HTTPS API or SMTP.

    Runs safely in a background task and never raises to break registration.
    """
    settings = get_settings()
    subject = f"Welcome to {settings.app_name} — Account Created"
    text_body = (
        f"Hi {display_name},\n\n"
        f"Your {settings.app_name} account ({recipient_email}) has been created successfully.\n"
        "You can sign in anytime using your email and password, and your session stays signed in "
        "on your device until you choose to sign out.\n\n"
        "Happy focusing!\n"
        f"— {settings.app_name}\n"
    )

    # Prefer HTTPS Brevo API on port 443 (works on Render Free tier where SMTP ports are blocked)
    if brevo_is_configured():
        sender_email = _resolve_brevo_sender()
        try:
            response = httpx.post(
                BREVO_EMAIL_ENDPOINT,
                headers={
                    "api-key": settings.brevo_api_key,
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                json={
                    "sender": {"name": settings.app_name, "email": sender_email},
                    "to": [{"email": recipient_email, "name": display_name}],
                    "subject": subject,
                    "textContent": text_body,
                },
                timeout=10.0,
            )
            if 200 <= response.status_code < 300:
                return True
            logger.warning(
                "Brevo welcome email failed (%s): %s",
                response.status_code,
                response.text[:300],
            )
            return False
        except Exception as exc:  # pragma: no cover - network/HTTPS runtime fallback
            logger.warning("Brevo welcome email error for %s: %s", recipient_email, exc)
            return False

    if not (settings.smtp_host and settings.smtp_user and settings.smtp_password):
        return False

    sender = settings.smtp_from or settings.smtp_user
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender
    msg["To"] = recipient_email
    msg.set_content(text_body)

    try:
        if settings.smtp_port == 465:
            with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        return True
    except Exception as exc:  # pragma: no cover - network/SMTP runtime fallback
        logger.warning("Failed to send welcome email to %s: %s", recipient_email, exc)
        return False
