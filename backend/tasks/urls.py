from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import (
    BoardListView, TaskAttachmentDetailView, TaskAttachmentsView,
    TaskCommentDetailView, TaskCommentsView, TaskView,
    UnsplashSearchView, UnsplashTrackDownloadView,
    WorkspaceMemberDetailView, WorkspaceView,
)

router = DefaultRouter()
router.register(r'workspaces', WorkspaceView, basename='workspace')
router.register(r'lists', BoardListView, basename='list')
router.register(r'tasks', TaskView, basename='task')

urlpatterns = [
    path(
        'workspaces/<int:workspace_id>/members/<int:member_id>/',
        WorkspaceMemberDetailView.as_view(),
        name='workspace-member-detail',
    ),
    path('tasks/<int:task_id>/comments/', TaskCommentsView.as_view(), name='task-comments'),
    path('tasks/<int:task_id>/comments/<int:pk>/', TaskCommentDetailView.as_view(), name='task-comment-detail'),
    path('tasks/<int:task_id>/attachments/', TaskAttachmentsView.as_view(), name='task-attachments'),
    path('tasks/<int:task_id>/attachments/<int:pk>/', TaskAttachmentDetailView.as_view(), name='task-attachment-detail'),
    path('unsplash/search/', UnsplashSearchView.as_view(), name='unsplash-search'),
    path('unsplash/track-download/', UnsplashTrackDownloadView.as_view(), name='unsplash-track-download'),
    path('', include(router.urls)),
]