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
export async function api<T = any>(
  path: string,
  options: RequestInit = {},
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
