import { appendFile, mkdir, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";

const MAX_BYTES = 2 * 1024 * 1024;

type WriteFunction = (file: string, line: string) => Promise<unknown>;

/** A small plain-text log of what DLSS Mate did: actions, paths and error codes, never file
 * contents. It is written for the person at the machine to read, and sent nowhere. The file is
 * started again whenever it has grown past 2 MB. */
export class Logger {
  private readonly file: string;
  private pending: Promise<unknown> = Promise.resolve();

  constructor(
    file: string,
    private readonly writeLine: WriteFunction = (path, line) => appendFile(path, line, "utf8"),
  ) {
    this.file = file;
  }

  async open(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const size = await stat(this.file)
      .then((info) => info.size)
      .catch(() => 0);
    if (size > MAX_BYTES) await rm(this.file).catch(() => undefined);
  }

  info(message: string): void {
    this.line("INFO", message);
  }

  warn(message: string): void {
    this.line("WARN", message);
  }

  error(message: string): void {
    this.line("ERROR", message);
  }

  private line(level: string, message: string): void {
    const text = `${new Date().toISOString()} ${level} ${message.replace(/\r?\n/g, " | ")}\n`;
    // Lines are queued so that they reach the file in the order they happened.
    this.pending = this.pending.then(() => this.writeLine(this.file, text)).catch(() => undefined);
  }
}
