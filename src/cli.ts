#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { runCli } from './cli-run.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
const { code, out, err, file } = runCli(process.argv.slice(2), version);
process.exitCode = code;
if (err) process.stderr.write(err);
if (out && file) {
  try {
    writeFileSync(file, out);
  } catch (e) {
    process.stderr.write(`kolam-engine: could not write ${file}: ${(e as Error).message}\n`);
    process.exitCode = 1;
  }
} else if (out) process.stdout.write(out);
