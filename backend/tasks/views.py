import logging
import requests
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.core.mail import send_mail
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, parsers, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from .constants import PASSWORD_RESET_SALT
from .models import (
    BoardList, Comment, Profile, Task, TaskAttachment,
    Workspace, WorkspaceMember,
)
from .serializers import (
    BoardListSerializer, CommentSerializer,
    PasswordResetConfirmSerializer, PasswordResetRequestSerializer,
    ProfileSerializer, RegisterSerializer, TaskAttachmentSerializer, TaskSerializer,
    WorkspaceInviteSerializer, WorkspaceMemberSerializer, WorkspaceSerializer,
)
from .services.google_calendar import sync_task_to_google_calendar
from .services.unsplash import UnsplashError, search_photos, track_download


logger = logging.getLogger(__name__)
User = get_user_model()


def user_workspaces_qs(user):
    return Workspace.objects.filter(Q(owner=user) | Q(members__user=user)).distinct()


def user_can_edit_workspace(user, workspace):
    if workspace.owner_id == user.id:
        return True
    return WorkspaceMember.objects.filter(
        workspace=workspace, user=user,
        role__in=[WorkspaceMember.Role.ADMIN, WorkspaceMember.Role.EDITOR],
    ).exists()


def ensure_can_edit(user, workspace):
    """Raise 403 if the user is a viewer (or otherwise not allowed to edit)."""
    if workspace and not user_can_edit_workspace(user, workspace):
        raise PermissionDenied('Your role does not allow editing in this workspace.')


def user_is_workspace_admin(user, workspace):
    if workspace.owner_id == user.id:
        return True
    return WorkspaceMember.objects.filter(
        workspace=workspace, user=user, role=WorkspaceMember.Role.ADMIN,
    ).exists()


def broadcast_event(workspace_id, event_type, payload):
    layer = get_channel_layer()
    if layer is None or workspace_id is None:
        return
    async_to_sync(layer.group_send)(
        f'workspace_{workspace_id}',
        {'type': 'workspace.event', 'event': event_type, 'data': payload},
    )


def send_slack_high_priority_notification(task):
    url = task.workspace.slack_webhook_url if task.workspace_id else ''
    if not url:
        return
    try:
        requests.post(
            url,
            json={
                'text': (
                    f':white_check_mark: High-priority task completed: *{task.title}*\n'
                    f'Workspace: {task.workspace.name}'
                )
            },
            timeout=5,
        )
    except requests.RequestException as exc:
        logger.warning('Slack webhook failed: %s', exc)


def send_slack_mention_notification(comment):
    workspace = comment.task.workspace
    if not workspace or not workspace.slack_webhook_url:
        return
    if not comment.mentions:
        return
    mentions_text = ', '.join(f'@{m}' for m in comment.mentions)
    body_preview = comment.body[:200]
    try:
        requests.post(
            workspace.slack_webhook_url,
            json={
                'text': (
                    f':speech_balloon: *{comment.author.username}* mentioned {mentions_text} '
                    f'on task *{comment.task.title}* (workspace: {workspace.name})\n'
                    f'> {body_preview}'
                )
            },
            timeout=5,
        )
    except requests.RequestException as exc:
        logger.warning('Slack webhook failed: %s', exc)


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                'user': serializer.data,
                'access': str(refresh.access_token),
                'refresh': str(refresh),
            },
            status=status.HTTP_201_CREATED,
        )


class ProfileMeView(generics.RetrieveUpdateAPIView):
    serializer_class = ProfileSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        profile, _ = Profile.objects.get_or_create(user=self.request.user)
        return profile


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(email__iexact=serializer.validated_data['email']).first()
        if user:
            token = signing.dumps({'user_id': user.pk}, salt=PASSWORD_RESET_SALT)
            reset_url = (
                f"{getattr(settings, 'FRONTEND_URL', 'http://localhost:5173')}"
                f"/reset-password?token={token}"
            )
            send_mail(
                subject='ZenBoard password reset',
                message=f'Use the following link to reset your password:\n{reset_url}',
                from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@zenboard.local'),
                recipient_list=[user.email],
                fail_silently=False,
            )
        return Response(
            {'detail': 'If the email exists, a reset link has been sent.'},
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'detail': 'Password has been reset.'}, status=status.HTTP_200_OK)


