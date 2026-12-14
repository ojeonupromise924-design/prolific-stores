
import type { ApiEnvelope } from './types';

// Base URL includes the API version prefix.
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3002/api/v1';

interface RequestOptions extends RequestInit {
  accessToken?: string | null;
  skipRetry?: boolean;
}

export class ApiError extends Error {
  constructor(message: string, public statusCode: number) {
    super(message);
    this.name = 'ApiError';
  }
}

// Registered once by the auth store at app startup.
let refreshHandler: (() => Promise<string | null>) | null = null;

export function registerRefreshHandler(
  handler: () => Promise<string | null>,
) {
  refreshHandler = handler;
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { accessToken, headers, skipRetry, ...rest } = options;

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken
        ? { Authorization: `Bearer ${accessToken}` }
        : {}),
      ...headers,
    },
  });

  // Automatically refresh the access token once after a 401.
  if (res.status === 401 && !skipRetry && refreshHandler) {
    const newToken = await refreshHandler();

    if (newToken) {
      return request<T>(path, {
        ...options,
        accessToken: newToken,
        skipRetry: true,
      });
    }
  }

  const envelope = await res.json().catch(() => null);

  if (!res.ok) {
    const errorBody = envelope as {
      message?: string | string[];
      error?: string;
    } | null;

    const message =
      typeof errorBody?.message === 'string'
        ? errorBody.message
        : Array.isArray(errorBody?.message)
          ? errorBody.message.join('; ')
          : errorBody?.error ?? `HTTP ${res.status}`;

    throw new ApiError(message, res.status);
  }

  return (envelope as ApiEnvelope<T>)?.data;
}

export const api = {
  get: <T>(
    path: string,
    accessToken?: string | null,
    skipRetry?: boolean,
  ) =>
    request<T>(path, {
      method: 'GET',
      accessToken,
      skipRetry,
    }),

  post: <T>(
    path: string,
    body?: unknown,
    accessToken?: string | null,
    skipRetry?: boolean,
  ) =>
    request<T>(path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      accessToken,
      skipRetry,
    }),

  patch: <T>(
    path: string,
    body?: unknown,
    accessToken?: string | null,
    skipRetry?: boolean,
  ) =>
    request<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      accessToken,
      skipRetry,
    }),

  put: <T>(
    path: string,
    body?: unknown,
    accessToken?: string | null,
    skipRetry?: boolean,
  ) =>
    request<T>(path, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      accessToken,
      skipRetry,
    }),

  delete: <T>(
    path: string,
    accessToken?: string | null,
    skipRetry?: boolean,
  ) =>
    request<T>(path, {
      method: 'DELETE',
      accessToken,
      skipRetry,
    }),
};

// File upload helper.
export async function uploadFile<T>(
  path: string,
  file: File,
  accessToken: string | null,
  extraFields?: Record<string, string>,
): Promise<T> {
  const formData = new FormData();

  formData.append('file', file);

  if (extraFields) {
    for (const [key, value] of Object.entries(extraFields)) {
      formData.append(key, value);
    }
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: accessToken
      ? { Authorization: `Bearer ${accessToken}` }
      : {},
    body: formData,
  });

  const envelope = await res.json().catch(() => null);

  if (!res.ok) {
    const errorBody = envelope as {
      message?: string | string[];
      error?: string;
    } | null;

    const message =
      typeof errorBody?.message === 'string'
        ? errorBody.message
        : Array.isArray(errorBody?.message)
          ? errorBody.message.join('; ')
          : errorBody?.error ?? 'Upload failed';

    throw new ApiError(message, res.status);
  }

  return (envelope as ApiEnvelope<T>)?.data;
}
