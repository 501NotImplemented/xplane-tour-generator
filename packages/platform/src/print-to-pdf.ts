/**
 * Printing a page to PDF with the Chromium browser the UI already uses
 * (docs/features/tour-booklet.md, "Output"): `--headless --print-to-pdf`,
 * so no PDF library is needed.
 *
 * Each print gets a fresh profile folder, so it never meets the UI
 * window's browser process. `--virtual-time-budget` lets the page load its
 * data and draw before the print is taken.
 */
import { spawn } from 'node:child_process';

export interface PrintToPdfRequest {
  readonly browser: string;
  readonly url: string;
  readonly outputFile: string;
  readonly profileDirectory: string;
  /** Page time the browser waits before printing. */
  readonly budgetMs: number;
}

export const PrintToPdfDefaults = {
  budgetMs: 20_000,
  /** The browser is stopped when it has not finished by then. */
  timeoutMs: 90_000,
} as const;

export function planPrintToPdf(request: PrintToPdfRequest): { command: string; args: string[] } {
  return {
    command: request.browser,
    args: [
      '--headless',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      `--user-data-dir=${request.profileDirectory}`,
      `--virtual-time-budget=${request.budgetMs}`,
      '--no-pdf-header-footer',
      `--print-to-pdf=${request.outputFile}`,
      request.url,
    ],
  };
}

/** Runs the browser and waits for it; rejects on a failure exit or a timeout. */
export function printToPdf(
  request: PrintToPdfRequest,
  timeoutMs: number = PrintToPdfDefaults.timeoutMs,
): Promise<void> {
  const plan = planPrintToPdf(request);
  return new Promise((resolve, reject) => {
    const child = spawn(plan.command, plan.args, { stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`The browser did not finish printing in ${timeoutMs} ms.`));
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`The browser stopped with code ${String(code)} while printing.`));
    });
  });
}
