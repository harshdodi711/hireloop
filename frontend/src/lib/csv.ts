/**
 * Rows as CSV text. Names come from resumes, so a cell that a spreadsheet would run as a formula
 * (=, +, -, @) gets a leading apostrophe and stays plain text.
 */
export function toCsv(head: string[], rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    if (v === null) return "";
    if (typeof v === "number") return String(v);
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

export function downloadCsv(name: string, head: string[], rows: (string | number | null)[][]) {
  // The byte-order mark makes Excel read accented names correctly.
  const url = URL.createObjectURL(new Blob(["\ufeff", toCsv(head, rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
