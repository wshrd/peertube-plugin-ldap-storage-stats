const path = require('path')
const esbuild = require('esbuild')

const clientFiles = [
  'admin-settings.js'
]

const configs = clientFiles.map(file => ({
  entryPoints: [ path.resolve(__dirname, '..', 'client', file) ],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'safari11',
  outfile: path.resolve(__dirname, '..', 'dist', file)
}))

Promise.all(configs.map(config => esbuild.build(config)))
  .catch(() => process.exit(1))
