let csrfToken = "";
export function setCsrf(token: string) {
  csrfToken = token;
}
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public fields: Record<string, string> = {},
    public requestId?: string,
  ) {
    super(message);
  }
}
const keys = new Map<string, string>();
let mfaWaiters: Array<(verified: boolean) => void> = [];
let mfaModalOpen = false;
export function requestMfaPrompt(message?: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    mfaWaiters.push(resolve);
    if (!mfaModalOpen) {
      mfaModalOpen = true;
      window.dispatchEvent(
        new CustomEvent("crm-mfa-reauth", { detail: { message } }),
      );
    }
  });
}
export function finishMfaPrompt(verified: boolean) {
  mfaModalOpen = false;
  const pending = mfaWaiters;
  mfaWaiters = [];
  for (const resolve of pending) resolve(verified);
}
export async function api<T = any>(
  path: string,
  options: RequestInit = {},
  _retried = false,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: "same-origin",
      headers: {
        ...(options.body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        "X-CSRF-Token": csrfToken,
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError(
      "NETWORK_ERROR",
      "Koneksi terputus. Hasil penyimpanan belum terkonfirmasi.",
      0,
    );
  }
  const data = await response
    .json()
    .catch(() => ({
      error: {
        code: "UNEXPECTED_RESPONSE",
        message: "Respons layanan tidak dapat dibaca.",
      },
    }));
  if (!response.ok) {
    if (response.status === 401 && !path.endsWith("/login"))
      window.dispatchEvent(new CustomEvent("crm-session-expired"));
    if (
      !_retried &&
      response.status === 403 &&
      ["REAUTH_REQUIRED", "MFA_REQUIRED"].includes(data.error?.code) &&
      !path.startsWith("/api/auth/mfa")
    ) {
      const verified = await requestMfaPrompt(data.error?.message);
      if (verified) return api<T>(path, options, true);
    }
    throw new ApiError(
      data.error?.code || "ERROR",
      data.error?.message || "Permintaan belum berhasil.",
      response.status,
      data.error?.fieldErrors || {},
      data.error?.requestId,
    );
  }
  return data as T;
}
export async function downloadBlob(
  path: string,
  body: unknown = {},
  fallbackName = "export.xlsx",
  _retried = false,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      "NETWORK_ERROR",
      "Koneksi terputus saat mengunduh berkas.",
      0,
    );
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (response.status === 401)
      window.dispatchEvent(new CustomEvent("crm-session-expired"));
    if (
      !_retried &&
      response.status === 403 &&
      ["REAUTH_REQUIRED", "MFA_REQUIRED"].includes(data.error?.code)
    ) {
      const verified = await requestMfaPrompt(data.error?.message);
      if (verified) return downloadBlob(path, body, fallbackName, true);
    }
    throw new ApiError(
      data.error?.code || "EXPORT_FAILED",
      data.error?.message || "Gagal mengunduh berkas Excel.",
      response.status,
    );
  }
  const blob = await response.blob();
  const disp = response.headers.get("Content-Disposition") || "";
  const match = disp.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] ? decodeURIComponent(match[1]) : fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function post<T = any>(path: string, body: unknown = {}) {
  return api<T>(path, { method: "POST", body: JSON.stringify(body) });
}
export async function command<T = any>(path: string, body: unknown = {}) {
  const signature = path + JSON.stringify(body),
    key = keys.get(signature) || crypto.randomUUID();
  keys.set(signature, key);
  const data = await api<T>(path, {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(body),
  });
  keys.delete(signature);
  return data;
}
export function upload(
  file: File,
  recordId: string,
  onProgress: (progress: number) => void,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/v1/drive/upload");
    xhr.setRequestHeader("X-CSRF-Token", csrfToken);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable)
        onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () =>
      reject(
        new ApiError(
          "NETWORK_ERROR",
          "Koneksi unggahan terputus. Periksa daftar berkas sebelum mencoba lagi.",
          0,
        ),
      );
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else
          reject(
            new ApiError(
              data.error?.code || "UPLOAD_FAILED",
              data.error?.message || "Unggahan gagal.",
              xhr.status,
            ),
          );
      } catch {
        reject(
          new ApiError(
            "UPLOAD_FAILED",
            "Respons unggahan tidak dapat dibaca.",
            xhr.status,
          ),
        );
      }
    };
    const form = new FormData();
    form.append("recordId", recordId);
    form.append("file", file);
    xhr.send(form);
  });
}
export function money(value:unknown){
 if(value===null||value===undefined||value==='')return 'Belum diisi';
 const raw=String(value);if(!/^-?\d+(\.\d{1,2})?$/.test(raw))return 'Nilai belum valid';
 const [whole,fraction='']=raw.split('.'),base=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(BigInt(whole));
 return fraction&&Number(fraction)!==0?`${base},${fraction.padEnd(2,'0')}`:base;
}
export const date = (value: unknown, withTime = false) =>
  !value
    ? "—"
    : new Intl.DateTimeFormat("id-ID", {
        dateStyle: "medium",
        ...(withTime ? { timeStyle: "short" as const } : {}),
        timeZone: "Asia/Makassar",
      }).format(new Date(String(value)));
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar" }).format(
    new Date(),
  );
