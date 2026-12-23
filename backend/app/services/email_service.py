"""SMTP email helper for sending account confirmation messages."""

from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def smtp_is_configured() -> bool:
    """Return True when minimum SMTP credentials are configured."""
    settings = get_settings()
    return bool(settings.smtp_host and settings.smtp_user and settings.smtp_password)


def send_welcome_email(recipient_email: str, display_name: str) -> bool:
    """Send an account creation confirmation email if SMTP is configured.

    Runs safely in a background task and never raises to break registration.
    """
    settings = get_settings()
    if not smtp_is_configured():
        return False

    sender = settings.smtp_from or settings.smtp_user
    msg = EmailMessage()
    msg["Subject"] = f"Welcome to {settings.app_name} — Account Created"
    msg["From"] = sender
    msg["To"] = recipient_email
    msg.set_content(
        f"Hi {display_name},\n\n"
        f"Your {settings.app_name} account ({recipient_email}) has been created successfully.\n"
        "You can sign in anytime using your email and password, and your session stays signed in "
        "on your device until you choose to sign out.\n\n"
        "Happy focusing!\n"
        f"— {settings.app_name}\n"
    )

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
