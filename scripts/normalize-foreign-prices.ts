import { normalizeStoredForeignPrices } from "../lib/foreign-price-migration"

async function main() {
  console.log(JSON.stringify(await normalizeStoredForeignPrices()))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
