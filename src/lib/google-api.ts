import "server-only";
import { query } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import type { DriveVideo } from "@/lib/types";

/**
 * Cliente REAL de Google Drive. Usa el token guardado en el login (scope
 * drive.readonly) y lo refresca solo cuando expira (refresh_token).
 */

interface GoogleAccountRow {
  id: string;
  access_token: string | null;
  refresh_token: string | null;
  expires_at: number | null;
}

/** Devuelve un access token válido de Google, refrescándolo si hace falta. */
export async function getValidGoogleToken(userId: string): Promise<string | null> {
  const { rows } = await query<GoogleAccountRow>(
    `select id, access_token, refresh_token, expires_at
       from accounts where "userId"=$1 and provider='google' limit 1`,
    [userId],
  );
  const acc = rows[0];
  if (!acc?.access_token) return null;

  let access: string;
  try {
    access = decrypt(acc.access_token);
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  const expired = acc.expires_at != null && acc.expires_at < now + 60;
  if (!expired) return access;

  // Refresh
  if (!acc.refresh_token) return access; // sin refresh: probamos con el que hay
  let refresh: string;
  try {
    refresh = decrypt(acc.refresh_token);
  } catch {
    return access;
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refresh,
      client_id: process.env.AUTH_GOOGLE_ID ?? "",
      client_secret: process.env.AUTH_GOOGLE_SECRET ?? "",
    }),
  });
  if (!res.ok) return access;
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  const newExpiresAt = data.expires_in ? now + data.expires_in : null;
  await query(`update accounts set access_token=$1, expires_at=$2 where id=$3`, [
    encrypt(data.access_token),
    newExpiresAt,
    acc.id,
  ]);
  return data.access_token;
}

interface DriveFile {
  id: string;
  name: string;
  thumbnailLink?: string;
  size?: string;
  videoMediaMetadata?: { durationMillis?: string };
}

export interface DriveFolder {
  id: string;
  name: string;
}

export interface DriveListing {
  folders: DriveFolder[];
  videos: DriveVideo[];
}

async function driveList(token: string, params: URLSearchParams): Promise<DriveFile[]> {
  // supportsAllDrives/includeItemsFromAllDrives: que también funcione con unidades compartidas.
  params.set("supportsAllDrives", "true");
  params.set("includeItemsFromAllDrives", "true");
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { files?: DriveFile[] };
  return data.files ?? [];
}

function toDriveVideo(f: DriveFile, isImage = false): DriveVideo {
  return {
    id: f.id,
    driveFileId: f.id,
    name: f.name,
    thumbnailUrl: f.thumbnailLink ?? "",
    durationSec: f.videoMediaMetadata?.durationMillis
      ? Math.round(Number(f.videoMediaMetadata.durationMillis) / 1000)
      : 0,
    sizeMb: f.size ? Number((Number(f.size) / 1_000_000).toFixed(1)) : 0,
    uploadStatus: "pending",
    metaVideoId: null,
    isImage,
  };
}

/**
 * Lista el contenido de una carpeta del Drive del usuario: subcarpetas + videos.
 * Con folderId "root" arranca en "Mi Drive". Replica la estructura real de Drive.
 */
export async function listDriveFolder(
  userId: string,
  folderId = "root",
): Promise<DriveListing> {
  const token = await getValidGoogleToken(userId);
  if (!token) return { folders: [], videos: [] };

  const parent = folderId.replace(/'/g, ""); // sanitizado para la query
  const [folderFiles, videoFiles, imageFiles] = await Promise.all([
    driveList(
      token,
      new URLSearchParams({
        q: `'${parent}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
        fields: "files(id,name)",
        pageSize: "200",
        orderBy: "name",
      }),
    ),
    driveList(
      token,
      new URLSearchParams({
        q: `'${parent}' in parents and mimeType contains 'video/' and trashed = false`,
        fields: "files(id,name,thumbnailLink,size,videoMediaMetadata(durationMillis))",
        pageSize: "200",
        orderBy: "modifiedTime desc",
      }),
    ),
    driveList(
      token,
      new URLSearchParams({
        q: `'${parent}' in parents and mimeType contains 'image/' and trashed = false`,
        fields: "files(id,name,thumbnailLink,size)",
        pageSize: "200",
        orderBy: "modifiedTime desc",
      }),
    ),
  ]);

  return {
    folders: folderFiles.map((f) => ({ id: f.id, name: f.name })),
    // Videos primero, después fotos (el form distingue por isImage).
    videos: [...videoFiles.map((f) => toDriveVideo(f, false)), ...imageFiles.map((f) => toDriveVideo(f, true))],
  };
}

/** Descarga un video del Drive del usuario (para subirlo a Meta). */
export async function downloadDriveVideo(userId: string, fileId: string): Promise<ArrayBuffer> {
  const token = await getValidGoogleToken(userId);
  if (!token) throw new Error("No hay conexión con Google Drive");
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) throw new Error(`No se pudo descargar el video de Drive (HTTP ${res.status})`);
  return res.arrayBuffer();
}
