'use strict'

const ldap = require('ldapjs')
const { buildLookupFilters } = require('../utils/ldap-filter')

function promisifyBind (client, dn, password) {
  return new Promise((resolve, reject) => {
    client.bind(dn, password, err => {
      if (err) return reject(err)
      resolve()
    })
  })
}

function promisifyUnbind (client) {
  return new Promise(resolve => {
    client.unbind(() => resolve())
  })
}

function entryToObject (entry) {
  if (!entry) return {}

  const attrs = entry.attributes || entry.pojo?.attributes || []
  const obj = {}

  for (const attr of attrs) {
    const type = attr?.type || attr?.name
    if (!type) continue

    const rawValues = attr.values ?? attr.vals ?? (attr.value !== undefined ? [ attr.value ] : [])
    const values = Array.isArray(rawValues) ? rawValues : [ rawValues ]
    obj[type] = values.length <= 1 ? (values[0] ?? '') : values
  }

  return obj
}

function promisifySearch (client, base, options) {
  return new Promise((resolve, reject) => {
    const entries = []

    client.search(base, options, (err, response) => {
      if (err) return reject(err)

      response.on('searchEntry', entry => {
        entries.push(entryToObject(entry))
      })

      response.on('error', reject)
      response.on('end', result => {
        if (result && result.status !== 0) {
          return reject(new Error(`LDAP search failed with status ${result.status}`))
        }
        resolve(entries)
      })
    })
  })
}

async function withLdapClient (config, fn) {
  const client = ldap.createClient({
    url: config.url,
    tlsOptions: config.tlsOptions,
    reconnect: false,
    timeout: 15000,
    connectTimeout: 10000
  })

  try {
    await promisifyBind(client, config.bindDN, config.bindCredentials)
    return await fn(client)
  } finally {
    await promisifyUnbind(client)
  }
}

function readAttribute (entry, attributeName) {
  if (!entry || !attributeName) return ''

  const wanted = String(attributeName).toLowerCase()
  let value

  for (const key of Object.keys(entry)) {
    if (key.toLowerCase() === wanted) {
      value = entry[key]
      break
    }
  }

  if (value === undefined || value === null) return ''

  if (Array.isArray(value)) {
    return String(value[0] || '').trim()
  }

  return String(value).trim()
}

function parseDnCn (dn) {
  const value = String(dn || '').trim()
  if (!value) return ''

  const match = value.match(/^CN=((?:\\.|[^,\\])+)/i)
  if (!match) return value

  return match[1]
    .replace(/\\,/g, ',')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
    .trim()
}

async function lookupEntryAttribute (client, dn, attributeName) {
  const safeDn = String(dn || '').trim()
  if (!safeDn || !attributeName) return ''

  try {
    const entries = await promisifySearch(client, safeDn, {
      filter: '(objectClass=*)',
      scope: 'base',
      attributes: [ attributeName ],
      sizeLimit: 1
    })

    if (!entries.length) return ''
    return readAttribute(entries[0], attributeName)
  } catch (_) {
    return ''
  }
}

function isAdAccountDisabled (entry) {
  const uac = readAttribute(entry, 'userAccountControl')
  const value = parseInt(uac, 10)
  if (Number.isNaN(value)) return false
  return (value & 2) === 2
}

async function lookupUserDepartment (config, username, departmentAttribute, email = '') {
  const filters = buildLookupFilters(config, username, email)
  const attributes = [
    config.usernameProperty,
    config.mailProperty,
    departmentAttribute,
    'manager',
    'userAccountControl'
  ]

  if (!filters.length) {
    return { found: false, department: '' }
  }

  return withLdapClient(config, async client => {
    for (const { filter, includeDisabled } of filters) {
      const entries = await promisifySearch(client, config.searchBase, {
        filter,
        scope: 'sub',
        attributes,
        sizeLimit: 2
      })

      if (!entries.length) continue

      const entry = entries[0]
      const accountDisabled = isAdAccountDisabled(entry)
      const managerDn = readAttribute(entry, 'manager')
      const managerDepartment = managerDn
        ? await lookupEntryAttribute(client, managerDn, departmentAttribute)
        : ''

      return {
        found: true,
        department: readAttribute(entry, departmentAttribute),
        manager: managerDn,
        managerCn: parseDnCn(managerDn),
        managerDepartment,
        accountDisabled,
        foundViaDisabledPass: includeDisabled === true
      }
    }

    return { found: false, department: '' }
  })
}

module.exports = {
  lookupUserDepartment,
  withLdapClient,
  readAttribute,
  parseDnCn,
  entryToObject
}
