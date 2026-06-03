import os
from django.core.exceptions import ValidationError
from django.core.validators import RegexValidator
from django.db import models
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.contrib.auth.models import User


class Workspace(models.Model):
    name = models.CharField(max_length=100)
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='owned_workspaces')
    slack_webhook_url = models.URLField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class WorkspaceMember(models.Model):
    class Role(models.TextChoices):
        ADMIN = 'admin', 'Admin'
        EDITOR = 'editor', 'Editor'
        VIEWER = 'viewer', 'Viewer'

    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name='members')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='workspace_memberships')
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.EDITOR)
    invited_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('workspace', 'user')

    def __str__(self):
        return f'{self.user.username} @ {self.workspace.name} ({self.role})'


class BoardList(models.Model):
    COLOR_CHOICES = [
        ('amber', 'Amber'), ('emerald', 'Emerald'), ('stone', 'Stone'),
        ('purple', 'Purple'), ('rose', 'Rose'), ('sky', 'Sky'),
        ('teal', 'Teal'), ('orange', 'Orange'),
    ]

    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name='lists', null=True, blank=True)
    name = models.CharField(max_length=50)
    color = models.CharField(max_length=10, choices=COLOR_CHOICES, default='sky')
    position = models.PositiveIntegerField(default=0)
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='lists', null=True, blank=True)

    class Meta:
        ordering = ['position', 'id']

    def clean(self):
        super().clean()
        if self.workspace_id is None:
            return
        existing = BoardList.objects.filter(workspace=self.workspace)
        if self.pk:
            existing = existing.exclude(pk=self.pk)
        if existing.count() >= 10:
            raise ValidationError('A workspace cannot have more than 10 lists.')

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class Task(models.Model):
    class Priority(models.TextChoices):
        LOW = 'low', 'Low'
        MEDIUM = 'medium', 'Medium'
        HIGH = 'high', 'High'

    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name='tasks', null=True, blank=True)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    completed = models.BooleanField(default=False)
    due_date = models.DateField(null=True, blank=True)
    due_time = models.TimeField(null=True, blank=True)
    start_time = models.DateTimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    priority = models.CharField(max_length=10, choices=Priority.choices, default=Priority.MEDIUM)
    subtasks = models.JSONField(default=list, blank=True)
    list = models.ForeignKey(BoardList, on_delete=models.SET_NULL, null=True, blank=True, related_name='tasks')
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='tasks', null=True, blank=True)
    cover_image_url = models.URLField(max_length=500, blank=True, null=True)
    cover_image_attribution = models.JSONField(null=True, blank=True)
    sms_reminder_sent = models.BooleanField(default=False)

    def __str__(self):
        return self.title


class Comment(models.Model):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(User, on_delete=models.CASCADE, related_name='comments')
    body = models.TextField()
    mentions = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f'Comment by {self.author.username} on task {self.task_id}'


# Kept for historical migration 0008 which references it by path. Not used by the
# current TaskAttachment.file field (which uses 'attachments/%Y/%m/').
def attachment_upload_path(instance, filename):
    return f'attachments/task_{instance.task_id}/{filename}'


class TaskAttachment(models.Model):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='attachments')
    file = models.FileField(upload_to='attachments/%Y/%m/')
    name = models.CharField(max_length=255, blank=True)
    size = models.PositiveIntegerField(default=0)
    uploaded_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='attachments')
    created_at = models.DateTimeField(auto_now_add=True)

    def save(self, *args, **kwargs):
        if self.file:
            if not self.name:
                self.name = os.path.basename(self.file.name)
            try:
                self.size = self.file.size
            except (OSError, ValueError, AttributeError):
                pass
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name or 'attachment'

class GoogleCredentials(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='google_credentials')
    access_token = models.TextField()
    refresh_token = models.TextField(blank=True)
    token_uri = models.CharField(max_length=255, default='https://oauth2.googleapis.com/token')
    client_id = models.CharField(max_length=255)
    client_secret = models.CharField(max_length=255)
    scopes = models.TextField(default='https://www.googleapis.com/auth/calendar.events')
    expiry = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f'GoogleCredentials({self.user.username})'


class Profile(models.Model):
    # E.164 format, e.g. +14155552671
    phone_validator = RegexValidator(
        regex=r'^\+[1-9]\d{7,14}$',
        message='Phone number must be in E.164 format, e.g. +14155552671.',
    )
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    phone_number = models.CharField(max_length=20, blank=True, default='', validators=[phone_validator])
    sms_notifications_enabled = models.BooleanField(default=False)

    def __str__(self):
        return f'Profile({self.user.username})'


@receiver(post_save, sender=User)
def ensure_user_profile(sender, instance, created, **kwargs):
    if created:
        Profile.objects.get_or_create(user=instance)