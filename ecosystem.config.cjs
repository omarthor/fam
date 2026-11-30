// PM2 process for fam only. Started and saved by the `fam` Linux user.
// Assumes Next.js (`next start`); adjust `script`/`args` if the framework changes.
module.exports = {
  apps: [
    {
      name: 'fam',
      cwd: '/home/fam/fam',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -H 127.0.0.1 -p 3003',
      node_args: '--disable-warning=ExperimentalWarning', // node:sqlite warns on load in Node 24
      exec_mode: 'fork',
      instances: 1,
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '3003',
      },
      max_memory_restart: '400M',
      min_uptime: '30s',
      max_restarts: 10,
      exp_backoff_restart_delay: 2000,
      kill_timeout: 5000,
      out_file: '/home/fam/logs/fam-out.log',
      error_file: '/home/fam/logs/fam-error.log',
      time: true,
    },
  ],
};
