#!/usr/bin/env node
// cli/bin/quick.js
import { Command } from 'commander';
import { login } from '../lib/auth.js';
import { deploy } from '../lib/deploy.js';
import { list, open, down, whoami, paste } from '../lib/api.js';

const program = new Command();

program
  .name('quick')
  .description('Deploy static apps to quick.papergiant.studio')
  .version('0.1.0');

program
  .command('login')
  .description('Authenticate with your Paper Giant account')
  .action(login);

program
  .command('deploy')
  .description('Deploy current directory')
  .option('--slug <slug>', 'App slug')
  .option('--title <title>', 'App title')
  .option('--description <desc>', 'App description')
  .option('--public', 'Make app publicly accessible')
  .option('--yes', 'Skip confirmation')
  .action(deploy);

program
  .command('paste')
  .description('Deploy HTML from stdin')
  .option('--slug <slug>', 'App slug (required)')
  .action(paste);

program
  .command('list')
  .description('List deployed apps')
  .option('--mine', 'Only show my apps')
  .action(list);

program
  .command('open <slug>')
  .description('Open an app in the browser')
  .action(open);

program
  .command('down <slug>')
  .description('Take down an app')
  .action(down);

program
  .command('whoami')
  .description('Show current authenticated user')
  .action(whoami);

program.parse();
