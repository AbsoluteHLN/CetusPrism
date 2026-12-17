#!/usr/bin/env node
/** Prepare pinned official ZCode workspaces outside the CetusPrism checkout. */

import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const revision = '82a618d43999f50b22115cfba5d602ec2c6b9e8b'
const packages = ['core', 'contracts', 'dynamic-workflow', 'session-control', 'shared', 'shared-types', 'model-option-map', 'zcode-cua']
const cacheRoot = process.env.CETUS_ZCODE_CACHE_ROOT
  ?? join(homedir(), 'dependency-cache', 'cetusprism', 'zcode-core', revision)
const dependencyRoot = process.env.CETUS_DEPENDENCY_ROOT ?? join(homedir(), 'dependency-cache')
const proxy = process.env.CETUS_GITHUB_PROXY ?? process.env.HTTPS_PROXY
const sourceRoot = mkdtempSync(join(tmpdir(), 'cetus-zcode-'))
const { parseConfigFileTextToJson } = createRequire(join(repoRoot, 'package.json'))('typescript')

if (process.argv.includes('--help')) {
  console.log('Usage: node scripts/prepare-zcode-runtime.mjs\nPrepares the pinned official ZCode runtime outside the checkout.')
  console.log('Environment: CETUS_ZCODE_CACHE_ROOT, CETUS_DEPENDENCY_ROOT, CETUS_GITHUB_PROXY')
  rmSync(sourceRoot, { recursive: true, force: true })
  process.exit(0)
}

/** Run one git command against the official repository. */
function git(...args) {
  return execFileSync('git', [
    ...proxy === undefined ? [] : ['-c', `http.proxy=${proxy}`], '-c', 'http.version=HTTP/1.1', ...args,
  ], {
    cwd: sourceRoot, stdio: 'inherit', timeout: 300_000,
  })
}

/** Rewrite one JSON package manifest with stable formatting. */
function writeManifest(path, manifest) {
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
}

/** Read a TypeScript configuration, including upstream JSON comments. */
function readConfig(path) {
  const result = parseConfigFileTextToJson(path, readFileSync(path, 'utf8'))
  if (result.error !== undefined) throw new Error(`prepare-zcode-runtime: invalid ${path}`)
  return result.config
}

