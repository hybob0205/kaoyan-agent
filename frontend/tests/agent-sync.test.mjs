import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../public/agent-sync.js', import.meta.url), 'utf8')

function storage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    get length() { return values.size },
    key(index) { return [...values.keys()][index] ?? null },
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) { values.set(key, String(value)) },
    removeItem(key) { values.delete(key) },
  }
}

function response(status, data) {
  return { ok: status >= 200 && status < 300, status, async json() { return data } }
}

async function boot(initial, remote, writeStatus = 200) {
  const localStorage = storage({ 'kaoyan-agent-token-v1': 'token', ...initial })
  const writes = []
  const window = { HUB_USER_NAMESPACE: '1' }
  const notices = []
  const context = {
    window, localStorage, location: { pathname: '/study-hub/math.html' }, setTimeout,
    clearTimeout, document: { body: { append(item) { notices.push(item) } }, createElement() { return { style: {}, setAttribute() {}, remove() {} } } },
    fetch: async (url, options = {}) => {
      if (url === '/api/health') return response(200, { lan_mode: true })
      if (options.method === 'GET') return remote ? response(200, remote) : response(404, {})
      const payload = JSON.parse(options.body)
      writes.push(payload)
      if (writeStatus !== 200) return response(writeStatus, {})
      remote = { version: (remote?.version ?? 0) + 1, data: payload.data }
      return response(200, remote)
    },
  }
  vm.runInNewContext(source, context)
  await window.AGENT_SYNC_BOOT
  return { localStorage, writes, window, notices }
}

test('first computer launch migrates existing study records to its database', async () => {
  const key = 'math2-study-v1-agent-1'
  const result = await boot({ [key]: '{"records":{}}' }, null)
  assert.equal(result.writes.length, 1)
  assert.equal(result.writes[0].data[key], '{"records":{}}')
  assert.equal(JSON.parse(result.localStorage.getItem('agent-live-sync-study-hub-1')).dirty, false)
})

test('phone with no local cache pulls computer records', async () => {
  const key = 'math2-study-v1-agent-1'
  const result = await boot({}, { version: 3, data: { [key]: '{"records":{"a":1}}' } })
  assert.equal(result.localStorage.getItem(key), '{"records":{"a":1}}')
  assert.equal(result.writes.length, 0)
})

test('untracked old local records are never overwritten', async () => {
  const key = 'math2-study-v1-agent-1'
  const result = await boot({ [key]: 'old-local' }, { version: 3, data: { [key]: 'computer' } })
  assert.equal(result.localStorage.getItem(key), 'old-local')
  assert.equal(result.writes.length, 0)
})

test('dirty browser cache retries only against the matching computer version', async () => {
  const key = 'math2-study-v1-agent-1'
  const marker = 'agent-live-sync-study-hub-1'
  const result = await boot({ [key]: 'new-local', [marker]: JSON.stringify({ version: 3, dirty: true }) },
    { version: 3, data: { [key]: 'old-computer' } })
  assert.equal(result.writes.length, 1)
  assert.equal(result.writes[0].expected_version, 3)
  assert.equal(result.writes[0].data[key], 'new-local')
})

test('concurrent edit conflict leaves browser data intact and warns the user', async () => {
  const key = 'math2-study-v1-agent-1'
  const marker = 'agent-live-sync-study-hub-1'
  const result = await boot({ [key]: 'new-local', [marker]: JSON.stringify({ version: 3, dirty: true }) },
    { version: 3, data: { [key]: 'old-computer' } }, 409)
  assert.equal(result.localStorage.getItem(key), 'new-local')
  assert.equal(JSON.parse(result.localStorage.getItem(marker)).dirty, true)
  assert.match(result.notices[0].textContent, /尚未写入电脑/)
})

