import { spawn } from 'node:child_process';

function run(cmd, args, label) {
  const child = spawn(cmd, args, { stdio: 'inherit', env: process.env });
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${label}] exited with code ${code}`);
    }
  });
  return child;
}

const tscBuild = spawn('pnpm', ['run', 'build:server'], { stdio: 'inherit' });
tscBuild.on('exit', (code) => {
  if (code !== 0) {
    process.exit(code ?? 1);
  }
  const server = run('node', ['dist-server/index.js'], 'server');
  const client = run('pnpm', ['exec', 'vite'], 'client');

  const cleanup = () => {
    server.kill('SIGTERM');
    client.kill('SIGTERM');
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
});