try {
  git('init')
  git('remote', 'add', 'origin', 'https://github.com/zai-org/ZCode.git')
  git('fetch', '--depth=1', 'origin', revision)
  git('checkout', '--detach', revision)
  const upstreamRoot = join(sourceRoot, 'apps', 'zcode-cli', 'packages')
  for (const name of packages) {
    const source = name === 'model-option-map' || name === 'session-control' || name === 'shared' || name === 'zcode-cua'
      ? join(sourceRoot, 'packages', name)
      : join(upstreamRoot, name)
    if (!existsSync(join(source, 'package.json'))) throw new Error(`prepare-zcode-runtime: missing upstream package ${name}`)
  }
  if (existsSync(cacheRoot) && readdirSync(cacheRoot).length > 0) {
    throw new Error(`prepare-zcode-runtime: cache already exists and is not empty: ${cacheRoot}`)
  }
  mkdirSync(cacheRoot, { recursive: true })
  for (const name of packages) {
    const target = join(cacheRoot, name)
    const source = name === 'model-option-map' || name === 'session-control' || name === 'shared' || name === 'zcode-cua'
      ? join(sourceRoot, 'packages', name)
      : join(upstreamRoot, name)
    cpSync(source, target, { recursive: true })
    rmSync(join(target, 'node_modules'), { recursive: true, force: true })
  }
  cpSync(join(sourceRoot, 'tsconfig.base.json'), join(cacheRoot, 'tsconfig.base.json'))
  const workflowScripts = join(sourceRoot, 'apps/zcode-cli/packages/dynamic-workflow/scripts')
  if (existsSync(workflowScripts)) {
    cpSync(workflowScripts, join(cacheRoot, 'dynamic-workflow', 'scripts'), { recursive: true })
  }
  writeFileSync(join(cacheRoot, 'tsconfig.base.json'), `${JSON.stringify({
    compilerOptions: {
      target: 'ES2024', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true,
      declaration: true,
      skipLibCheck: true, esModuleInterop: true, forceConsistentCasingInFileNames: true,
      noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true, types: ['node'],
    },
  }, null, 2)}\n`)
  const read = name => JSON.parse(readFileSync(join(cacheRoot, name, 'package.json'), 'utf8'))
  for (const name of packages) {
    const manifest = read(name)
    if (manifest.dependencies) {
      for (const [dependency, specifier] of Object.entries(manifest.dependencies)) {
        if (specifier.startsWith('workspace:')) manifest.dependencies[dependency] = `file:../${dependency.replace(/^@zcode\//u, '')}`
      }
    }
    if (name === 'shared') {
      manifest.imports = { '#src/*': './dist/*' }
      manifest.exports = Object.fromEntries(Object.entries(manifest.exports).map(([key, value]) => [
        key, typeof value === 'string' ? value.replace(/^\.\/src\//u, './dist/').replace(/\.ts$/u, '.js') : value,
      ]))
    }
    if (name === 'session-control') {
      manifest.imports = { '#session-control/*': './dist/*.js' }
      manifest.exports = {
        './contracts': './dist/contract.js', './cli': './dist/application/cli/index.js',
        './app': './dist/application/app/index.js', './testing': './dist/testing/index.js',
      }
    }
    writeManifest(join(cacheRoot, name, 'package.json'), manifest)
  }
  const core = read('core')
  core.main = './dist/index.js'
  core.types = './dist/index.d.ts'
  core.exports = { '.': { types: './dist/index.d.ts', import: './dist/index.js' } }
  writeManifest(join(cacheRoot, 'core', 'package.json'), core)
  for (const name of ['contracts', 'dynamic-workflow', 'shared-types']) {
    const manifest = read(name)
    manifest.main = './dist/index.js'
    manifest.types = './dist/index.d.ts'
    if (manifest.exports === undefined || typeof manifest.exports === 'string') {
      manifest.exports = { '.': { types: './dist/index.d.ts', import: './dist/index.js' } }
    }
    writeManifest(join(cacheRoot, name, 'package.json'), manifest)
  }
  for (const name of ['core', 'contracts', 'dynamic-workflow', 'shared-types']) {
    const configPath = join(cacheRoot, name, 'tsconfig.json')
    const config = readConfig(configPath)
    config.compilerOptions.outDir = './dist'
    writeManifest(configPath, config)
  }
  const sharedConfigPath = join(cacheRoot, 'shared', 'tsconfig.json')
  const sharedConfig = readConfig(sharedConfigPath)
  sharedConfig.compilerOptions.outDir = './dist'
  sharedConfig.compilerOptions.declaration = true
  sharedConfig.compilerOptions.exactOptionalPropertyTypes = false
  sharedConfig.exclude = ['node_modules', 'dist', 'src/**/*.test.ts']
  writeManifest(sharedConfigPath, sharedConfig)
  for (const name of ['shared', 'model-option-map']) {
    const configPath = join(cacheRoot, name, 'tsconfig.json')
    const config = readConfig(configPath)
    config.extends = '../tsconfig.base.json'
    if (config.compilerOptions.lib !== undefined) {
      config.compilerOptions.lib = config.compilerOptions.lib.map(library => library === 'ES2025' ? 'ESNext' : library)
    }
    writeManifest(configPath, config)
  }
  const sessionControlConfigPath = join(cacheRoot, 'session-control', 'tsconfig.build.json')
  const sessionControlConfig = readConfig(sessionControlConfigPath)
  sessionControlConfig.compilerOptions.declaration = true
  writeManifest(sessionControlConfigPath, sessionControlConfig)
  const optionMap = join(cacheRoot, 'model-option-map')
  const optionManifest = read('model-option-map')
  optionManifest.name = '@zcode/model-option-map'
  optionManifest.main = './dist/index.js'
  optionManifest.exports = { '.': './dist/index.js' }
  writeManifest(join(optionMap, 'package.json'), optionManifest)
  writeManifest(join(cacheRoot, 'package.json'), {
    name: 'cetusprism-zcode-runtime-cache', private: true, type: 'module',
    dependencies: {
      typescript: '^5.9.0', '@types/node': '^24.0.0',
    },
  })
  writeFileSync(join(cacheRoot, 'pnpm-workspace.yaml'), `packages:\n${packages.map(name => `  - ${name}`).join('\n')}\n`)
  execFileSync(process.execPath, [join(repoRoot, 'node_modules/pnpm/bin/pnpm.cjs'), 'install', '--ignore-scripts'], {
    cwd: cacheRoot, stdio: 'inherit',
    env: { ...process.env,
      ...proxy === undefined ? {} : {
        HTTPS_PROXY: proxy, HTTP_PROXY: proxy,
        npm_config_https_proxy: proxy, npm_config_http_proxy: proxy,
      },
      npm_config_store_dir: join(dependencyRoot, 'pnpm', 'store'),
      npm_config_virtual_store_dir: join(dependencyRoot, 'pnpm', 'virtual'),
      npm_config_node_linker: 'hoisted' },
  })
  for (const name of ['shared-types', 'model-option-map', 'session-control', 'shared', 'contracts', 'dynamic-workflow']) {
    const config = name === 'session-control' ? 'tsconfig.build.json' : 'tsconfig.json'
    if (name === 'dynamic-workflow' && existsSync(join(cacheRoot, name, 'scripts', 'generate-libs.mjs'))) {
      execFileSync(process.execPath, ['scripts/generate-libs.mjs'], { cwd: join(cacheRoot, name), stdio: 'inherit' })
    }
    execFileSync(process.execPath, [join(cacheRoot, 'node_modules/typescript/bin/tsc'), '-p', config, '--incremental', 'false', '--composite', 'false'], {
      cwd: join(cacheRoot, name), stdio: 'inherit',
    })
    console.log(`prepare-zcode-runtime: compiled ${name}; declarations=${existsSync(join(cacheRoot, name, 'dist', 'index.d.ts'))}`)
    if (name === 'model-option-map' && !existsSync(join(cacheRoot, name, 'dist', 'index.d.ts'))) {
      throw new Error('prepare-zcode-runtime: model-option-map did not emit declarations')
    }
    if (name === 'session-control' && !existsSync(join(cacheRoot, name, 'dist', 'contract.d.ts'))) {
      throw new Error('prepare-zcode-runtime: session-control did not emit declarations')
    }
    if (name === 'shared' && !existsSync(join(cacheRoot, name, 'dist', 'index.d.ts'))) {
      throw new Error('prepare-zcode-runtime: shared did not emit declarations')
    }
  }
  const coreConfig = readConfig(join(cacheRoot, 'core', 'tsconfig.json'))
  coreConfig.compilerOptions.outDir = './dist'
  writeManifest(join(cacheRoot, 'core', 'tsconfig.json'), coreConfig)
  const coreIndex = join(cacheRoot, 'core', 'src', 'index.ts')
  const originalIndex = readFileSync(coreIndex, 'utf8')
  const typeExport = 'export type { ToolExecutor } from "./tool/executor.js";'
  const index = originalIndex
    .replace('export { createToolExecutor, ToolExecutor, ToolExecutorImpl } from "./tool/executor.js";',
      'export { createToolExecutor, ToolExecutorImpl } from "./tool/executor.js";\nexport type { ToolExecutor } from "./tool/executor.js";')
  if (index === originalIndex && !index.includes(typeExport)) throw new Error('prepare-zcode-runtime: cannot add the ToolExecutor type export')
  writeFileSync(coreIndex, index)
  execFileSync(process.execPath, [join(cacheRoot, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json', '--incremental', 'false', '--composite', 'false'], {
    cwd: join(cacheRoot, 'core'), stdio: 'inherit',
  })
  console.log(`prepare-zcode-runtime: compiled core; sharedDeclarations=${existsSync(join(cacheRoot, 'shared', 'dist', 'index.d.ts'))}`)
  for (const [name, entry] of [['shared', 'index.d.ts'], ['dynamic-workflow', 'index.d.ts'], ['core', 'index.d.ts']]) {
    if (!existsSync(join(cacheRoot, name, 'dist', entry))) {
      throw new Error(`prepare-zcode-runtime: ${name} did not emit declarations`)
    }
  }
  const junction = join(repoRoot, 'vendor', 'zcode')
  mkdirSync(dirname(junction), { recursive: true })
  if (!existsSync(junction)) symlinkSync(cacheRoot, junction, process.platform === 'win32' ? 'junction' : 'dir')
  chmodSync(fileURLToPath(import.meta.url), 0o755)
  console.log(`prepare-zcode-runtime: ${revision} ready at ${cacheRoot}`)
} finally {
  rmSync(sourceRoot, { recursive: true, force: true })
}
