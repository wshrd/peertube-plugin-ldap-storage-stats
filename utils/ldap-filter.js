'use strict'

const AD_DISABLED_FILTER = '(!(userAccountControl:1.2.840.113556.1.4.803:=2))'

function escapeLdapFilter (value) {
  return String(value || '')
    .replace(/\\/g, '\\5c')
    .replace(/\*/g, '\\2a')
    .replace(/\(/g, '\\28')
    .replace(/\)/g, '\\29')
    .replace(/\0/g, '\\00')
}

function buildUserSearchFilter (template, username) {
  const safeUsername = escapeLdapFilter(username)
  return String(template || '(uid={{username}})').replace(/\{\{username\}\}/g, safeUsername)
}

function buildEmailSearchFilter (email) {
  return `(mail=${escapeLdapFilter(email)})`
}

function usernameVariants (username) {
  const base = String(username || '').trim().toLowerCase()
  if (!base) return []

  const variants = new Set([ base ])
  variants.add(base.replace(/_/g, '-'))
  variants.add(base.replace(/-/g, '_'))
  variants.add(base.replace(/\./g, ''))

  return [ ...variants ].filter(Boolean)
}

function buildAdUserLookupFilter ({ includeDisabled = false, clauses = [] } = {}) {
  const parts = [ '(objectCategory=person)', '(objectClass=user)' ]

  if (!includeDisabled) {
    parts.push(AD_DISABLED_FILTER)
  }

  const safeClauses = (clauses || []).filter(Boolean)
  if (!safeClauses.length) return ''

  const match = safeClauses.length === 1
    ? safeClauses[0]
    : `(|${safeClauses.join('')})`

  return `(&${parts.join('')}${match})`
}

function buildAttributeEqualsFilter (attribute, value) {
  const safeValue = String(value || '').trim()
  if (!attribute || !safeValue) return ''
  return `(${attribute}=${escapeLdapFilter(safeValue)})`
}

function buildLookupFilters (config, username, email = '') {
  const filters = []
  const seen = new Set()
  const usernameProperty = config.usernameProperty || 'sAMAccountName'
  const variants = usernameVariants(username)
  const safeEmail = String(email || '').trim()

  const add = (filter, includeDisabled = false) => {
    if (!filter || seen.has(filter)) return
    seen.add(filter)
    filters.push({ filter, includeDisabled: includeDisabled === true })
  }

  const addUsernameLookups = (includeDisabled) => {
    for (const variant of variants) {
      add(buildAdUserLookupFilter({
        includeDisabled,
        clauses: [ buildAttributeEqualsFilter(usernameProperty, variant) ]
      }), includeDisabled)
    }
  }

  const addEmailLookups = (includeDisabled) => {
    if (!safeEmail) return

    add(buildAdUserLookupFilter({
      includeDisabled,
      clauses: [
        buildAttributeEqualsFilter('mail', safeEmail),
        buildAttributeEqualsFilter('userPrincipalName', safeEmail)
      ]
    }), includeDisabled)
  }

  // Active accounts first (same intent as auth-ldap login filter).
  addUsernameLookups(false)
  addEmailLookups(false)

  for (const variant of variants) {
    add(buildUserSearchFilter(config.searchFilterTemplate, variant), false)
  }

  // Disabled or moved accounts: still read department if the DN exists.
  addUsernameLookups(true)
  addEmailLookups(true)

  return filters
}

module.exports = {
  escapeLdapFilter,
  buildUserSearchFilter,
  buildEmailSearchFilter,
  usernameVariants,
  buildAdUserLookupFilter,
  buildAttributeEqualsFilter,
  buildLookupFilters,
  AD_DISABLED_FILTER
}
