/** Parser for Valve's key-value format, used by Steam's `libraryfolders.vdf` and `appmanifest_*.acf`.
 * A document is an object whose values are either strings or nested objects. */

export type VdfValue = string | { [key: string]: VdfValue };
export type VdfObject = { [key: string]: VdfValue };

export class VdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VdfError";
  }
}

const WHITESPACE = new Set([" ", "\t", "\r", "\n"]);
const UNQUOTED_END = new Set([" ", "\t", "\r", "\n", "{", "}", '"']);

export function parseVdf(text: string): VdfObject {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let position = 0;

  const skipIgnorable = () => {
    while (position < source.length) {
      const char = source[position] as string;
      if (WHITESPACE.has(char)) {
        position += 1;
      } else if (char === "/" && source[position + 1] === "/") {
        while (position < source.length && source[position] !== "\n") position += 1;
      } else {
        return;
      }
    }
  };

  const readString = (): string => {
    if (source[position] !== '"') {
      const start = position;
      while (position < source.length && !UNQUOTED_END.has(source[position] as string)) position += 1;
      if (position === start) throw new VdfError("Expected a value.");
      return source.slice(start, position);
    }
    position += 1;
    let result = "";
    while (position < source.length && source[position] !== '"') {
      const char = source[position] as string;
      if (char === "\\" && position + 1 < source.length) {
        position += 1;
        const escaped = source[position] as string;
        result += escaped === "n" ? "\n" : escaped === "t" ? "\t" : escaped;
      } else {
        result += char;
      }
      position += 1;
    }
    if (position >= source.length) throw new VdfError("A quoted value is not closed.");
    position += 1;
    return result;
  };

  /** Reads `key value` pairs until the input ends, or until the brace that closes a nested object. */
  const readPairs = (nested: boolean): VdfObject => {
    const result: VdfObject = {};
    for (;;) {
      skipIgnorable();
      if (position >= source.length) {
        if (nested) throw new VdfError("The file ends before an object is closed.");
        return result;
      }
      const char = source[position] as string;
      if (char === "}") {
        if (!nested) throw new VdfError("A closing brace has no opening brace.");
        position += 1;
        return result;
      }
      const key = readString();
      skipIgnorable();
      if (source[position] === "{") {
        position += 1;
        result[key] = readPairs(true);
      } else {
        result[key] = readString();
      }
    }
  };

  skipIgnorable();
  if (position >= source.length) return {};
  // A Steam file names its root, `"libraryfolders" { ... }`, so the result has that one key.
  // A file that is a bare object, `{ ... }`, is read as such and must be closed by its brace.
  const bare = source[position] === "{";
  if (bare) position += 1;
  const result = readPairs(bare);
  skipIgnorable();
  if (position < source.length) throw new VdfError("There is something after the end of the content.");
  return result;
}

export function asObject(value: VdfValue | undefined): VdfObject | null {
  return typeof value === "object" && value !== null ? value : null;
}

export function asString(value: VdfValue | undefined): string | null {
  return typeof value === "string" ? value : null;
}
