const { readdirSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const integration = process.argv[2] === 'integration';
if (integration && !process.env.TEST_DATABASE_URL) {
  console.error('Set TEST_DATABASE_URL to a separate MySQL test database before running integration tests.');
  process.exit(1);
}

function collect(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? collect(file) : file.endsWith('.test.ts') ? [file] : [];
  });
}

const sourceRoot = path.resolve(__dirname, '../src');
const files = collect(sourceRoot).filter((file) => {
  const unit = file.endsWith('.unit.test.ts') || file.includes(`${path.sep}crypto${path.sep}`) ||
    file.endsWith('hostinger-mail.client.test.ts');
  return integration ? !unit : unit;
}).map((file) => path.resolve(__dirname, '../dist', path.relative(sourceRoot, file).replace(/[.]ts$/, '.js')));

const args = ['--test', '--test-reporter', 'spec'];
if (integration) args.push('--require', path.join(__dirname, 'integration-setup.cjs'));
const result = spawnSync(process.execPath, [...args, ...files], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: integration ? process.env.TEST_DATABASE_URL : 'mysql://unit:unit@127.0.0.1:1/email_hub_unit',
    JWT_SECRET: 'unit-test-session-secret-with-at-least-32-characters',
    ENCRYPTION_KEY: '0123456789abcdef'.repeat(4),
    HOSTINGER_API_TOKEN: '',
    SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: ''
  }
});
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
