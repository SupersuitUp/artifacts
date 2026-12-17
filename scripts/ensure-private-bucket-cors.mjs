#!/usr/bin/env node
// Give a tenant's private bucket the CORS rule its hub needs (supersuit-dev#2519), so a reader's
// browser can open a private file and upload a voice memo. A shared host runs this for each tenant
// in its tenant setup and in update-artifacts; re-running changes nothing.
//   node scripts/ensure-private-bucket-cors.mjs --bucket <private bucket> --host <hub host> [--host <another>] [--dry-run]
// Uses Application Default Credentials. Prints what it found or set; exits 1 on a failure.
// An account the bucket refuses (401/403) is not a failure of the rule (SupersuitUp/artifacts#27): the step
// is reported skipped, the existing rule kept, and a browser preflight says whether the rule answers for
// each address; it exits 1 only when an address is shown to be missing.
import { Storage } from '@google-cloud/storage'
import { ensurePrivateBucketCors, isPermissionDenied, probePrivateBucketCors } from '../lib/artifacts/bucket-cors.js'

const argv = process.argv.slice(2)
const bucket = argv[argv.indexOf('--bucket') + 1]
const hosts = argv.flatMap((a, i) => (a === '--host' && argv[i + 1] ? [argv[i + 1]] : []))
if (!argv.includes('--bucket') || !bucket || !hosts.length) {
  console.error('usage: ensure-private-bucket-cors.mjs --bucket <private bucket> --host <hub host> [--host <another>] [--dry-run]')
  process.exitCode = 2
} else {
  try {
    const r = await ensurePrivateBucketCors(new Storage().bucket(bucket), hosts, { dryRun: argv.includes('--dry-run') })
    console.log(JSON.stringify(r, null, 2))
  } catch (e) {
    if (!isPermissionDenied(e)) {
      console.error(`gs://${bucket}: ${e.message}`)
      process.exitCode = 1
    } else {
      const p = await probePrivateBucketCors(bucket, hosts)
      console.log(`gs://${bucket}: skipped, this account may not read the bucket's CORS rules (${e.message}); the existing rule is kept.`)
      if (p.covered.length) console.log(`  a browser preflight shows the rule answers for ${p.covered.join(', ')}`)
      if (p.unknown.length) console.log(`  could not check ${p.unknown.join(', ')}`)
      if (p.missing.length) {
        console.error(`gs://${bucket}: no rule answers for ${p.missing.join(', ')}; run this with an account that has storage.buckets.update on the bucket`)
        process.exitCode = 1
      }
    }
  }
}
