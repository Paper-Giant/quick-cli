// cli/lib/api.js
import chalk from 'chalk';
import ora from 'ora';
import open from 'open';
import fetch from 'node-fetch';
import FormData from 'form-data';
import { getToken, getApiBase, getConfig } from './config.js';

function requireAuth() {
  const token = getToken();
  if (!token) {
    console.error(chalk.red('Not logged in. Run `quick login` first.'));
    process.exit(1);
  }
  return token;
}

async function apiGet(path) {
  const token = requireAuth();
  const res = await fetch(`${getApiBase()}${path}`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return res.json();
}

async function apiDelete(path) {
  const token = requireAuth();
  const res = await fetch(`${getApiBase()}${path}`, {
    method: 'DELETE',
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function list(opts) {
  const spinner = ora('Loading apps...').start();
  try {
    const query = opts.mine ? `?author=${getConfig().email}` : '';
    const data = await apiGet(`/api/apps${query}`);
    spinner.stop();

    if (data.apps.length === 0) {
      console.log(chalk.dim('No apps found.'));
      return;
    }

    console.log('');
    for (const app of data.apps) {
      console.log(`  ${chalk.cyan(app.slug)} ${chalk.dim('—')} ${app.title || app.slug}`);
      console.log(`  ${chalk.dim(`${app.author_name} · ${app.file_count} files`)}`);
      console.log('');
    }
  } catch (err) {
    spinner.fail(err.message);
  }
}

export async function open_(slug) {
  const url = `https://${slug}.quick.papergiant.studio`;
  console.log(`Opening ${chalk.cyan(url)}...`);
  await open(url);
}
// Re-export with the right name
export { open_ as open };

export async function down(slug) {
  const readline = await import('node:readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const answer = await new Promise(resolve => {
    rl.question(chalk.red(`Delete ${slug}? This cannot be undone. (y/N) `), resolve);
  });
  rl.close();

  if (answer.toLowerCase() !== 'y') {
    console.log('Cancelled.');
    return;
  }

  const spinner = ora('Deleting...').start();
  try {
    await apiDelete(`/api/apps/${slug}`);
    spinner.succeed(`${slug} deleted.`);
  } catch (err) {
    spinner.fail(err.message);
  }
}

export async function whoami() {
  const config = getConfig();
  if (!config.token) {
    console.log(chalk.dim('Not logged in. Run `quick login` first.'));
    return;
  }
  try {
    const user = await apiGet('/auth/me');
    console.log(`${chalk.bold(user.name)} (${user.email})`);
  } catch {
    console.log(`${chalk.bold(config.name || 'Unknown')} (${config.email || 'Unknown'})`);
    console.log(chalk.dim('(cached — could not verify with server)'));
  }
}

export async function paste(opts) {
  const token = requireAuth();
  if (!opts.slug) {
    console.error(chalk.red('--slug is required for paste mode'));
    process.exit(1);
  }

  const spinner = ora('Reading stdin...').start();
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  let content = Buffer.concat(chunks).toString('utf8');

  if (!content.trim()) {
    spinner.fail('No input received');
    process.exit(1);
  }

  // Wrap fragments in HTML shell
  const isComplete = /^\s*<!DOCTYPE/i.test(content) || /^\s*<html/i.test(content);
  if (!isComplete) {
    content = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${opts.slug}</title>
</head>
<body>
${content}
</body>
</html>`;
  }

  spinner.text = 'Deploying...';

  try {
    const formData = new FormData();
    formData.append('slug', opts.slug);
    formData.append('files', Buffer.from(content), { filename: 'index.html', contentType: 'text/html' });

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

    spinner.succeed('Deployed!');
    const url = `https://${opts.slug}.quick.papergiant.studio`;
    console.log(`\n  ${chalk.cyan(url)}\n`);
    console.log(`  Version ${result.version}`);
  } catch (err) {
    spinner.fail(err.message);
    process.exit(1);
  }
}
