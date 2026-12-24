/* Shared browser cache for the computer-hosted LAN edition. The computer is authoritative. */
(() => {
  const appId = location.pathname.startsWith('/mistake-review/') ? 'mistake-review' : 'study-hub'
  const userId = appId === 'mistake-review' ? window.MISTAKE_USER_NAMESPACE : window.HUB_USER_NAMESPACE
  const token = localStorage.getItem('kaoyan-agent-token-v1')
  if (!userId || !token) {
    window.AGENT_SYNC_BOOT = Promise.resolve()
    return
  }
  const prefix = `shicuo-agent-${userId}:`
  const fixed = new Set(['shicuo-mistakes-v1', 'shicuo-chats-v1', 'shicuo-export-history-v1', 'shicuo-ai-review-plan-v1', 'shicuo-hub-sync-v1'].map(name => prefix + name))
  let enabled = false, version = 0, generation = 0, uploading = false, notice = null
  let mistakeSyncQueue = Promise.resolve()

  function allowedFor(targetApp, key) {
    if (targetApp === 'study-hub') return ['math2', 'english2', 'politics', 'cs408'].some(subject => key === `${subject}-study-v1-agent-${userId}`)
    return fixed.has(key) || (key.startsWith(prefix + 'shicuo-review-count:') && key.length <= 180)
  }
  function localDataFor(targetApp) {
    const data = {}
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && allowedFor(targetApp, key)) data[key] = localStorage.getItem(key)
    }
    return data
  }
  function localData() { return localDataFor(appId) }
  function same(a, b) {
    const ak = Object.keys(a), bk = Object.keys(b)
    return ak.length === bk.length && ak.every(key => b[key] === a[key])
  }
  function readMarker(targetApp) {
    try { return JSON.parse(localStorage.getItem(`agent-live-sync-${targetApp}-${userId}`) || 'null') } catch { return null }
  }
  function marker() { return readMarker(appId) }
  function writeMarker(targetApp, targetVersion, dirty) {
    localStorage.setItem(`agent-live-sync-${targetApp}-${userId}`, JSON.stringify({ version: targetVersion, dirty }))
  }
  function saveMarker(dirty) { writeMarker(appId, version, dirty) }
  function showNotice(message) {
    const display = () => {
      if (!notice) {
        notice = document.createElement('div')
        notice.setAttribute('role', 'alert')
        notice.style.cssText = 'position:fixed;z-index:9999;left:12px;right:12px;top:12px;max-width:680px;margin:auto;padding:14px 18px;border-radius:10px;background:#fff3d5;color:#583c12;box-shadow:0 8px 30px #0003;font:14px/1.6 system-ui,sans-serif'
        document.body.append(notice)
      }
      notice.textContent = message + ' 请到 Agent「个人中心 → 研习记录备份」处理。'
    }
    if (document.body) display()
    else document.addEventListener('DOMContentLoaded', display, { once: true })
  }
  function applyRemoteFor(targetApp, data) {
    if (Object.keys(data).some(key => !allowedFor(targetApp, key))) throw Error('电脑端记录含无效数据键')
    const previous = localDataFor(targetApp)
    try {
      for (const key of Object.keys(previous)) localStorage.removeItem(key)
      for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value)
    } catch (error) {
      for (const key of Object.keys(data)) localStorage.removeItem(key)
      for (const [key, value] of Object.entries(previous)) localStorage.setItem(key, value)
      throw error
    }
  }
  function applyRemote(data) { applyRemoteFor(appId, data) }
  async function requestFor(targetApp, method, body) {
    const response = await fetch(`/api/app-data/${targetApp}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (response.status === 404 && method === 'GET') return null
    if (!response.ok) throw Error(`记录同步失败（${response.status}）`)
    return response.json()
  }
  async function request(method, body) { return requestFor(appId, method, body) }
  async function flush() {
    if (!enabled || uploading) return
    uploading = true
    const sentGeneration = generation
    try {
      const saved = await request('PUT', { expected_version: version, data: localData() })
      version = saved.version
      saveMarker(generation !== sentGeneration)
      if (generation !== sentGeneration) setTimeout(flush, 0)
    } catch (error) {
      showNotice(error.message + '；本页记录仍保存在当前浏览器，尚未写入电脑')
      enabled = false
    } finally { uploading = false }
  }
  function mergeMistakeRemote(remoteData, addedItems) {
    const dbKey = prefix + 'shicuo-mistakes-v1'
    const syncKey = prefix + 'shicuo-hub-sync-v1'
    const merged = { ...remoteData }
    const remoteItems = JSON.parse(merged[dbKey] || '[]')
    const remoteSynced = JSON.parse(merged[syncKey] || '{}')
    if (!Array.isArray(remoteItems) || !remoteSynced || typeof remoteSynced !== 'object' || Array.isArray(remoteSynced)) {
      throw Error('电脑端拾错记录格式异常')
    }
    const existingIds = new Set(remoteItems.map(item => item?.hubSourceId).filter(Boolean))
    let changed = false
    for (const item of addedItems) {
      const sourceId = item?.hubSourceId
      if (!sourceId) continue
      if (!remoteSynced[sourceId] && !existingIds.has(sourceId)) {
        remoteItems.unshift(item)
        existingIds.add(sourceId)
        changed = true
      }
      if (!remoteSynced[sourceId]) {
        remoteSynced[sourceId] = true
        changed = true
      }
    }
    if (changed) {
      merged[dbKey] = JSON.stringify(remoteItems)
      merged[syncKey] = JSON.stringify(remoteSynced)
    }
    return { merged, changed }
  }
  async function syncMistakesFromHub(addedItems, oldMarker) {
    const local = localDataFor('mistake-review')
    try {
      const remote = await requestFor('mistake-review', 'GET')
      if (!remote || oldMarker?.version === remote.version) {
        const saved = await requestFor('mistake-review', 'PUT', { expected_version: remote?.version ?? 0, data: local })
        writeMarker('mistake-review', saved.version, !same(local, localDataFor('mistake-review')))
        return
      }
      // Without a baseline only the newly imported records are safe to merge.
      const untracked = !oldMarker && !same(local, mergeMistakeRemote({}, addedItems).merged)
      if (oldMarker?.dirty || untracked) {
        showNotice('拾错本机记录与电脑端版本冲突，已保留本地新导入错题并暂停同步')
        return
      }
      const { merged, changed } = mergeMistakeRemote(remote.data, addedItems)
      const saved = changed ? await requestFor('mistake-review', 'PUT', { expected_version: remote.version, data: merged }) : remote
      if (!same(local, localDataFor('mistake-review'))) {
        showNotice('同步期间拾错本机记录发生变化，已保留本地记录并暂停覆盖')
        return
      }
      applyRemoteFor('mistake-review', merged)
      writeMarker('mistake-review', saved.version, false)
    } catch (error) {
      // A GET alone must never advance the local base version: a later retry
      // would otherwise replace the newer remote snapshot with stale data.
      showNotice(`拾错同步失败：${error.message}；新导入错题仍保留在当前浏览器`)
    }
  }
  window.AGENT_SYNC_MISTAKES = (addedItems) => {
    if (!window.AGENT_LAN_MODE || appId !== 'study-hub') return
    const oldMarker = readMarker('mistake-review')
    writeMarker('mistake-review', oldMarker?.version ?? 0, true)
    mistakeSyncQueue = mistakeSyncQueue.then(() => syncMistakesFromHub(addedItems, oldMarker))
    return mistakeSyncQueue
  }
  window.AGENT_DATA_CHANGED = () => {
    if (!enabled) return
    generation++
    saveMarker(true)
    clearTimeout(window.AGENT_DATA_TIMER)
    window.AGENT_DATA_TIMER = setTimeout(flush, 400)
  }
  window.AGENT_SYNC_BOOT = (async () => {
    try {
      const health = await fetch('/api/health').then(response => response.json())
      if (!health.lan_mode) return
      window.AGENT_LAN_MODE = true
      const remote = await request('GET')
      const local = localData(), old = marker()
      if (!remote) {
        version = 0
        enabled = true
        if (Object.keys(local).length) { generation++; saveMarker(true); await flush() }
        return
      }
      version = remote.version
      if (same(local, remote.data)) {
        enabled = true; saveMarker(false); return
      }
      if (old?.dirty && old.version === version) {
        enabled = true; generation++; await flush(); return
      }
      if (old?.dirty || (!old && Object.keys(local).length) || (old?.version === version && Object.keys(local).length)) {
        showNotice('当前浏览器记录与电脑端不同，已暂停同步，避免覆盖任一方')
        return
      }
      applyRemote(remote.data)
      enabled = true
      saveMarker(false)
    } catch (error) {
      showNotice(error.message + '；未覆盖当前浏览器记录')
    }
  })()
})()