test('study-hub mistake import merges onto newer remote mistake-review without losing edits', async () => {
  const dbKey = 'shicuo-agent-1:shicuo-mistakes-v1'
  const syncKey = 'shicuo-agent-1:shicuo-hub-sync-v1'
  const localStorage = storage({
    'kaoyan-agent-token-v1': 'token',
    [dbKey]: JSON.stringify([{ id: 'new-local', hubSourceId: 'math2:q2', question: '新错题' }]),
    [syncKey]: JSON.stringify({ 'math2:q2': true }),
  })
  const stores = {
    'study-hub': null,
    'mistake-review': {
      version: 3,
      data: {
        [dbKey]: JSON.stringify([{ id: 'remote-1', hubSourceId: 'math2:q1', question: '旧错题', cause: '远端已编辑', mastery: 4 }]),
        [syncKey]: JSON.stringify({ 'math2:q1': true }),
      },
    },
  }
  const puts = []
  const notices = []
  const window = { HUB_USER_NAMESPACE: '1' }
  vm.runInNewContext(source, {
    window, localStorage, location: { pathname: '/study-hub/math.html' }, setTimeout, clearTimeout,
    document: { body: { append(item) { notices.push(item) } }, createElement() { return { style: {}, setAttribute() {}, remove() {} } } },
    fetch: async (url, options = {}) => {
      if (url === '/api/health') return response(200, { lan_mode: true })
      const appId = url.endsWith('/mistake-review') ? 'mistake-review' : 'study-hub'
      if ((options.method || 'GET') === 'GET') return stores[appId] ? response(200, stores[appId]) : response(404, {})
      const payload = JSON.parse(options.body)
      puts.push({ appId, payload })
      stores[appId] = { version: (stores[appId]?.version ?? 0) + 1, data: payload.data }
      return response(200, stores[appId])
    },
  })
  await window.AGENT_SYNC_BOOT
  await window.AGENT_SYNC_MISTAKES([{ id: 'new-local', hubSourceId: 'math2:q2', question: '新错题' }])

  assert.equal(puts.length, 1)
  assert.equal(puts[0].appId, 'mistake-review')
  assert.equal(puts[0].payload.expected_version, 3)
  const merged = JSON.parse(puts[0].payload.data[dbKey])
  assert.equal(merged.length, 2)
  assert.ok(merged.some((item) => item.hubSourceId === 'math2:q1' && item.cause === '远端已编辑' && item.mastery === 4))
  assert.ok(merged.some((item) => item.hubSourceId === 'math2:q2'))
  const marker = JSON.parse(localStorage.getItem('agent-live-sync-mistake-review-1'))
  assert.deepEqual(marker, { version: 4, dirty: false })
  assert.equal(notices.length, 0)
})

test('study-hub mistake sync marks dirty and warns when upload fails', async () => {
  const dbKey = 'shicuo-agent-1:shicuo-mistakes-v1'
  const syncKey = 'shicuo-agent-1:shicuo-hub-sync-v1'
  const localStorage = storage({
    'kaoyan-agent-token-v1': 'token',
    [dbKey]: JSON.stringify([{ id: 'new-local', hubSourceId: 'math2:q2' }]),
    [syncKey]: JSON.stringify({ 'math2:q2': true }),
  })
  const notices = []
  const window = { HUB_USER_NAMESPACE: '1' }
  vm.runInNewContext(source, {
    window, localStorage, location: { pathname: '/study-hub/math.html' }, setTimeout, clearTimeout,
    document: { body: { append(item) { notices.push(item) } }, createElement() { return { style: {}, setAttribute() {}, remove() {} } } },
    fetch: async (url, options = {}) => {
      if (url === '/api/health') return response(200, { lan_mode: true })
      if ((options.method || 'GET') === 'GET') return response(404, {})
      return response(409, {})
    },
  })
  await window.AGENT_SYNC_BOOT
  await window.AGENT_SYNC_MISTAKES([{ id: 'new-local', hubSourceId: 'math2:q2' }])
  assert.equal(JSON.parse(localStorage.getItem('agent-live-sync-mistake-review-1')).dirty, true)
  assert.match(notices[0].textContent, /拾错同步失败/)
})

test('a failed merge cannot cause the next mistake-review launch to overwrite newer remote edits', async () => {
  const dbKey = 'shicuo-agent-1:shicuo-mistakes-v1'
  const marker = 'agent-live-sync-mistake-review-1'
  const item = { id: 'local', hubSourceId: 'math2:q2' }
  const localStorage = storage({
    'kaoyan-agent-token-v1': 'token', [dbKey]: JSON.stringify([item]),
    [marker]: JSON.stringify({ version: 1, dirty: false }),
  })
  const remote = { version: 2, data: { [dbKey]: '[{"id":"remote","mastery":4}]' } }
  const writes = []
  async function launch(pathname) {
    const window = { HUB_USER_NAMESPACE: '1', MISTAKE_USER_NAMESPACE: '1' }
    vm.runInNewContext(source, {
      window, localStorage, location: { pathname }, setTimeout, clearTimeout,
      document: { body: { append() {} }, createElement() { return { style: {}, setAttribute() {} } } },
      fetch: async (url, options = {}) => {
        if (url === '/api/health') return response(200, { lan_mode: true })
        if (url.endsWith('/study-hub')) return response(404, {})
        if (options.method === 'GET') return response(200, remote)
        writes.push(JSON.parse(options.body))
        return response(503, {})
      },
    })
    await window.AGENT_SYNC_BOOT
    return window
  }
  const hub = await launch('/study-hub/math.html')
  const pending = hub.AGENT_SYNC_MISTAKES([item])
  assert.equal(JSON.parse(localStorage.getItem(marker)).dirty, true)
  await pending
  await launch('/mistake-review/index.html')
  assert.equal(writes.length, 1)
  assert.deepEqual(JSON.parse(writes[0].data[dbKey]).map(entry => entry.id), ['local', 'remote'])
  assert.equal(localStorage.getItem(dbKey), JSON.stringify([item]))
  assert.deepEqual(JSON.parse(localStorage.getItem(marker)), { version: 1, dirty: true })
})
