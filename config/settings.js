'use strict'

const LDAP_PLUGIN_NAME = 'auth-ldap'
const LDAP_PLUGIN_NPM = 'peertube-plugin-auth-ldap'

const LDAP_DEFAULTS = {
  url: '',
  'insecure-tls': false,
  'custom-ca': '',
  'bind-dn': '',
  'bind-credentials': '',
  'search-base': '',
  'search-filter': '(|(mail={{username}})(uid={{username}}))',
  'username-property': 'uid',
  'mail-property': 'mail'
}

async function initSettings ({ registerSetting }) {
  registerSetting({
    name: 'department-attribute',
    label: 'Department LDAP attribute',
    type: 'input',
    descriptionHTML: 'Active Directory attribute used for department grouping (usually <em>department</em>).',
    default: 'department',
    private: false
  })

  registerSetting({
    name: 'ldap-info',
    label: 'LDAP connection',
    type: 'html',
    html: '<p>LDAP connection settings are read from the <strong>peertube-plugin-auth-ldap</strong> plugin. Configure URL, bind DN and search base there.</p>'
  })
}

module.exports = {
  LDAP_PLUGIN_NAME,
  LDAP_PLUGIN_NPM,
  LDAP_DEFAULTS,
  initSettings
}
