import { spawn } from 'child_process';
import type { PrinterDriver } from '../types.js';

export class CupsPrinterDriver implements PrinterDriver {
  private printerName: string;

  constructor(printerName: string = 'default') {
    this.printerName = printerName;
  }

  async printImage(filePath: string, copies: number = 1): Promise<boolean> {
    console.log(`[CupsPrinterDriver] Sending ${copies} copy/copies of ${filePath} to CUPS printer "${this.printerName}"...`);

    const args: string[] = [];

    if (this.printerName !== 'default') {
      args.push('-P', this.printerName);
    }

    args.push('-n', copies.toString());
    args.push(filePath);

    return new Promise((resolve) => {
      // Pass PATH explicitly to ensure /usr/bin/lp and /usr/bin/lpr are found on Linux/Raspberry Pi OS
      const child = spawn('lpr', args, {
        env: { ...process.env, PATH: '/usr/bin:/usr/sbin:/usr/local/bin:' + (process.env.PATH || '') },
      });

      child.on('close', (code) => {
        if (code === 0) {
          console.log('[CupsPrinterDriver] Print job successfully submitted!');
          resolve(true);
        } else {
          console.warn(`[CupsPrinterDriver] lpr exited with code ${code}, trying /usr/bin/lp fallback...`);

          const lpArgs = ['-n', copies.toString(), filePath];
          if (this.printerName !== 'default') lpArgs.unshift('-d', this.printerName);

          const lpChild = spawn('lp', lpArgs, {
            env: { ...process.env, PATH: '/usr/bin:/usr/sbin:/usr/local/bin:' + (process.env.PATH || '') },
          });

          lpChild.on('close', (lpCode) => {
            if (lpCode === 0) {
              console.log('[CupsPrinterDriver] Print job submitted via lp!');
              resolve(true);
            } else {
              console.error(`[CupsPrinterDriver] Print job failed with code ${lpCode}`);
              resolve(false);
            }
          });
        }
      });

      child.on('error', (err) => {
        console.warn('[CupsPrinterDriver] lpr command failed (non-Linux or printer not installed):', err.message);
        resolve(false);
      });
    });
  }
}

/**
 * Mock Printer Driver for Local Development / Testing
 */
export class MockPrinterDriver implements PrinterDriver {
  async printImage(filePath: string, copies: number = 1): Promise<boolean> {
    console.log(`[MockPrinterDriver] Mock printed ${copies} copy/copies of ${filePath}`);
    return true;
  }
}
