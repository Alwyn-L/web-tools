import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { loadEnvFile, parseEnvContent } from './config.js'

test('parseEnvContent 支持注释、引号、export 与行尾注释', () => {
  const parsed = parseEnvContent(`
    # 这是注释
    A=1
    export B="hello world"
    C='x=y # 引号内不当注释'
    D=value # 行尾注释
    E=
    INVALID LINE
    1BAD=2
  `)
  assert.deepEqual(parsed, {
    A: '1',
    B: 'hello world',
    C: 'x=y # 引号内不当注释',
    D: 'value',
    E: ''
  })
})

test('loadEnvFile 注入未设置变量、保留已有非空变量、缺失文件安全返回', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wechat-agent-env-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const envFile = path.join(dir, '.env')
  await fs.writeFile(
    envFile,
    ['FOO=from-file', 'BAR=bar', 'EMPTY=fill-empty', 'KEEP=should-not-override'].join('\n'),
    'utf8'
  )
  const targetEnv = { FOO: 'from-shell', KEEP: '' }
  const result = loadEnvFile(envFile, targetEnv)
  assert.equal(result.loaded, true)
  assert.equal(result.count, 3)
  assert.equal(targetEnv.FOO, 'from-shell')
  assert.equal(targetEnv.KEEP, 'should-not-override')
  assert.equal(targetEnv.BAR, 'bar')
  assert.equal(targetEnv.EMPTY, 'fill-empty')

  const missing = loadEnvFile(path.join(dir, 'missing.env'), {})
  assert.deepEqual(missing, { loaded: false, count: 0 })
})
