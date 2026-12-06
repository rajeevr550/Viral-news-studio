export async function safeFetchJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit,
  retries = 1
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(input, init);
      const rawText = await response.text();
      const trimmed = rawText.trim();

      const looksLikeHtml =
        trimmed.startsWith("<") ||
        trimmed.toLowerCase().startsWith("<!doctype");

      if (looksLikeHtml) {
        if (attempt < retries && (response.status >= 500 || response.status === 404 || !response.ok)) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        const statusMsg =
          response.status === 413
            ? "Image file is too large for upload. Please try again."
            : response.status >= 500
              ? `Server is temporarily busy (${response.status}). Please tap Run Now / Retry.`
              : `Unexpected server response (${response.status}). Please refresh the page and try again.`;
        return {
          ok: false,
          status: response.status || 502,
          data: { error: statusMsg } as T & { error?: string },
        };
      }

      if (!trimmed) {
        return {
          ok: response.ok,
          status: response.status,
          data: (response.ok ? {} : { error: "Empty response from server." }) as T & {
            error?: string;
          },
        };
      }

      try {
        const parsed = JSON.parse(trimmed) as T & { error?: string };
        return { ok: response.ok, status: response.status, data: parsed };
      } catch {
        return {
          ok: false,
          status: response.status || 502,
          data: { error: "Invalid data received from server. Please try again." } as T & {
            error?: string;
          },
        };
      }
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }
    }
  }

  const msg =
    lastError instanceof Error ? lastError.message : "Network connection failed.";
  return {
    ok: false,
    status: 0,
    data: { error: msg } as T & { error?: string },
  };
}
