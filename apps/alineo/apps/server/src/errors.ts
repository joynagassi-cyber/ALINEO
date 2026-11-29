export type ApiErrorCode =
  | "INVALID_REQUEST"
  | "AUTHENTICATION_REQUIRED"
  | "PERMISSION_DENIED"
  | "RESOURCE_NOT_FOUND"
  | "STATE_CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "VALIDATION_FAILED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "UPSTREAM_FAILURE"
  | "SERVICE_UNAVAILABLE";

export type AppErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 502 | 503;

export function apiErrorCodeForStatus(status: AppErrorStatus): ApiErrorCode {
  switch (status) {
    case 400:
      return "INVALID_REQUEST";
    case 401:
      return "AUTHENTICATION_REQUIRED";
    case 403:
      return "PERMISSION_DENIED";
    case 404:
      return "RESOURCE_NOT_FOUND";
    case 409:
      return "STATE_CONFLICT";
    case 413:
      return "PAYLOAD_TOO_LARGE";
    case 422:
      return "VALIDATION_FAILED";
    case 429:
      return "RATE_LIMITED";
    case 500:
      return "INTERNAL_ERROR";
    case 502:
      return "UPSTREAM_FAILURE";
    case 503:
      return "SERVICE_UNAVAILABLE";
  }
}

export class AppError extends Error {
  public readonly code: ApiErrorCode;

  constructor(
    message: string,
    public readonly status: AppErrorStatus = 400,
    code?: ApiErrorCode,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code ?? apiErrorCodeForStatus(status);
  }
}
