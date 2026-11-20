// ============================================================================
// CareerPilot AI — HTTP Client
// ============================================================================
// Axios wrapper for the main API. Unwraps the ApiSuccess/ApiFailure envelope
// and converts failures into ApiClientError (status + code + message).
// Uses cookies for auth (withCredentials); Bearer tokens also work server-side.
// ============================================================================

import axios, { type AxiosRequestConfig } from "axios";
import type { ApiResponse } from "@/lib/types";

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

const http = axios.create({
  withCredentials: true,
  timeout: 15000,
});

/** Performs an API call and unwraps the success envelope. Throws ApiClientError on failure. */
export async function apiRequest<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const response = await http.request<ApiResponse<T>>(config);
    const payload = response.data;
    if (payload && typeof payload === "object" && "success" in payload) {
      if (payload.success) {
        return payload.data;
      }
      throw new ApiClientError(
        response.status,
        payload.error.code,
        payload.error.message,
        payload.error.details
      );
    }
    throw new ApiClientError(response.status, "INVALID_ENVELOPE", "Unexpected API response shape");
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    if (axios.isAxiosError(error)) {
      const payload = error.response?.data as ApiResponse<unknown> | undefined;
      if (payload && !payload.success) {
        throw new ApiClientError(
          error.response?.status ?? 0,
          payload.error.code,
          payload.error.message,
          payload.error.details
        );
      }
      throw new ApiClientError(
        error.response?.status ?? 0,
        "NETWORK_ERROR",
        error.response?.status
          ? `Request failed with status ${error.response.status}`
          : "Cannot reach the CareerPilot API. Check your connection."
      );
    }
    throw error;
  }
}

export { http as axiosInstance };
