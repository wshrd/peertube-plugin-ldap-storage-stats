'use strict'

const fs = require('fs/promises')
const { LDAP_PLUGIN_NAME, LDAP_DEFAULTS } = require('../config/settings')

async function loadLdapPluginSettings (database) {
  const rows = await database.query(
    `SELECT settings, enabled FROM plugin WHERE name = :name LIMIT 1`,
    {
      replacements: { name: LDAP_PLUGIN_NAME },
      type: 'SELECT'
    }
  )

  const row = rows && rows[0]
  if (!row) {
    return {
      ok: false,
      error: 'LDAP plugin is not installed. Install peertube-plugin-auth-ldap first.'
    }
  }

  if (row.enabled === false) {
    return {
      ok: false,
      error: 'LDAP plugin is disabled. Enable peertube-plugin-auth-ldap first.'
    }
  }

  const stored = row.settings || {}
  const settings = { ...LDAP_DEFAULTS, ...stored }

  if (!settings.url) {
    return {
      ok: false,
      error: 'LDAP plugin URL is not configured. Open LDAP plugin settings and save connection parameters.'
    }
  }

  if (!settings['bind-dn'] || !settings['bind-credentials']) {
    return {
      ok: false,
      error: 'LDAP bind DN or password is missing in LDAP plugin settings.'
    }
  }

  if (!settings['search-base']) {
    return {
      ok: false,
      error: 'LDAP search base is missing in LDAP plugin settings.'
    }
  }

  const tlsOptions = {
    rejectUnauthorized: settings['insecure-tls'] !== true
  }

  if (settings['custom-ca'] && settings['insecure-tls'] !== true) {
    try {
      tlsOptions.ca = [ await fs.readFile(settings['custom-ca']) ]
    } catch (err) {
      console.warn('[ldap-storage-stats] Could not load custom CA from LDAP plugin settings:', err.message || err)
    }
  }

  return {
    ok: true,
    settings: {
      url: settings.url,
      bindDN: settings['bind-dn'],
      bindCredentials: settings['bind-credentials'],
      searchBase: settings['search-base'],
      searchFilterTemplate: settings['search-filter'],
      usernameProperty: settings['username-property'],
      mailProperty: settings['mail-property'],
      tlsOptions
    }
  }
}

module.exports = {
  loadLdapPluginSettings
}
