import axios from 'axios';

const API_HTTP = import.meta.env.VITE_API_HTTP;
const API_WS   = import.meta.env.VITE_API_WS;

const client = axios.create({ baseURL: API_HTTP });

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('access');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const PUBLIC_PATHS = ['/login', '/register', '/forgot-password', '/reset-password'];

client.interceptors.response.use(
  (response) => {
    if (response.status === 204 || response.data === '' || response.data == null) return response;
    const ct = response.headers?.['content-type'] || '';
    if (typeof response.data === 'string' && !ct.includes('application/json')) {
      return Promise.reject(new Error('Invalid server response (not JSON).'));
    }
    return response;
  },
  (error) => {
    const status = error.response?.status;
    const data = error.response?.data;
    const ct = error.response?.headers?.['content-type'] || '';

    if (status === 401 && localStorage.getItem('access')) {
      localStorage.removeItem('access');
      localStorage.removeItem('refresh');
      const path = window.location.pathname;
      if (!PUBLIC_PATHS.some((p) => path.startsWith(p))) {
        window.location.href = '/login';
      }
      const e = new Error('Session expired. Please log in again.');
      e.fields = null;
      e.status = 401;
      return Promise.reject(e);
    }

    let friendly;
    if (!error.response) friendly = 'Could not connect to the server.';
    else if (typeof data === 'string' && !ct.includes('application/json')) friendly = `Error ${status}: server returned an invalid response.`;
    else if (status === 401) friendly = (data && (data.detail || data.message)) || 'Invalid username or password.';
    else if (data && typeof data === 'object') friendly = data.detail || data.message || Object.values(data).flat().join(' ') || `Error ${status}`;
    else friendly = data || error.message || `Error ${status}`;

    const e = new Error(friendly);
    e.fields = data && typeof data === 'object' && !Array.isArray(data) ? data : null;
    e.status = status;
    return Promise.reject(e);
  }
);

const wsParam = (workspaceId) => (workspaceId ? { workspace: workspaceId } : {});

// Tasks
export const getAllTasks = (workspaceId) => client.get('tasks/', { params: wsParam(workspaceId) });
export const createTask  = (payload) => client.post('tasks/', payload);
export const deleteTask  = (id) => client.delete(`tasks/${id}/`);
export const updateTask  = (id, payload) => client.patch(`tasks/${id}/`, payload);

// Lists
export const getAllLists = (workspaceId) => client.get('lists/', { params: wsParam(workspaceId) });
export const createList  = (payload) => client.post('lists/', payload);
export const deleteList  = (id) => client.delete(`lists/${id}/`);

// Auth
export const loginUser            = ({ username, password }) => client.post('login/', { username, password });
export const registerUser         = ({ username, email, password }) => client.post('register/', { username, email, password });
export const requestPasswordReset = (email) => client.post('password-reset/', { email });
export const confirmPasswordReset = ({ token, password }) => client.post('password-reset-confirm/', { token, password });

// Workspaces
export const getAllWorkspaces = () => client.get('workspaces/');
export const createWorkspace  = (payload) => client.post('workspaces/', payload);
export const updateWorkspace  = (id, payload) => client.patch(`workspaces/${id}/`, payload);
export const deleteWorkspace  = (id) => client.delete(`workspaces/${id}/`);

// Members
export const getWorkspaceMembers = (workspaceId) => client.get(`workspaces/${workspaceId}/members/`);
export const inviteMember        = (workspaceId, payload) => client.post(`workspaces/${workspaceId}/invite/`, payload);

// Comments
export const getTaskComments = (taskId) => client.get(`tasks/${taskId}/comments/`);
export const createComment   = (taskId, payload) => client.post(`tasks/${taskId}/comments/`, payload);
export const deleteComment   = (taskId, commentId) => client.delete(`tasks/${taskId}/comments/${commentId}/`);

// Attachments
export const getTaskAttachments = (taskId) => client.get(`tasks/${taskId}/attachments/`);
export const uploadAttachment   = (taskId, file, onProgress) => {
  const fd = new FormData();
  fd.append('file', file);
  return client.post(`tasks/${taskId}/attachments/`, fd, {
    onUploadProgress: onProgress,
  });
};
export const deleteAttachment = (taskId, attachmentId) => client.delete(`tasks/${taskId}/attachments/${attachmentId}/`);

// Profile
export const getMyProfile    = () => client.get('profile/me/');
export const updateMyProfile = (payload) => client.patch('profile/me/', payload);

// Unsplash
export const searchUnsplash = (query, page = 1, perPage = 12) =>
  client.get('unsplash/search/', { params: { query, page, per_page: perPage } });
export const trackUnsplashDownload = (downloadLocation) =>
  client.post('unsplash/track-download/', { download_location: downloadLocation });

// WebSocket URL
export const buildWorkspaceWsUrl = (workspaceId) => {
  const token = localStorage.getItem('access');
  return `${API_WS}workspaces/${workspaceId}/?token=${encodeURIComponent(token || '')}`;
};