const path = require('path');
const { spawn } = require('child_process');
const { loadEnvConfig } = require('@next/env');

loadEnvConfig(path.resolve(__dirname, '../../..'));

const nextCli = require.resolve('next/dist/bin/next', {
  paths: [path.resolve(__dirname, '..')],
});
const child = spawn(process.execPath, [nextCli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
});

child.on('error', (error) => {
  console.error('Next.js эхлүүлж чадсангүй:', error);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
