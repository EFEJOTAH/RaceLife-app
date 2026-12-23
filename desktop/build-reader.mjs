// Compila el lector de los simuladores (readers/*.cs) con el compilador de C# que trae Windows. Resultado: bin/racelife-lector.exe
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = import.meta.dirname
const out = path.join(here, 'bin', 'racelife-lector.exe')

export function buildReader() {
  const sources = readdirSync(path.join(here, 'readers')).filter((f) => f.endsWith('.cs')).map((f) => path.join(here, 'readers', f))
  if (existsSync(out) && sources.every((f) => statSync(f).mtimeMs < statSync(out).mtimeMs)) return out
  const csc = path.join(process.env.WINDIR ?? 'C:/Windows', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe')
  mkdirSync(path.dirname(out), { recursive: true })
  execFileSync(csc, ['/nologo', '/target:exe', '/platform:x64', '/optimize+', '/warn:4', '/utf8output', '/codepage:65001', `/out:${out}`, ...sources], { stdio: 'inherit' })
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('Listo:', buildReader())
