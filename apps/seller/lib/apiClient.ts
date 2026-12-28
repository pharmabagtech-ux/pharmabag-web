import axios from "axios";
import toast from "react-hot-toast";
import { useSellerAuth } from "@/store";

const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api";

export const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 30_000,
});


// ─── Silent session renewal ──────────────────────────
// The access token is short-lived; the refresh token is the session. Without
// this the app only ever kept the access token and signed the user out the
// moment it expired.
let refreshing: Promise<string | null> | null = null;

function refreshSession(): Promise<string | null> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const rt = typeof window !== "undefined" ? localStorage.getItem("pb_refresh_token") : null;
      if (!rt || rt === "undefined" || rt === "null") return null;
      const { data } = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken: rt });
      const inner = data?.data ?? data;
      if (!inner?.accessToken) return null;
      localStorage.setItem("pb_access_token", inner.accessToken);
      if (inner.refreshToken) localStorage.setItem("pb_refresh_token", inner.refreshToken);
      return inner.accessToken as string;
    } catch {
      return null;
    } finally {
      setTimeout(() => { refreshing = null; }, 0);
    }
  })();
  return refreshing;
}

apiClient.interceptors.request.use((config: any) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("pb_access_token") || localStorage.getItem("pb_token");
    if (token && config.headers) {
      const cleanToken = token.replace(/^(Bearer\s+)+/i, "");
      config.headers.Authorization = `Bearer ${cleanToken}`;
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (res: any) => res,
  async (error: any) => {
    const original = error?.config;
    const status = error?.response?.status;
    const serverMsg = error?.response?.data?.message || error?.response?.data?.error;

    if (status === 401 && typeof window !== "undefined" && original && !original._retried && !String(original.url ?? "").includes("/auth/")) {
      original._retried = true;
      const fresh = await refreshSession();
      if (fresh) {
        original.headers = { ...(original.headers ?? {}), Authorization: `Bearer ${fresh}` };
        return apiClient(original);
      }
    }

    if (status === 401) {
      if (typeof window !== "undefined") {
        localStorage.removeItem("pb_access_token");
        localStorage.removeItem("pb_refresh_token");
        useSellerAuth.getState().logout();
        window.location.href = "/auth";
      }
    } else if (status === 403) {
      toast.error(serverMsg || "You do not have permission to perform this action.");
    } else if (status && status >= 500) {
      toast.error(serverMsg || "Something went wrong. Please try again.");
    } else if (!error?.response && error?.request) {
      toast.error("Network error. Please check your connection.");
    }

    return Promise.reject(error);
  }
);
