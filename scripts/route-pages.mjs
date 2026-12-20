// Gives /admin, /qr and /struk their own copy of the page, so the host serves them as plain files
// instead of relying on rewrite rules.
import { copyFileSync, mkdirSync } from 'node:fs'

for (const route of ['admin', 'qr', 'struk']) {
  mkdirSync(`dist/${route}`, { recursive: true })
  copyFileSync('dist/index.html', `dist/${route}/index.html`)
}
