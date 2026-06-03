from django.contrib import admin
from .models import (
    BoardList, Comment, GoogleCredentials,
    Task, TaskAttachment, Workspace, WorkspaceMember,
)

admin.site.register(Workspace)
admin.site.register(WorkspaceMember)
admin.site.register(BoardList)
admin.site.register(Task)
admin.site.register(Comment)
admin.site.register(TaskAttachment)
admin.site.register(GoogleCredentials)
