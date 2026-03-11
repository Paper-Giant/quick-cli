// cli/lib/auth.js
import crypto from 'node:crypto';
import open from 'open';
import ora from 'ora';
import chalk from 'chalk';
import fetch from 'node-fetch';
import { getApiBase, saveConfig, getConfig } from './config.js';

export async function login() {
  const apiBase = getApiBase();
  const deviceCode = crypto.randomUUID();

  console.log(chalk.bold('\nQuick CLI Login\n'));
  console.log('Opening your browser to authenticate...\n');

  const authUrl = `${apiBase}/auth/cli?device_code=${deviceCode}`;
  await open(authUrl);

  console.log(`If the browser didn't open, visit:\n${chalk.cyan(authUrl)}\n`);

  const spinner = ora('Waiting for authorization...').start();

  // Poll for completion
  const pollUrl = `${apiBase}/auth/cli/poll?code=${deviceCode}`;
  let attempts = 0;
  const maxAttempts = 150; // 5 minutes at 2s intervals

  while (attempts < maxAttempts) {
    await new Promise(r => setTimeout(r, 2000));
    attempts++;

    try {
      const res = await fetch(pollUrl);
      const data = await res.json();

      if (data.status === 'authorized') {
        spinner.succeed('Authenticated!');
        saveConfig({
          ...getConfig(),
          token: data.token,
          email: data.email,
          name: data.name
        });
        console.log(`\nLogged in as ${chalk.bold(data.name)} (${data.email})`);
        console.log(`Token saved to ${chalk.dim('~/.quick/config.json')}\n`);
        return;
      }
    } catch {
      // Network error, keep polling
    }
  }

  spinner.fail('Authorization timed out');
  process.exit(1);
}
