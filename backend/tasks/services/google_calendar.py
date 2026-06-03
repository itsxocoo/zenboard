from datetime import datetime, timedelta
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from tasks.models import GoogleCredentials


def _build_credentials(user):
    try:
        record = user.google_credentials
    except GoogleCredentials.DoesNotExist as exc:
        raise RuntimeError('User has no Google credentials linked.') from exc

    return Credentials(
        token=record.access_token,
        refresh_token=record.refresh_token or None,
        token_uri=record.token_uri,
        client_id=record.client_id,
        client_secret=record.client_secret,
        scopes=record.scopes.split(),
    )


def _event_payload(task):
    if task.start_time and task.end_time:
        start = {'dateTime': task.start_time.isoformat()}
        # end_time is a TimeField — combine with start_time's date to build a full datetime
        end_dt = datetime.combine(task.start_time.date(), task.end_time, tzinfo=task.start_time.tzinfo)
        end = {'dateTime': end_dt.isoformat()}
    elif task.due_date:
        start = {'date': task.due_date.isoformat()}
        end = {'date': (task.due_date + timedelta(days=1)).isoformat()}
    else:
        raise ValueError('Task has no schedulable date or time range.')

    return {
        'summary': task.title,
        'description': task.notes or task.description or '',
        'start': start,
        'end': end,
    }


def sync_task_to_google_calendar(task, calendar_id='primary'):
    creds = _build_credentials(task.owner)
    service = build('calendar', 'v3', credentials=creds, cache_discovery=False)
    return service.events().insert(calendarId=calendar_id, body=_event_payload(task)).execute()