class WorkspaceView(viewsets.ModelViewSet):
    serializer_class = WorkspaceSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return user_workspaces_qs(self.request.user)

    def perform_create(self, serializer):
        workspace = serializer.save(owner=self.request.user)
        WorkspaceMember.objects.create(
            workspace=workspace, user=self.request.user,
            role=WorkspaceMember.Role.ADMIN,
        )

    @action(detail=True, methods=['get'], url_path='members')
    def members(self, request, pk=None):
        workspace = self.get_object()
        qs = WorkspaceMember.objects.filter(workspace=workspace).select_related('user')
        return Response(WorkspaceMemberSerializer(qs, many=True).data)

    @action(detail=True, methods=['post'], url_path='invite')
    def invite(self, request, pk=None):
        workspace = self.get_object()
        if not user_is_workspace_admin(request.user, workspace):
            return Response({'detail': 'Only admins can invite.'}, status=status.HTTP_403_FORBIDDEN)
        serializer = WorkspaceInviteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user = User.objects.get(email__iexact=serializer.validated_data['email'])
        except User.DoesNotExist:
            return Response({'detail': 'User with that email does not exist.'}, status=status.HTTP_404_NOT_FOUND)
        member, created = WorkspaceMember.objects.get_or_create(
            workspace=workspace, user=user,
            defaults={'role': serializer.validated_data['role']},
        )
        if not created:
            return Response({'detail': 'User is already a member.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            send_mail(
                subject=f'You were invited to {workspace.name}',
                message=(
                    f'You have been invited to the workspace "{workspace.name}" on ZenBoard.\n'
                    f'Open the app to start collaborating.'
                ),
                from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@zenboard.local'),
                recipient_list=[user.email],
                fail_silently=False,
            )
        except Exception as exc:
            logger.warning('Invite email failed for %s: %s', user.email, exc)
        payload = WorkspaceMemberSerializer(member).data
        broadcast_event(workspace.id, 'member.joined', payload)
        return Response(payload, status=status.HTTP_201_CREATED)


class WorkspaceMemberDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _get_member(self, request, workspace_id, member_id):
        workspace = get_object_or_404(user_workspaces_qs(request.user), pk=workspace_id)
        if not user_is_workspace_admin(request.user, workspace):
            raise PermissionDenied('Only admins can modify members.')
        member = get_object_or_404(
            WorkspaceMember.objects.select_related('user', 'workspace'),
            pk=member_id, workspace=workspace,
        )
        return workspace, member

    def patch(self, request, workspace_id, member_id):
        workspace, member = self._get_member(request, workspace_id, member_id)
        new_role = request.data.get('role')
        if new_role not in dict(WorkspaceMember.Role.choices):
            return Response({'role': 'Invalid role.'}, status=status.HTTP_400_BAD_REQUEST)
        member.role = new_role
        member.save(update_fields=['role'])
        payload = WorkspaceMemberSerializer(member).data
        broadcast_event(workspace.id, 'member.updated', payload)
        return Response(payload)

    def delete(self, request, workspace_id, member_id):
        workspace, member = self._get_member(request, workspace_id, member_id)
        if member.user_id == workspace.owner_id:
            return Response({'detail': 'Cannot remove the workspace owner.'}, status=status.HTTP_400_BAD_REQUEST)
        member_data = {'id': member.id, 'user': member.user_id}
        member.delete()
        broadcast_event(workspace.id, 'member.left', member_data)
        return Response(status=status.HTTP_204_NO_CONTENT)


class BoardListView(viewsets.ModelViewSet):
    serializer_class = BoardListSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = BoardList.objects.select_related('workspace', 'owner').filter(
            workspace__in=user_workspaces_qs(self.request.user)
        )
        workspace_id = self.request.query_params.get('workspace')
        if workspace_id:
            qs = qs.filter(workspace_id=workspace_id)
        return qs

    def perform_create(self, serializer):
        ensure_can_edit(self.request.user, serializer.validated_data.get('workspace'))
        instance = serializer.save(owner=self.request.user)
        broadcast_event(instance.workspace_id, 'list.created', BoardListSerializer(instance).data)

    def perform_update(self, serializer):
        ensure_can_edit(self.request.user, serializer.instance.workspace)
        instance = serializer.save()
        broadcast_event(instance.workspace_id, 'list.updated', BoardListSerializer(instance).data)

    def perform_destroy(self, instance):
        ensure_can_edit(self.request.user, instance.workspace)
        workspace_id, list_id = instance.workspace_id, instance.id
        instance.delete()
        broadcast_event(workspace_id, 'list.deleted', {'id': list_id})


class TaskView(viewsets.ModelViewSet):
    serializer_class = TaskSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = Task.objects.select_related('workspace', 'list', 'owner').filter(
            workspace__in=user_workspaces_qs(self.request.user)
        )
        workspace_id = self.request.query_params.get('workspace')
        if workspace_id:
            qs = qs.filter(workspace_id=workspace_id)
        return qs

    def perform_create(self, serializer):
        ensure_can_edit(self.request.user, serializer.validated_data.get('workspace'))
        instance = serializer.save(owner=self.request.user)
        broadcast_event(instance.workspace_id, 'task.created', TaskSerializer(instance).data)
        if instance.completed and instance.priority == Task.Priority.HIGH:
            send_slack_high_priority_notification(instance)

    def perform_update(self, serializer):
        ensure_can_edit(self.request.user, serializer.instance.workspace)
        was_completed = serializer.instance.completed
        instance = serializer.save()
        broadcast_event(instance.workspace_id, 'task.updated', TaskSerializer(instance).data)
        if instance.completed and not was_completed and instance.priority == Task.Priority.HIGH:
            send_slack_high_priority_notification(instance)

    def perform_destroy(self, instance):
        ensure_can_edit(self.request.user, instance.workspace)
        workspace_id, task_id = instance.workspace_id, instance.id
        instance.delete()
        broadcast_event(workspace_id, 'task.deleted', {'id': task_id})

    @action(detail=True, methods=['post'], url_path='sync-google')
    def sync_google(self, request, pk=None):
        task = self.get_object()
        try:
            event = sync_task_to_google_calendar(task)
        except Exception as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'event_id': event.get('id'), 'html_link': event.get('htmlLink')})


