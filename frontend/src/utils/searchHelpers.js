export const isPagedResponse = (data) =>
  Array.isArray(data?.items) && Number.isFinite(data?.total) && data.total >= 0;

export const plainSnippet = (value) =>
  typeof value === "string"
    ? value.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\s+/g, " ").trim()
    : "";