// cli/lib/deploy.js
import fs from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';
import ora from 'ora';
import fetch from 'node-fetch';
import FormData from 'form-data';
import { getToken, getApiBase } from './config.js';

const ALLOWED_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.json', '.svg',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico',
  '.woff', '.woff2', '.ttf', '.eot', '.map',
  '.txt', '.md', '.xml', '.webmanifest'
]);

const EXCLUDED_DIRS = new Set(['node_modules', '.git', '.next', 'dist', '__pycache__']);
const EXCLUDED_FILES = new Set(['.DS_Store', 'package-lock.json', '.env', '.gitignore']);

const MAX_TOTAL_SIZE = 50 * 1024 * 1024;
const MAX_FILE_COUNT = 500;

function scanFiles(dir, prefix = '') {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      files.push(...scanFiles(path.join(dir, entry.name), prefix ? `${prefix}/${entry.name}` : entry.name));
    } else {
      if (EXCLUDED_FILES.has(entry.name)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      const fullPath = path.join(dir, entry.name);
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      const stat = fs.statSync(fullPath);
      files.push({ fullPath, relativePath, size: stat.size });
    }
  }
  return files;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function deploy(opts) {
  const token = getToken();
  if (!token) {
    console.error(chalk.red('Not logged in. Run `quick login` first.'));
    process.exit(1);
  }

  // Determine slug
  let slug = opts.slug;
  if (!slug) {
    const dirName = path.basename(process.cwd()).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '');
    const readline = await import('node:readline');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    slug = await new Promise(resolve => {
      rl.question(`Slug [${chalk.cyan(dirName)}]: `, (answer) => {
        resolve(answer.trim() || dirName);
      });
    });
    rl.close();
  }

  // Scan files
  const spinner = ora('Scanning files...').start();
  const files = scanFiles(process.cwd());
  const totalSize = files.reduce((sum, f) => sum + f.size, 0);

  if (files.length === 0) {
    spinner.fail('No deployable files found in current directory');
    process.exit(1);
  }

  if (files.length > MAX_FILE_COUNT) {
    spinner.fail(`Too many files (${files.length}, max ${MAX_FILE_COUNT})`);
    process.exit(1);
  }

  if (totalSize > MAX_TOTAL_SIZE) {
    spinner.fail(`Total size too large (${formatBytes(totalSize)}, max 50MB)`);
    process.exit(1);
  }

  spinner.stop();

  const hasIndex = files.some(f => f.relativePath === 'index.html');
  if (!hasIndex) {
    console.log(chalk.yellow('Warning: No index.html found in root directory'));
  }

  // Show summary
  const url = `https://${slug}.quick.papergiant.studio`;
  console.log('');
  console.log(`  ${chalk.bold('Slug:')}    ${chalk.cyan(slug)}`);
  console.log(`  ${chalk.bold('URL:')}     ${chalk.cyan(url)}`);
  console.log(`  ${chalk.bold('Files:')}   ${files.length}`);
  console.log(`  ${chalk.bold('Size:')}    ${formatBytes(totalSize)}`);
  console.log('');

  // Confirm
  if (!opts.yes) {
    const readline = await import('node:readline');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise(resolve => {
      rl.question('Deploy? (Y/n) ', resolve);
    });
    rl.close();
    if (answer.toLowerCase() === 'n') {
      console.log('Cancelled.');
      return;
    }
  }

  // Upload
  const uploadSpinner = ora('Deploying...').start();
  try {
    const formData = new FormData();
    formData.append('slug', slug);
    if (opts.title) formData.append('title', opts.title);
    if (opts.description) formData.append('description', opts.description);
    if (opts.public) formData.append('is_public', 'true');

    for (const file of files) {
      formData.append('files', fs.createReadStream(file.fullPath), {
        filename: file.relativePath,
        contentType: 'application/octet-stream'
      });
    }

    const res = await fetch(`${getApiBase()}/api/apps`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        ...formData.getHeaders()
      },
      body: formData
    });

    const result = await res.json();
    if (!res.ok) throw new Error(result.error);

    uploadSpinner.succeed('Deployed!');
    console.log(`\n  ${chalk.cyan(url)}`);
    console.log(`  ${chalk.dim(`Version ${result.version} · ${files.length} files · ${formatBytes(totalSize)}`)}\n`);
  } catch (err) {
    uploadSpinner.fail(err.message);
    process.exit(1);
  }
}
