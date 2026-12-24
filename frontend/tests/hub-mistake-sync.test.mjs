import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readDeviceModelSettings, syncHubMistakes } from '../public/study-hub/agent-integration.js'

function storage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) }
}

test('wrong hub question imports once into mistake review with a source link', () => {
  const syncedMistakes = []
  globalThis.localStorage = storage({ 'math2-study-v1-agent-device': JSON.stringify({ records: { q1: { wrong: true, answer: 'B', cause: '忘记定义域' } } }) })
  globalThis.document = { createElement: () => ({ set innerHTML(value) { this.textContent = String(value).replace(/<[^>]+>/g, '') }, textContent: '' }) }
  globalThis.window = { STUDY: { questions: [{ id: 'q1', number: 1, body: '求极限', options: ['1', '2'], answer: 'B', chapter: 'limit' }] }, AGENT_DATA_CHANGED: () => {}, AGENT_SYNC_MISTAKES: (items) => syncedMistakes.push(...items) }
  assert.equal(syncHubMistakes('device', 'math2'), 1)
  const first = JSON.parse(localStorage.getItem('shicuo-agent-device:shicuo-mistakes-v1'))
  assert.equal(first[0].hubSourceId, 'math2:q1')
  assert.equal(first[0].hubSourceUrl, '/study-hub/math.html#question/q1')
  assert.equal(first[0].cause, '忘记定义域')
  assert.equal(syncedMistakes.length, 1)
  assert.equal(syncedMistakes[0].hubSourceId, 'math2:q1')
  assert.equal(syncHubMistakes('device', 'math2'), 0)
  assert.equal(JSON.parse(localStorage.getItem('shicuo-agent-device:shicuo-mistakes-v1')).length, 1)
})

test('408 wrong question imports into mistake review with its source', () => {
  globalThis.localStorage = storage({ 'cs408-study-v1-agent-device': JSON.stringify({ records: { 'cs-choice-1': { wrong: true, answer: 'A', notes: '混淆栈和队列' } } }) })
  globalThis.document = { createElement: () => ({ set innerHTML(value) { this.textContent = String(value).replace(/<[^>]+>/g, '') }, textContent: '' }) }
  globalThis.window = { CS408: { questions: [{ id: 'cs-choice-1', number: 1, subject: 'ds', prompt: '栈遵循什么顺序？', options: ['先进先出', '后进先出', '随机', '无序'], answer: 'B', explanation: '后进先出' }] }, AGENT_DATA_CHANGED: () => {} }
  assert.equal(syncHubMistakes('device', 'cs408'), 1)
  const item = JSON.parse(localStorage.getItem('shicuo-agent-device:shicuo-mistakes-v1'))[0]
  assert.equal(item.subject, '408')
  assert.equal(item.hubSourceUrl, '/study-hub/cs408.html#review')
  assert.equal(item.cause, '混淆栈和队列')
})

test('study hub reads persisted local device model key for the active profile', () => {
  globalThis.localStorage = storage({
    'kaoyan-device-model-profiles-v1': JSON.stringify({
      activeId: 'p2',
      items: [
        { id: 'p1', name: '旧配置', base_url: 'https://old.example/v1', model: 'old', temperature: 0.2 },
        { id: 'p2', name: '新配置', base_url: 'https://new.example/v1/', model: 'new', temperature: 0.4 },
      ],
    }),
    'kaoyan-device-model-key-v1:p2': 'persisted-key-2',
  })
  globalThis.sessionStorage = storage()
  assert.deepEqual(readDeviceModelSettings(), {
    url: 'https://new.example/v1/chat/completions',
    model: 'new',
    temperature: 0.4,
    key: 'persisted-key-2',
  })

  globalThis.localStorage = storage({
    'kaoyan-device-model-v1': JSON.stringify({ base_url: 'http://127.0.0.1:11434/v1', model: 'gemma3:4b', temperature: 0.2 }),
  })
  assert.equal(readDeviceModelSettings().key, '')
})
