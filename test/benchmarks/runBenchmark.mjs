import { spawnSync } from 'node:child_process';
import path from 'node:path';

/**
 * Parses an optional benchmark description from CLI arguments. Supports `--description <text>`,
 * `--description=<text>`, `--desc <text>`, `--desc=<text>`, `-d <text>`, or bare positional args.
 */
function parseDescriptionArg(argv) {
  const positional = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }

    if (arg === '--description' || arg === '--desc' || arg === '-d') {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) {
        throw new Error(`Missing value for ${arg}. Provide a description text after ${arg}.`);
      }
      return value.trim() || undefined;
    }

    if (arg.startsWith('--description=')) {
      return arg.slice('--description='.length).trim() || undefined;
    }

    if (arg.startsWith('--desc=')) {
      return arg.slice('--desc='.length).trim() || undefined;
    }

    if (arg.startsWith('-d=')) {
      return arg.slice('-d='.length).trim() || undefined;
    }

    positional.push(arg);
  }

  const joined = positional.join(' ').trim();
  return joined || undefined;
}

const description = parseDescriptionArg(process.argv.slice(2));
const env = { ...process.env };
if (description !== undefined) {
  env.BENCHMARK_DESCRIPTION = description;
}

const vitestBin = path.resolve(import.meta.dirname, '../../node_modules/vitest/vitest.mjs');
const result = spawnSync(
  process.execPath,
  [vitestBin, 'run', '--config', 'vitest.benchmark.config.ts'],
  {
    stdio: 'inherit',
    env
  }
);

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
