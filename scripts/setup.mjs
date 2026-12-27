#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import * as readline from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'

const LOCAL_CONFIG_PATH = path.join(process.cwd(), 'mission-control.config.json')
const GLOBAL_CONFIG_DIR = path.join(os.homedir(), '.config', 'mission-control')
const GLOBAL_CONFIG_PATH = path.join(GLOBAL_CONFIG_DIR, 'config.json')

function commandExists(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function loadExisting() {
  for (const p of [LOCAL_CONFIG_PATH, GLOBAL_CONFIG_PATH]) {
    try {
      if (fs.existsSync(p)) {
        return JSON.parse(fs.readFileSync(p, 'utf8'))
      }
    } catch {
      // Ignore malformed file
    }
  }
  return {}
}

function parseBool(answer, defaultVal) {
  const norm = answer.trim().toLowerCase()
  if (!norm) return defaultVal
  if (['y', 'yes', 't', 'tak', '1', 'true'].includes(norm)) return true
  if (['n', 'no', 'nie', '0', 'false'].includes(norm)) return false
  return defaultVal
}

async function main() {
  const existing = loadExisting()
  const detected = {
    agy: commandExists('agy'),
    claude: commandExists('claude'),
    codex: commandExists('codex'),
    ollama: commandExists('ollama')
  }

  console.log(`
\x1b[32m  __  __ ___ ____ ____ ___ ___  _   _    ____ ___  _   _ _____ ____   ___  _
 |  \\/  |_ _/ ___/ ___|_ _/ _ \\| \\ | |  / ___/ _ \\| \\ | |_   _|  _ \\ / _ \\| |
 | |\\/| || |\\___ \\___ \\| | | | |  \\| | | |  | | | |  \\| | | | | |_) | | | | |
 | |  | || | ___) |__) | | |_| | |\\  | | |__| |_| | |\\  | | | |  _ <| |_| | |___
 |_|  |_|___|____/____/___\\___/|_| \\_|  \\____\\___/|_| \\_| |_| |_| \\_\\\\___/|_____|\x1b[0m
\x1b[2m                     Multi-Agent Terminal Command Center\x1b[0m
`)
  console.log('Detected tools:')
  console.log(`  agy:    ${detected.agy ? 'found' : 'not found'}`)
  console.log(`  claude: ${detected.claude ? 'found' : 'not found'}`)
  console.log(`  codex:  ${detected.codex ? 'found' : 'not found'}`)
  console.log(`  ollama: ${detected.ollama ? 'found' : 'not found'}`)
  console.log('')

  const rl = readline.createInterface({ input, output })
  try {
    const defaultLang = existing.language === 'pl' ? 'pl' : 'en'
    const langAns = (
      await rl.question(`Default language (en/pl) [${defaultLang}]: `)
    )
      .trim()
      .toLowerCase()
    const language = langAns === 'pl' ? 'pl' : langAns === 'en' ? 'en' : defaultLang

    const defaultProjects = existing.projectsDir || '~/Documents/Projects'
    const projectsDir =
      (await rl.question(`Projects directory [${defaultProjects}]: `)).trim() || defaultProjects

    const defaultVault = existing.obsidianVaultDir || ''
    const obsidianVaultDir =
      (
        await rl.question(
          `Obsidian vault directory (optional, leave empty to disable) [${defaultVault || 'none'}]: `
        )
      ).trim() || defaultVault

    const defaultOllama = existing.ollamaHost || 'http://127.0.0.1:11434'
    const ollamaHost =
      (await rl.question(`Ollama host URL [${defaultOllama}]: `)).trim() || defaultOllama

    const defaultAgy = existing.aiClis?.agy ?? detected.agy
    const agyAns = await rl.question(`Enable agy CLI? [${defaultAgy ? 'Y/n' : 'y/N'}]: `)

    const defaultClaude = existing.aiClis?.claude ?? detected.claude
    const claudeAns = await rl.question(`Enable claude CLI? [${defaultClaude ? 'Y/n' : 'y/N'}]: `)

    const defaultCodex = existing.aiClis?.codex ?? detected.codex
    const codexAns = await rl.question(`Enable codex CLI? [${defaultCodex ? 'Y/n' : 'y/N'}]: `)

    const defaultPreferOllama = existing.summary?.preferLocalOllama ?? detected.ollama
    const preferOllamaAns = await rl.question(
      `Prefer local Ollama for resume summaries? [${defaultPreferOllama ? 'Y/n' : 'y/N'}]: `
    )

    const defaultTimeout = existing.summary?.timeoutMs ?? 12000
    const timeoutRaw = (
      await rl.question(`Resume summary timeout in ms [${defaultTimeout}]: `)
    ).trim()
    const timeoutMs = Number.isFinite(Number(timeoutRaw)) && Number(timeoutRaw) >= 3000
      ? Number(timeoutRaw)
      : defaultTimeout

    const config = {
      language,
      projectsDir,
      obsidianVaultDir,
      ollamaHost,
      aiClis: {
        agy: parseBool(agyAns, defaultAgy),
        claude: parseBool(claudeAns, defaultClaude),
        codex: parseBool(codexAns, defaultCodex)
      },
      summary: {
        preferLocalOllama: parseBool(preferOllamaAns, defaultPreferOllama),
        timeoutMs
      }
    }

    const serialized = `${JSON.stringify(config, null, 2)}\n`
    fs.writeFileSync(LOCAL_CONFIG_PATH, serialized, 'utf8')
    fs.mkdirSync(GLOBAL_CONFIG_DIR, { recursive: true })
    fs.writeFileSync(GLOBAL_CONFIG_PATH, serialized, 'utf8')

    console.log('\nSaved configuration to:')
    console.log(`  - ${LOCAL_CONFIG_PATH} (gitignored)`)
    console.log(`  - ${GLOBAL_CONFIG_PATH} (used by the packaged .app)`)
    const installHint = process.platform === 'darwin' ? 'pnpm install:mac' : 'pnpm dist:linux'
    console.log(`\nNext step: pnpm dev   or   ${installHint}\n`)
  } finally {
    rl.close()
  }
}

main().catch((err) => {
  console.error('Setup failed:', err)
  process.exit(1)
})
