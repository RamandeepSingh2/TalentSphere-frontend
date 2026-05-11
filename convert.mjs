import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'fs'
import { join, extname, basename } from 'path'

const removeTypes = (code) => {
  let result = code

  // 1. Remove import type lines completely
  result = result.replace(/import type \{[^}]+\} from ['"][^'"]+['"]\r?\n?/g, '')

  // 2. Remove standalone type import lines
  result = result.replace(/import type [^\n]+\n?/g, '')

  // 3. Remove multiline interface blocks
  result = result.replace(/^interface\s+\w+[\s\S]*?\n\}\n?/gm, '')

  // 4. Remove multiline type blocks with braces
  result = result.replace(/^type\s+\w+\s*=\s*\{[\s\S]*?\}\n?/gm, '')

  // 5. Remove multiline union type definitions (type X = | 'a' | 'b')
  result = result.replace(/^type\s+\w+\s*=[\s\S]*?(?=\n(?:export|import|const|function|class|\/\/|$))/gm, (match) => {
    if (!match.includes('{')) return ''
    return match
  })
  result = result.replace(/^type\s+\w+\s*=\s*['"][^'"]*['"]\s*(\|\s*['"][^'"]*['"]\s*)*\n?/gm, '')

  // 6. Remove simple single line type definitions
  result = result.replace(/^type\s+\w+\s*=\s*[^\n{]+\n?/gm, '')

  // 7. Remove generic type parameters from useState, useRef, useCallback etc
  result = result.replace(/useState<[^>]+>/g, 'useState')
  result = result.replace(/useRef<[^>]+>/g, 'useRef')
  result = result.replace(/useCallback<[^>]+>/g, 'useCallback')
  result = result.replace(/useMemo<[^>]+>/g, 'useMemo')
  result = result.replace(/useReducer<[^>]+>/g, 'useReducer')
  result = result.replace(/useContext<[^>]+>/g, 'useContext')

  // 8. Remove generic from Promise.allSettled, Promise.all etc
  result = result.replace(/Promise\.allSettled<[^>]+>/g, 'Promise.allSettled')
  result = result.replace(/Promise\.all<[^>]+>/g, 'Promise.all')

  // 9. Remove generic from Map, Set
  result = result.replace(/new Map<[^>]+>/g, 'new Map')
  result = result.replace(/new Set<[^>]+>/g, 'new Set')

  // 10. Remove generic type from api calls like api.get<Type>
  result = result.replace(/\.(get|post|put|patch|delete)<[^>]+>/g, '.$1')

  // 11. Remove as const
  result = result.replace(/\s+as\s+const/g, '')

  // 12. Remove complex as type assertions (as SomeType or as { ... })
  result = result.replace(/\s+as\s+\{[^}]+\}/g, '')
  result = result.replace(/\s+as\s+[A-Z][a-zA-Z<>\[\]|,\s]+(?=[,);}\]])/g, '')
  result = result.replace(/\s+as\s+[a-z]+(?=[,);}\]\s])/g, '')

  // 13. Remove non-null assertions (!)
  result = result.replace(/(\w+)!/g, '$1')

  // 14. Remove return type annotations on functions
  result = result.replace(/\):\s*Promise<[^>]+>\s*=>/g, ') =>')
  result = result.replace(/\):\s*Promise<void>\s*\{/g, ') {')
  result = result.replace(/\):\s*void\s*\{/g, ') {')
  result = result.replace(/\):\s*string\s*=>/g, ') =>')
  result = result.replace(/\):\s*number\s*=>/g, ') =>')
  result = result.replace(/\):\s*boolean\s*=>/g, ') =>')
  result = result.replace(/\):\s*[A-Z][a-zA-Z]+\s*=>/g, ') =>')
  result = result.replace(/\):\s*[A-Z][a-zA-Z<>\[\]]+\s*\{/g, ') {')

  // 15. Remove type annotations on function parameters
  result = result.replace(/(\w+):\s*string(\s*[,)=])/g, '$1$2')
  result = result.replace(/(\w+):\s*number(\s*[,)=])/g, '$1$2')
  result = result.replace(/(\w+):\s*boolean(\s*[,)=])/g, '$1$2')
  result = result.replace(/(\w+):\s*any(\s*[,)=])/g, '$1$2')
  result = result.replace(/(\w+):\s*unknown(\s*[,)=])/g, '$1$2')
  result = result.replace(/(\w+):\s*void(\s*[,)=])/g, '$1$2')
  result = result.replace(/(\w+):\s*never(\s*[,)=])/g, '$1$2')
  result = result.replace(/(\w+):\s*null(\s*[,)=])/g, '$1$2')

  // 16. Remove type annotations with custom types on params
  result = result.replace(/(\w+):\s*[A-Z][a-zA-Z<>\[\]|]+(\s*[,)=])/g, '$1$2')

  // 17. Remove variable type annotations
  result = result.replace(/const (\w+):\s*[A-Z][a-zA-Z<>\[\]|,\s]+\s*=/g, 'const $1 =')
  result = result.replace(/let (\w+):\s*[A-Z][a-zA-Z<>\[\]|,\s]+\s*=/g, 'let $1 =')
  result = result.replace(/const (\w+):\s*(string|number|boolean|null)\s*=/g, 'const $1 =')
  result = result.replace(/let (\w+):\s*(string|number|boolean|null)\s*=/g, 'let $1 =')

  // 18. Remove React.FC and similar type annotations
  result = result.replace(/:\s*React\.FC<[^>]+>/g, '')
  result = result.replace(/:\s*React\.FC/g, '')
  result = result.replace(/:\s*FC<[^>]+>/g, '')
  result = result.replace(/:\s*FC/g, '')

  // 19. Remove generic from forwardRef
  result = result.replace(/forwardRef<[^>]+>/g, 'forwardRef')

  // 20. Remove <T> generic declarations on functions
  result = result.replace(/function\s+(\w+)<[^>]+>\s*\(/g, 'function $1(')
  result = result.replace(/const\s+(\w+)\s*=\s*<[^>]+>\s*\(/g, 'const $1 = (')

  // 21. Remove enum declarations (convert to object)
  result = result.replace(/^export\s+enum\s+(\w+)\s*\{([\s\S]*?)\}/gm, (match, name, body) => {
    const entries = body
      .split(',')
      .map(e => e.trim())
      .filter(Boolean)
      .map((e, i) => {
        const [key, val] = e.split('=').map(s => s.trim())
        return `  ${key}: ${val ?? i}`
      })
    return `export const ${name} = {\n${entries.join(',\n')}\n}`
  })
  result = result.replace(/^enum\s+(\w+)\s*\{([\s\S]*?)\}/gm, (match, name, body) => {
    const entries = body
      .split(',')
      .map(e => e.trim())
      .filter(Boolean)
      .map((e, i) => {
        const [key, val] = e.split('=').map(s => s.trim())
        return `  ${key}: ${val ?? i}`
      })
    return `const ${name} = {\n${entries.join(',\n')}\n}`
  })

  // 22. Remove satisfies keyword
  result = result.replace(/\s+satisfies\s+[A-Z][a-zA-Z<>\[\]]+/g, '')

  // 23. Remove Record<> type usage in variable declarations
  result = result.replace(/:\s*Record<[^>]+>/g, '')

  // 24. Clean up any leftover empty lines from removed types (max 2 consecutive blank lines)
  result = result.replace(/\n{3,}/g, '\n\n')

  return result
}

const convertDir = (inputDir, outputDir) => {
  mkdirSync(outputDir, { recursive: true })
  const items = readdirSync(inputDir)

  for (const item of items) {
    const inputPath = join(inputDir, item)
    const stat = statSync(inputPath)

    if (stat.isDirectory()) {
      // Skip these folders
      if (item === 'node_modules' || item === 'dist' || item === '.git') continue
      convertDir(inputPath, join(outputDir, item))
    } else {
      const ext = extname(item)

      if (ext === '.tsx') {
        try {
          const code = readFileSync(inputPath, 'utf8')
          const converted = removeTypes(code)
          const newName = basename(item, '.tsx') + '.jsx'
          writeFileSync(join(outputDir, newName), converted)
          console.log(`✓ ${item} → ${newName}`)
        } catch (e) {
          console.error(`✗ Failed: ${item}`, e.message)
        }
      } else if (ext === '.ts' && !item.endsWith('.d.ts')) {
        // Skip vite-env.d.ts and other declaration files
        if (item === 'vite-env.d.ts') {
          console.log(`⏭ Skipped: ${item}`)
          continue
        }
        // Skip types/index.ts
        if (item === 'index.ts' && inputDir.includes('types')) {
          console.log(`⏭ Skipped types file: ${item}`)
          continue
        }
        try {
          const code = readFileSync(inputPath, 'utf8')
          const converted = removeTypes(code)
          const newName = basename(item, '.ts') + '.js'
          writeFileSync(join(outputDir, newName), converted)
          console.log(`✓ ${item} → ${newName}`)
        } catch (e) {
          console.error(`✗ Failed: ${item}`, e.message)
        }
      } else if (ext !== '.d.ts') {
        // Copy all other files as-is (css, json, svg, png etc)
        try {
          writeFileSync(join(outputDir, item), readFileSync(inputPath))
          console.log(`📋 Copied: ${item}`)
        } catch (e) {
          console.error(`✗ Failed to copy: ${item}`, e.message)
        }
      }
    }
  }
}

console.log('Starting TypeScript → JavaScript conversion...\n')
convertDir('./src', './src-jsx')
console.log('\n✅ Done! Check src-jsx folder.')
console.log('📝 Note: Review converted files for any remaining TypeScript syntax.')
console.log('🗑  Remember to delete src/types/index.ts from src-jsx if it was copied.')
