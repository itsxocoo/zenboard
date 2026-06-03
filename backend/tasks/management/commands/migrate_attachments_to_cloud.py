import os

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError

from tasks.models import TaskAttachment


class Command(BaseCommand):
    help = 'Re-upload locally-stored TaskAttachment files to the active cloud storage (Cloudinary).'

    def add_arguments(self, parser):
        parser.add_argument(
            '--dry-run', action='store_true',
            help='List what would be migrated without uploading anything.',
        )
        parser.add_argument(
            '--delete-local', action='store_true',
            help='Delete the local file from MEDIA_ROOT after a successful upload.',
        )

    def handle(self, *args, **options):
        if not getattr(settings, 'USE_CLOUDINARY', False):
            raise CommandError(
                'USE_CLOUDINARY is False. Set it to True (with credentials) before migrating.'
            )

        dry_run = options['dry_run']
        delete_local = options['delete_local']
        media_root = str(settings.MEDIA_ROOT)

        migrated, skipped, missing = 0, 0, 0

        for att in TaskAttachment.objects.all():
            name = att.file.name or ''
            local_path = os.path.join(media_root, name)

            # Only files that still physically live in MEDIA_ROOT need migrating.
            if not name or not os.path.isfile(local_path):
                self.stdout.write(f'skip  #{att.id} (not local) {name}')
                skipped += 1
                continue

            if dry_run:
                self.stdout.write(f'would migrate #{att.id} {name}')
                migrated += 1
                continue

            with open(local_path, 'rb') as fh:
                data = fh.read()

            basename = os.path.basename(name)
            # Saving through the field pushes the bytes to the default (cloud)
            # storage and rewrites att.file.name to the cloud identifier.
            att.file.save(basename, ContentFile(data), save=True)
            self.stdout.write(self.style.SUCCESS(f'migrated #{att.id} -> {att.file.url}'))
            migrated += 1

            if delete_local:
                try:
                    os.remove(local_path)
                except OSError as exc:
                    self.stderr.write(f'  could not delete local {local_path}: {exc}')

        self.stdout.write(self.style.SUCCESS(
            f'Done. migrated={migrated} skipped={skipped} missing={missing} (dry_run={dry_run})'
        ))
