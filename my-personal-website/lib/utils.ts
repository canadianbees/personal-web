import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function eventFileUrl(path: string | null | undefined, token?: string | null): string {
  if (!path) return ""
  if (path.startsWith("http")) return path
  const q = new URLSearchParams({ v: "2", path })
  if (token) q.set("token", token)
  return `/api/event_file?${q}`
}
