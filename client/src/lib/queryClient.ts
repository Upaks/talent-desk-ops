import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { api, apiJson, ApiError } from "./api";

export { ApiError, apiJson };

export async function apiRequest(method: string, url: string, data?: unknown | undefined): Promise<Response> {
  return api(method, url, data);
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: { on401: UnauthorizedBehavior }) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey, signal }) => {
    try {
      const res = await api("GET", queryKey[0] as string, undefined, { signal });
      return res.status === 204 ? null : await res.json();
    } catch (e) {
      if (unauthorizedBehavior === "returnNull" && e instanceof ApiError && e.status === 401) return null as never;
      throw e;
    }
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { queryFn: getQueryFn({ on401: "throw" }), refetchInterval: false, refetchOnWindowFocus: false, staleTime: Infinity, retry: false },
    mutations: { retry: false },
  },
});
