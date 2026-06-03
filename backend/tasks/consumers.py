from urllib.parse import parse_qs
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from .models import Workspace, WorkspaceMember


@database_sync_to_async
def get_user_from_token(raw_token):
    auth = JWTAuthentication()
    try:
        validated = auth.get_validated_token(raw_token)
        return auth.get_user(validated)
    except (InvalidToken, TokenError):
        return None


@database_sync_to_async
def user_can_access_workspace(user, workspace_id):
    if not user or not user.is_authenticated:
        return False
    try:
        workspace = Workspace.objects.get(pk=workspace_id)
    except Workspace.DoesNotExist:
        return False
    if workspace.owner_id == user.id:
        return True
    return WorkspaceMember.objects.filter(workspace=workspace, user=user).exists()


class WorkspaceConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        self.workspace_id = self.scope['url_route']['kwargs']['workspace_id']
        self.group_name = f'workspace_{self.workspace_id}'

        query = parse_qs(self.scope.get('query_string', b'').decode())
        token = query.get('token', [None])[0]
        user = await get_user_from_token(token) if token else None

        if not user or not await user_can_access_workspace(user, self.workspace_id):
            await self.close(code=4401)
            return

        self.scope['user'] = user
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if hasattr(self, 'group_name'):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def workspace_event(self, message):
        await self.send_json({'event': message['event'], 'data': message['data']})