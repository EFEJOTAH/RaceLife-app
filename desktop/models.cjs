// Los modelos 3D de los camiones van comprimidos en la app instalada (pack.mjs): aquí se descomprimen al pedirlos.
const fs = require('node:fs')
const { gunzip } = require('node:zlib')
const { promisify } = require('node:util')

const unzip = promisify(gunzip)

/** La respuesta para un archivo que solo existe comprimido, o null si hay que servirlo tal cual. */
async function unpacked(file) {
  if (!/\.(json|dds)$/.test(file) || fs.existsSync(file) || !fs.existsSync(`${file}.gz`)) return null
  const bytes = await unzip(await fs.promises.readFile(`${file}.gz`))
  return new Response(bytes, { headers: { 'content-type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream' } })
}

module.exports = { unpacked }
