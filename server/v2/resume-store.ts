import { createClient } from "@supabase/supabase-js";

export interface FileStore {
  put(path: string, bytes: Buffer): Promise<void>;
  /** Short-lived link for one private object (the bucket itself is never public). */
  signedUrl(path: string, seconds: number): Promise<string | null>;
  remove(path: string): Promise<void>;
  /** The stored bytes, or null when the object does not exist. */
  get(path: string): Promise<Buffer | null>;
}

/** Private résumé storage. Uses the service credentials, which never leave this module; objects live in the private "resumes" bucket. */
export type ResumeStore = FileStore;

/** One private PDF bucket ("resumes" or "contracts"). */
export function supabaseFileStore(bucketName: "resumes" | "contracts", url = process.env.SUPABASE_URL, serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY): FileStore {
  const bucket = () => {
    if (!url || !serviceKey) throw new Error("storage is not configured");
    return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(bucketName);
  };
  return {
    async put(path, bytes) {
      const { error } = await bucket().upload(path, bytes, { contentType: "application/pdf", upsert: false });
      if (error) throw new Error("resume upload failed");
    },
    async signedUrl(path, seconds) {
      const { data, error } = await bucket().createSignedUrl(path, seconds);
      return error || !data?.signedUrl ? null : data.signedUrl;
    },
    async remove(path) { await bucket().remove([path]); },
    async get(path) {
      const { data, error } = await bucket().download(path);
      return error || !data ? null : Buffer.from(await data.arrayBuffer());
    },
  };
}

export const supabaseResumeStore = (url?: string, serviceKey?: string): FileStore => supabaseFileStore("resumes", url, serviceKey);
export const supabaseContractStore = (url?: string, serviceKey?: string): FileStore => supabaseFileStore("contracts", url, serviceKey);
