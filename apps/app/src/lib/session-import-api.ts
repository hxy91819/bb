import {
  publicApiRoutes,
  sessionImportCommitResponseSchema,
  sessionImportProvidersResponseSchema,
  sessionImportSessionsResponseSchema,
  type SessionImportCommitRequest,
  type SessionImportCommitResponse,
  type SessionImportProvidersRequest,
  type SessionImportProvidersResponse,
  type SessionImportSessionsRequest,
  type SessionImportSessionsResponse,
} from "@bb/server-contract";
import { fetchWithAppSurface } from "./app-surface";

const API_BASE = "/api/v1";

async function postSessionImportJson<TResponse>(
  routePath: string,
  body: unknown,
  parse: (data: unknown) => TResponse,
  signal?: AbortSignal,
): Promise<TResponse> {
  const response = await fetchWithAppSurface(`${API_BASE}${routePath}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const text = await response.text();
  let parsedBody: unknown = null;
  if (text.length > 0) {
    try {
      parsedBody = JSON.parse(text);
    } catch {
      parsedBody = null;
    }
  }
  if (!response.ok) {
    const message =
      parsedBody !== null &&
      typeof parsedBody === "object" &&
      "message" in parsedBody &&
      typeof (parsedBody as { message?: unknown }).message === "string"
        ? (parsedBody as { message: string }).message
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return parse(parsedBody);
}

export function fetchSessionImportProviders(
  input: SessionImportProvidersRequest = {},
  signal?: AbortSignal,
): Promise<SessionImportProvidersResponse> {
  return postSessionImportJson(
    publicApiRoutes.sessionImport.providers.path,
    input,
    (data) => sessionImportProvidersResponseSchema.parse(data),
    signal,
  );
}

export function fetchSessionImportSessions(
  input: SessionImportSessionsRequest,
  signal?: AbortSignal,
): Promise<SessionImportSessionsResponse> {
  return postSessionImportJson(
    publicApiRoutes.sessionImport.sessions.path,
    input,
    (data) => sessionImportSessionsResponseSchema.parse(data),
    signal,
  );
}

export function commitSessionImport(
  input: SessionImportCommitRequest,
  signal?: AbortSignal,
): Promise<SessionImportCommitResponse> {
  return postSessionImportJson(
    publicApiRoutes.sessionImport.commit.path,
    input,
    (data) => sessionImportCommitResponseSchema.parse(data),
    signal,
  );
}