class TaskCommentsView(generics.ListCreateAPIView):
    serializer_class = CommentSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_task(self):
        return get_object_or_404(
            Task.objects.filter(workspace__in=user_workspaces_qs(self.request.user)),
            pk=self.kwargs['task_id'],
        )

    def get_queryset(self):
        return Comment.objects.filter(task=self.get_task()).select_related('author')

    def perform_create(self, serializer):
        task = self.get_task()
        ensure_can_edit(self.request.user, task.workspace)
        instance = serializer.save(author=self.request.user, task=task)
        payload = {**CommentSerializer(instance).data, 'task': task.id}
        broadcast_event(task.workspace_id, 'comment.created', payload)
        if instance.mentions:
            send_slack_mention_notification(instance)


class TaskCommentDetailView(generics.DestroyAPIView):
    serializer_class = CommentSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Comment.objects.filter(
            task__workspace__in=user_workspaces_qs(self.request.user),
            task_id=self.kwargs['task_id'],
        ).select_related('task')

    def perform_destroy(self, instance):
        ensure_can_edit(self.request.user, instance.task.workspace)
        workspace_id = instance.task.workspace_id
        comment_id, task_id = instance.id, instance.task_id
        instance.delete()
        broadcast_event(workspace_id, 'comment.deleted', {'id': comment_id, 'task': task_id})


class TaskAttachmentsView(generics.ListCreateAPIView):
    serializer_class = TaskAttachmentSerializer
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [parsers.MultiPartParser, parsers.FormParser]

    def get_task(self):
        return get_object_or_404(
            Task.objects.filter(workspace__in=user_workspaces_qs(self.request.user)),
            pk=self.kwargs['task_id'],
        )

    def get_queryset(self):
        return TaskAttachment.objects.filter(task=self.get_task())

    def perform_create(self, serializer):
        task = self.get_task()
        ensure_can_edit(self.request.user, task.workspace)
        instance = serializer.save(uploaded_by=self.request.user, task=task)
        payload = {**TaskAttachmentSerializer(instance).data, 'task': task.id}
        broadcast_event(task.workspace_id, 'attachment.created', payload)


class TaskAttachmentDetailView(generics.DestroyAPIView):
    serializer_class = TaskAttachmentSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return TaskAttachment.objects.filter(
            task__workspace__in=user_workspaces_qs(self.request.user),
            task_id=self.kwargs['task_id'],
        ).select_related('task')

    def perform_destroy(self, instance):
        ensure_can_edit(self.request.user, instance.task.workspace)
        workspace_id = instance.task.workspace_id
        attachment_id, task_id = instance.id, instance.task_id
        instance.file.delete(save=False)
        instance.delete()
        broadcast_event(workspace_id, 'attachment.deleted', {'id': attachment_id, 'task': task_id})


class UnsplashSearchView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        query = request.query_params.get('query', '').strip()
        if not query:
            return Response({'detail': 'Query parameter is required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            page = max(1, int(request.query_params.get('page', 1)))
            per_page = min(30, max(1, int(request.query_params.get('per_page', 12))))
        except (TypeError, ValueError):
            return Response({'detail': 'Invalid pagination parameters.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            data = search_photos(query, page=page, per_page=per_page)
        except UnsplashError as exc:
            return Response({'detail': exc.detail}, status=exc.status_code)
        return Response(data)


class UnsplashTrackDownloadView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        download_location = request.data.get('download_location')
        if not download_location:
            return Response({'detail': 'download_location is required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            track_download(download_location)
        except UnsplashError as exc:
            return Response({'detail': exc.detail}, status=exc.status_code)
        return Response(status=status.HTTP_204_NO_CONTENT)