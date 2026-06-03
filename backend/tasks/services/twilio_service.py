import logging

from django.conf import settings
from twilio.base.exceptions import TwilioException
from twilio.rest import Client

logger = logging.getLogger(__name__)

_client = None


def get_client():
    """Lazily build a single Twilio client. Returns None if not configured."""
    global _client
    if _client is not None:
        return _client
    sid = getattr(settings, 'TWILIO_ACCOUNT_SID', '')
    token = getattr(settings, 'TWILIO_AUTH_TOKEN', '')
    if not sid or not token:
        return None
    _client = Client(sid, token)
    return _client


def send_sms(to_number, body):
    """Send an SMS. Returns the message SID on success, None on skip/failure."""
    from_number = getattr(settings, 'TWILIO_PHONE_NUMBER', '')
    client = get_client()
    if not client or not from_number or not to_number:
        logger.warning('Twilio not configured or missing number; SMS skipped.')
        return None
    try:
        message = client.messages.create(body=body, from_=from_number, to=to_number)
        return message.sid
    except TwilioException as exc:
        logger.warning('Twilio send failed for %s: %s', to_number, exc)
        return None
