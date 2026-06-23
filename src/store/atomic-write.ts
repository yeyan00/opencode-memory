import { mkdir, rename, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

export async function atomicWriteFile(filePath: string, content: string): Promise<void> {
  const directory = dirname(filePath)
  await mkdir(directory, { recursive: true })
  const temporaryPath = join(directory, `${process.pid}.${Date.now()}.${crypto.randomUUID()}.tmp`)
  await writeFile(temporaryPath, content, "utf8")
  await rename(temporaryPath, filePath)
}
