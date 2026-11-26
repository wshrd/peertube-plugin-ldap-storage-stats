'use strict'

const STORE_KEY = 'user-departments'
const META_KEY = 'sync-meta'

const UNASSIGNED_LABEL = '(not set)'

async function getAll (storageManager) {
  const data = await storageManager.getData(STORE_KEY)
  if (!data || typeof data !== 'object') return {}
  return data
}

async function saveAll (storageManager, map) {
  await storageManager.storeData(STORE_KEY, map)
}

async function getSyncMeta (storageManager) {
  const data = await storageManager.getData(META_KEY)
  if (!data || typeof data !== 'object') {
    return { lastSyncAt: null, usersProcessed: 0, usersUpdated: 0, errors: [] }
  }
  return data
}

async function saveSyncMeta (storageManager, meta) {
  await storageManager.storeData(META_KEY, meta)
}

function normalizeDepartment (value) {
  const department = String(value || '').trim()
  return department || UNASSIGNED_LABEL
}

function getDepartmentForUser (map, userId) {
  const key = String(userId)
  if (!map[key]) return UNASSIGNED_LABEL
  return normalizeDepartment(map[key].department)
}

function getUserSyncRecord (map, userId) {
  return map[String(userId)] || null
}

function getLdapAccountDisabled (map, userId, isLdap) {
  if (!isLdap) return null
  const record = getUserSyncRecord(map, userId)
  if (!record || record.ldapFound === false) return null
  if (record.ldapAccountDisabled === true) return true
  if (record.ldapAccountDisabled === false) return false
  return null
}

module.exports = {
  STORE_KEY,
  META_KEY,
  UNASSIGNED_LABEL,
  getAll,
  saveAll,
  getSyncMeta,
  saveSyncMeta,
  normalizeDepartment,
  getDepartmentForUser,
  getUserSyncRecord,
  getLdapAccountDisabled
}
