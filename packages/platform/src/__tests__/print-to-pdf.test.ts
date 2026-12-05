import { describe, expect, it } from 'vitest';
import { planPrintToPdf } from '../print-to-pdf';

describe('print to PDF', () => {
  it('prints headless in its own profile, after the page had time to load', () => {
    const plan = planPrintToPdf({
      browser: 'C:/Chrome/chrome.exe',
      url: 'http://127.0.0.1:47615/?booklet=t1&lang=uk',
      outputFile: 'C:/Temp/booklet.pdf',
      profileDirectory: 'C:/Temp/profile',
      budgetMs: 20000,
    });
    expect(plan.command).toBe('C:/Chrome/chrome.exe');
    expect(plan.args).toContain('--headless');
    expect(plan.args).toContain('--user-data-dir=C:/Temp/profile');
    expect(plan.args).toContain('--virtual-time-budget=20000');
    expect(plan.args).toContain('--print-to-pdf=C:/Temp/booklet.pdf');
    expect(plan.args.at(-1)).toBe('http://127.0.0.1:47615/?booklet=t1&lang=uk');
  });
});
