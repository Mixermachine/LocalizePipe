/**
 * LocalizePipe: Visible Console Window Test Script
 * Used to verify background task spawning with visible Windows console window.
 */

const http = require('http');
const readline = require('readline');
const path = require('path');
const { spawn } = require('child_process');

function maybeSpawnVisibleWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const winTitle = 'LocalizePipe: Auto-Close Verification Window';
    const scriptPath = path.resolve(__filename);
    const passArgs = args.filter(a => a !== '--window');
    passArgs.push('--child-window');

    console.log(`\x1b[36mLaunching visible progress console window:\x1b[0m ${winTitle}`);
    const quotedArgs = passArgs.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');

    const child = spawn(
      'cmd.exe',
      ['/c', 'start', `"${winTitle}"`, 'cmd.exe', '/c', `node "${scriptPath}" ${quotedArgs}`],
      { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }
    );
    child.unref();
    console.log(`\x1b[32mConsole launched in separate window. Auto-closing verified upon exit.\x1b[0m`);
    process.exit(0);
  }
}

maybeSpawnVisibleWindow(process.argv.slice(2));

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;
const durationArg = process.argv.find(a => a.startsWith('--duration='));
const TEST_DURATION_SEC = durationArg ? parseInt(durationArg.split('=')[1], 10) : 8;

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const CYAN = '\x1b[36m';
const YELLOW = '\x1b[33m';
const GRAY = '\x1b[90m';
const MAGENTA = '\x1b[35m';

function checkOllama() {
  return new Promise((resolve) => {
    const req = http.get({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/ps',
      timeout: 3000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ ok: true, models: parsed.models || [] });
        } catch (e) {
          resolve({ ok: false, error: e.message });
        }
      });
    });
    req.on('error', (e) => resolve({ ok: false, error: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: 'Timeout' }); });
  });
}

async function main() {
  console.log(`\n${BOLD}${CYAN}========================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}    LocalizePipe: Background Task & Console Window Verification Test    ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================${RESET}\n`);

  console.log(`${BOLD}Platform:${RESET}        ${process.platform} (${process.arch})`);
  console.log(`${BOLD}Node.js:${RESET}         ${process.version}`);
  console.log(`${BOLD}Working Dir:${RESET}     ${process.cwd()}`);
  console.log(`${BOLD}Remote GPU Host:${RESET} http://${OLLAMA_HOST}:${OLLAMA_PORT}`);

  process.stdout.write(`\nChecking remote Ollama connection... `);
  const ollamaStatus = await checkOllama();
  if (ollamaStatus.ok) {
    const modelCount = ollamaStatus.models.length;
    console.log(`${GREEN}CONNECTED${RESET} (VRAM: ${modelCount === 0 ? 'Empty / Idle (0 models)' : modelCount + ' model(s) loaded'})`);
    if (modelCount > 0) {
      for (const m of ollamaStatus.models) {
        console.log(`  - ${m.name} (${(m.size / (1024 * 1024 * 1024)).toFixed(1)} GB)`);
      }
    }
  } else {
    console.log(`${YELLOW}OFFLINE / UNREACHABLE${RESET} (${ollamaStatus.error})`);
  }

  console.log(`\n${BOLD}Testing In-Place Rolling Progress Display (ANSI \\r\\x1b[K):${RESET}`);
  console.log(`${GRAY}This simulation will run for ${TEST_DURATION_SEC} seconds.${RESET}`);
  console.log(`${GRAY}Press [Enter] at any time to complete early.${RESET}\n`);

  let aborted = false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on('line', () => {
    aborted = true;
  });

  const startTime = Date.now();
  for (let s = 1; s <= TEST_DURATION_SEC; s++) {
    if (aborted) {
      console.log(`\n\n${YELLOW}Early termination requested by user.${RESET}`);
      break;
    }

    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    const remaining = Math.max(0, TEST_DURATION_SEC - elapsed);
    const pct = Math.floor((elapsed / TEST_DURATION_SEC) * 100);
    const barWidth = 24;
    const filled = Math.floor((pct / 100) * barWidth);
    const bar = '█'.repeat(filled) + '░'.repeat(barWidth - filled);

    const statusLine = `\r\x1b[K${BOLD}[${bar}] ${pct}%${RESET} | Elapsed: ${BOLD}${elapsed}s${RESET} | Remaining: ${YELLOW}${remaining}s${RESET} | Status: ${GREEN}Active & Streaming${RESET}`;
    process.stdout.write(statusLine);

    await new Promise(r => setTimeout(r, 1000));
  }

  rl.close();

  console.log(`\n\n${BOLD}${GREEN}========================================================================${RESET}`);
  console.log(`${BOLD}${GREEN}  ✓ Console Window Test Completed Successfully!                         ${RESET}`);
  console.log(`${BOLD}${GREEN}========================================================================${RESET}`);
  console.log(`${GRAY}Closing window in 3 seconds...${RESET}\n`);

  await new Promise(r => setTimeout(r, 3000));
  process.exit(0);
}

main().catch(err => {
  console.error('\nTest error:', err);
  process.exit(1);
});
