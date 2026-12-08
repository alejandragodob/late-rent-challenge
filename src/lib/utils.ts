import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Danish thousands separator, DKK as on Rumli's own screens: "13.900 DKK". */
export const kr = (n: number) => `${n.toLocaleString("da-DK")} DKK`;

export const fmtDate = (d: string, withYear = false) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
