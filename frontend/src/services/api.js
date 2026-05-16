import axios from 'axios';

export const API_ROOT =
  process.env.REACT_APP_API_ROOT ||
  (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:8000' : '');
const API_BASE = `${API_ROOT}/api`;
export const MAX_UPLOAD_SIZE_GB = 10;
export const MAX_UPLOAD_SIZE_MB = MAX_UPLOAD_SIZE_GB * 1024;
export const MAX_UPLOAD_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024;
export const MAX_UPLOAD_SIZE_LABEL = `${MAX_UPLOAD_SIZE_GB}GB`;

export const getApiKey = () => localStorage.getItem('lumina_api_key') || '';
export const setApiKey = (key) => localStorage.setItem('lumina_api_key', key);
export const getAuthToken = () => localStorage.getItem('lumina_access_token') || '';
export const getCurrentUser = () => {
  try {
    return JSON.parse(localStorage.getItem('lumina_user') || 'null');
  } catch {
    return null;
  }
};
export const setAuthSession = (auth) => {
  if (auth.access_token) {
    localStorage.setItem('lumina_access_token', auth.access_token);
  }
  localStorage.setItem('lumina_user', JSON.stringify(auth.user));
};
export const clearAuthSession = () => {
  localStorage.removeItem('lumina_access_token');
  localStorage.removeItem('lumina_user');
};

const api = axios.create({
  baseURL: API_BASE,
});

api.interceptors.request.use((config) => {
  const key = getApiKey();
  if (key) {
    config.headers['X-API-Key'] = key;
  }
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const absolutizeFileUrl = (fileUrl) => {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('http')) return fileUrl;
  return `${API_ROOT}${fileUrl}`;
};

export const uploadFile = async (file, onProgress) => {
  const formData = new FormData();
  formData.append('file', file);
  const response = await api.post('/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 0,
    onUploadProgress: (event) => {
      if (!event.total) return;
      onProgress?.(Math.round((event.loaded * 100) / event.total));
    },
  });
  return response.data;
};

export const getUploadErrorMessage = (error) => {
  if (error.code === 'ECONNABORTED') {
    return 'Processing is taking longer than expected. Please keep the backend running and try again.';
  }

  if (error.response?.data?.detail) {
    return error.response.data.detail;
  }

  if (error.message === 'Network Error') {
    return 'Could not reach the backend. Make sure the API server is running on port 8000.';
  }

  return 'Upload failed. Please try again.';
};

export const askQuestion = async (fileId, question) => {
  const response = await api.post('/chat', {
    file_id: fileId,
    question,
  });
  return response.data;
};

export const streamQuestion = async ({ fileId, question, onSources, onToken, onDone }) => {
  const response = await fetch(`${API_BASE}/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(getApiKey() ? { 'X-API-Key': getApiKey() } : {}),
      ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {}),
    },
    body: JSON.stringify({ file_id: fileId, question }),
  });

  if (!response.ok || !response.body) {
    const error = new Error(await response.text());
    error.status = response.status;
    throw error;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split('\n\n');
    buffer = events.pop() || '';
    events.forEach((eventBlock) => {
      const eventName = eventBlock.match(/^event: (.+)$/m)?.[1] || 'message';
      const dataLine = eventBlock.match(/^data: (.+)$/m)?.[1];
      if (!dataLine) return;
      const payload = JSON.parse(dataLine);
      if (eventName === 'sources') onSources?.(payload.sources || []);
      else if (eventName === 'done') onDone?.(payload);
      else onToken?.(payload.token || '');
    });
  }
};

export const getSummary = async (fileId) => {
  const response = await api.post('/summary', {
    file_id: fileId,
  });
  return response.data;
};

export const getAllDocuments = async () => {
  const response = await api.get('/documents');
  return response.data;
};

export const generateKeyMoments = async (fileId) => {
  const response = await api.post(`/documents/${fileId}/key-moments`);
  return response.data;
};

export const deleteDocument = async (fileId) => {
  const response = await api.delete(`/documents/${fileId}`);
  return response.data;
};

export const registerUser = async (payload) => {
  const response = await api.post('/auth/register', payload);
  return response.data;
};

export const loginUser = async (payload) => {
  const response = await api.post('/auth/login', payload);
  setAuthSession(response.data);
  return response.data;
};

export const verifyEmail = async (token) => {
  const response = await api.post('/auth/verify', { token });
  setAuthSession(response.data);
  return response.data;
};

export const forgotPassword = async (email) => {
  const response = await api.post('/auth/forgot-password', { email });
  return response.data;
};

export const resetPassword = async (payload) => {
  const response = await api.post('/auth/reset-password', payload);
  setAuthSession(response.data);
  return response.data;
};

export const googleLogin = async (credential) => {
  const response = await api.post('/auth/google', { credential });
  setAuthSession(response.data);
  return response.data;
};
