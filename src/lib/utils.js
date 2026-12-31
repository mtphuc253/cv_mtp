import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// The CV data writes periods the way the PDF does ("SEP 2025 — PRESENT", "09/2021 - 09/2025"); on screen they read
// as "Sep 2025 – Present" and "09/2021 – 09/2025".
export function formatPeriod(period) {
  return period.replace(/[A-Z]{3,}/g, (word) => word[0] + word.slice(1).toLowerCase()).replace(/\s+[—-]\s+/, " – ");
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// How long a job's period ("SEP 2024 — SEP 2025", or "— PRESENT") has lasted, counting both ends, in months.
export function periodMonths(period, now = new Date()) {
  const [from, to] = period.split(/\s+[—–-]\s+/).map((end) => {
    if (/present/i.test(end)) return now.getFullYear() * 12 + now.getMonth();
    const [month, year] = end.split(/\s+/);
    return Number(year) * 12 + MONTHS.indexOf(month.slice(0, 3).toUpperCase());
  });
  return to - from + 1;
}

export function formatDuration(months) {
  return [Math.floor(months / 12) && `${Math.floor(months / 12)} yr`, months % 12 && `${months % 12} mo`].filter(Boolean).join(" ");
}
