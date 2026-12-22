// File: src/services/googleDriveService.ts
const GOOGLE_CLIENT_ID =
  '650691145733-3q2skbju5qa3ukhk1aqdt53sjmhd4fvi.apps.googleusercontent.com';
const SCOPES = 'https://www.googleapis.com/auth/drive.file';
const SYNC_FILE_NAME = 'tien_ky_sound_backup.json';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

let cachedToken: string | null = null;

/** Tự động tải thư viện Google Identity Services (chỉ tải 1 lần) */
export function loadGoogleGsiScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const existing = document.getElementById('google-gsi-script');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Không tải được thư viện đăng nhập Google.'));
    document.head.appendChild(script);
  });
}

/** Mở popup đăng nhập Google & lấy access_token */
export async function signInWithGoogleDrive(): Promise<string> {
  await loadGoogleGsiScript();
  return new Promise((resolve, reject) => {
    const tokenClient = window.google!.accounts!.oauth2!.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Đăng nhập Google thất bại.'));
          return;
        }
        cachedToken = resp.access_token;
        resolve(resp.access_token);
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

async function getAccessToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  return signInWithGoogleDrive();
}

/** Tìm file backup trên Google Drive */
async function findSyncFileId(token: string): Promise<string | null> {
  const query = encodeURIComponent(`name='${SYNC_FILE_NAME}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)&spaces=drive`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error('Không thể tìm file trên Google Drive.');
  const data = await res.json();
  return data.files?.[0]?.id || null;
}

/** Đẩy toàn bộ dữ liệu localStorage lên Google Drive */
export async function uploadBackupToDrive(backupData: Record<string, unknown>): Promise<void> {
  const token = await getAccessToken();
  const fileId = await findSyncFileId(token);

  const metadata = {
    name: SYNC_FILE_NAME,
    mimeType: 'application/json',
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', new Blob([JSON.stringify(backupData)], { type: 'application/json' }));

  const url = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await fetch(url, {
    method: fileId ? 'PATCH' : 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  if (!res.ok) {
    if (res.status === 401) {
      cachedToken = null;
      throw new Error('Phiên đăng nhập Google đã hết hạn. Vui lòng bấm đồng bộ lại.');
    }
    throw new Error('Lỗi khi tải dữ liệu lên Google Drive.');
  }
}

/** Kéo dữ liệu từ Google Drive về máy */
export async function downloadBackupFromDrive(): Promise<Record<string, unknown> | null> {
  const token = await getAccessToken();
  const fileId = await findSyncFileId(token);
  if (!fileId) return null;

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (!res.ok) {
    if (res.status === 401) {
      cachedToken = null;
      throw new Error('Phiên đăng nhập Google đã hết hạn. Vui lòng bấm đồng bộ lại.');
    }
    throw new Error('Lỗi khi tải dữ liệu từ Google Drive.');
  }

  return (await res.json()) as Record<string, unknown>;
}
