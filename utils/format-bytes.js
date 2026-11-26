'use strict'

function formatBytes (bytes) {
  const value = Number(bytes) || 0
  if (value === 0) return '0 B'

  const units = [ 'B', 'KB', 'MB', 'GB', 'TB' ]
  const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1)
  const scaled = value / Math.pow(1024, exponent)

  return `${scaled.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`
}

module.exports = {
  formatBytes
}
