from datetime import datetime, timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from tasks.models import Task
from tasks.services.twilio_service import send_sms


class Command(BaseCommand):
    help = 'SMS-alert owners about their HIGH-priority tasks due within the lead window.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--lead-minutes', type=int, default=60,
            help='How far ahead of the due time to alert (default: 60).',
        )
        parser.add_argument(
            '--dry-run', action='store_true',
            help='Show what would be sent without calling Twilio or marking tasks.',
        )

    def handle(self, *args, **options):
        lead = options['lead_minutes']
        dry_run = options['dry_run']
        now = timezone.now()
        window_end = now + timedelta(minutes=lead)
        tz = timezone.get_current_timezone()

        # DB-level prefilter; the exact 1h window is checked in Python because the
        # due moment is split across due_date + due_time.
        candidates = Task.objects.filter(
            completed=False,
            priority=Task.Priority.HIGH,
            sms_reminder_sent=False,
            due_date__isnull=False,
            due_time__isnull=False,
            owner__isnull=False,
            owner__profile__sms_notifications_enabled=True,
        ).select_related('owner', 'owner__profile')

        sent = 0
        for task in candidates:
            due_dt = datetime.combine(task.due_date, task.due_time)
            if timezone.is_naive(due_dt):
                due_dt = timezone.make_aware(due_dt, tz)
            if not (now <= due_dt <= window_end):
                continue

            phone = task.owner.profile.phone_number
            if not phone:
                continue

            body = (
                f'ZenBoard reminder: "{task.title}" (High priority) is due at '
                f'{task.due_time.strftime("%H:%M")} today.'
            )

            if dry_run:
                self.stdout.write(f'[dry-run] would SMS {phone}: {body}')
                sent += 1
                continue

            sid = send_sms(phone, body)
            if sid:
                task.sms_reminder_sent = True
                task.save(update_fields=['sms_reminder_sent'])
                sent += 1
                self.stdout.write(self.style.SUCCESS(f'SMS sent to {phone} (sid={sid})'))
            else:
                self.stderr.write(f'SMS failed for task #{task.id} -> {phone}')

        self.stdout.write(self.style.SUCCESS(f'Done. sent={sent} dry_run={dry_run}'))
