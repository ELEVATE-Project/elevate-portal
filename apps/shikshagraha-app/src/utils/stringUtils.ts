import { getEnvValue } from '@shared-lib';

// Format a tenant code for display by capitalizing its separator-delimited words.
export const toPascalCase = (value: string): string =>
  value
    .toLowerCase()
    .replace(/(^\w|[^a-zA-Z0-9]+(\w))/g, (_, first, second) =>
      (first || second).toUpperCase()
    );

// Apply the configured allowed-character pattern to each character.
export const keepAllowedCharacters = (value: string): string => {
  let pattern: RegExp;
  try {
    const configuredPattern = getEnvValue('NEXT_PUBLIC_FLOW_TYPE_ALLOWED_PATTERN');
    if (!configuredPattern) throw new Error('Flow type pattern is not configured.');
    pattern = new RegExp(configuredPattern);
  } catch {
    console.warn('Missing or invalid flow type pattern; using the default allowed characters.');
    pattern = /^[A-Za-z0-9_]+$/;
  }
  return Array.from(value).filter((character) => pattern.test(character)).join('');
};
