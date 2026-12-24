import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from "lz-string";
import type { SplitSnapState } from "./types";

const HASH_PREFIX = "#s=";
export const STORAGE_KEY = "splitsnap:state:v2";

export function encodeStateToHash(state: SplitSnapState): string {
  const json = JSON.stringify(state);
  return `${HASH_PREFIX}${compressToEncodedURIComponent(json)}`;
}

export function decodeStateFromHash(hash: string): SplitSnapState | null {
  if (!hash || !hash.startsWith(HASH_PREFIX)) return null;
  try {
    const encoded = hash.slice(HASH_PREFIX.length);
    const json = decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    const parsed = JSON.parse(json) as Partial<SplitSnapState>;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.people) ||
      !Array.isArray(parsed.items) ||
      !Array.isArray(parsed.tripExpenses) ||
      !parsed.extras
    ) {
      return null;
    }
    return parsed as SplitSnapState;
  } catch {
    return null;
  }
}

export function buildShareUrl(state: SplitSnapState): string {
  const base = window.location.origin + window.location.pathname;
  return `${base}${encodeStateToHash(state)}`;
}
