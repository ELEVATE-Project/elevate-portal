// Format a tenant code for display by capitalizing its separator-delimited words.
export const toPascalCase = (value: string): string =>
  value
    .toLowerCase()
    .replace(/(^\w|[^a-zA-Z0-9]+(\w))/g, (_, first, second) =>
      (first || second).toUpperCase()
    );

// Keep only ASCII letters, digits, and underscores in identifiers.
export const keepAlphanumericAndUnderscore = (value: string): string =>
  value.replace(/[^A-Za-z0-9_]/g, '');
