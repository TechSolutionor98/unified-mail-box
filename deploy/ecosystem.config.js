// PM2 processes for the live VPS deploy.
// Run from the repo root:  pm2 startOrReload deploy/ecosystem.config.js --update-env
// Then:                    pm2 save && pm2 startup
//
// - unified-mail-backend  : Express API on :7070 (built output: backend/dist/server.js)
//   (port 5000 is already used by another project on this VPS, so the backend runs on 7070)
// - unified-mail-frontend : Next.js on :3000 (serves all 3 subdomains; middleware routes by host)
// No separate worker process: the email queue runs embedded in the backend
// (BullMQ with Redis when available, in-memory fallback otherwise).

module.exports = {
  apps: [
    {
      name: 'unified-mail-backend',
      cwd: './backend',
      script: 'dist/server.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 7070
      }
    },
    {
      name: 'unified-mail-frontend',
      cwd: './frontend',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        // Where the backend runs (same VPS by default).
        BACKEND_URL: 'http://localhost:7070'
      }
    }
  ]
};
