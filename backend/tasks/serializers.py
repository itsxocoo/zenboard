from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core import signing
from rest_framework import serializers
from .constants import PASSWORD_RESET_SALT, PASSWORD_RESET_MAX_AGE_SECONDS
from .models import (
    BoardList, Comment, Profile, Task, TaskAttachment,
    Workspace, WorkspaceMember,
)

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, validators=[validate_password])

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'password')
        extra_kwargs = {'email': {'required': True, 'allow_blank': False}}

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError('Email already in use.')
        return value

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    token = serializers.CharField()
    password = serializers.CharField(write_only=True, validators=[validate_password])

    def validate(self, attrs):
        try:
            data = signing.loads(
                attrs['token'],
                salt=PASSWORD_RESET_SALT,
                max_age=PASSWORD_RESET_MAX_AGE_SECONDS,
            )
        except signing.SignatureExpired:
            raise serializers.ValidationError({'token': 'Token has expired.'})
        except signing.BadSignature:
            raise serializers.ValidationError({'token': 'Invalid token.'})

        try:
            user = User.objects.get(pk=data['user_id'])
        except (User.DoesNotExist, KeyError, TypeError):
            raise serializers.ValidationError({'token': 'Invalid token.'})

        attrs['user'] = user
        return attrs

    def save(self, **kwargs):
        user = self.validated_data['user']
        user.set_password(self.validated_data['password'])
        user.save(update_fields=['password'])
        return user


class WorkspaceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Workspace
        fields = ('id', 'name', 'owner', 'slack_webhook_url', 'created_at', 'my_role')
        read_only_fields = ('owner', 'created_at')

    my_role = serializers.SerializerMethodField()

    def get_my_role(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return None
        if obj.owner_id == request.user.id:
            return 'admin'
        member = obj.members.filter(user=request.user).first()
        return member.role if member else None


class WorkspaceMemberSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)

    class Meta:
        model = WorkspaceMember
        fields = ('id', 'workspace', 'user', 'username', 'email', 'role', 'invited_at')
        read_only_fields = ('user', 'invited_at')


class WorkspaceInviteSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(
        choices=WorkspaceMember.Role.choices,
        default=WorkspaceMember.Role.EDITOR,
    )


class BoardListSerializer(serializers.ModelSerializer):
    class Meta:
        model = BoardList
        fields = ('id', 'workspace', 'name', 'color', 'position', 'owner')
        read_only_fields = ('owner',)

    def validate(self, attrs):
        workspace = attrs.get('workspace') or (self.instance.workspace if self.instance else None)
        if workspace:
            qs = BoardList.objects.filter(workspace=workspace)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.count() >= 10:
                raise serializers.ValidationError('A workspace cannot have more than 10 lists.')
        return attrs


class TaskSerializer(serializers.ModelSerializer):
    class Meta:
        model = Task
        fields = (
            'id', 'workspace', 'title', 'description', 'notes', 'completed',
            'due_date', 'due_time', 'start_time', 'end_time',
            'priority', 'list', 'subtasks', 'owner',
            'cover_image_url', 'cover_image_attribution',
        )
        read_only_fields = ('owner',)

    def validate(self, attrs):
        list_obj = attrs.get('list')
        workspace = attrs.get('workspace') or (self.instance.workspace if self.instance else None)
        if list_obj and workspace and list_obj.workspace_id != workspace.id:
            raise serializers.ValidationError({'list': 'List does not belong to this workspace.'})
        return attrs


class CommentSerializer(serializers.ModelSerializer):
    author_username = serializers.CharField(source='author.username', read_only=True)
    author_id = serializers.IntegerField(source='author.id', read_only=True)

    class Meta:
        model = Comment
        fields = ('id', 'body', 'mentions', 'created_at', 'author_username', 'author_id')
        read_only_fields = ('created_at', 'author_username', 'author_id')


class TaskAttachmentSerializer(serializers.ModelSerializer):
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = TaskAttachment
        fields = ('id', 'name', 'size', 'file', 'file_url', 'uploaded_by', 'created_at')
        read_only_fields = ('name', 'size', 'uploaded_by', 'created_at')
        extra_kwargs = {'file': {'write_only': True}}

    def get_file_url(self, obj):
        if not obj.file:
            return None
        url = obj.file.url
        if url.startswith('http'):          # already absolute (Cloudinary/S3)
            return url
        request = self.context.get('request')
        return request.build_absolute_uri(url) if request else url


class ProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)

    class Meta:
        model = Profile
        fields = ('username', 'email', 'phone_number', 'sms_notifications_enabled')