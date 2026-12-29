# AGENTS.md

Save a slow report's input, let the caller exit and finish in a separate
Node.js process. This local workflow needs no account.

> Primitive Systems maintains this First Worker integration.
> Last verified 2026-12-29 with Node 24.24.0 and 26.15.1 and npm 11.21.3.

## Commands and project structure

Run every block from the same trusted app package. Record its absolute path.

```bash
pwd -P
node --version
npm --version
```

- Use Bash or Zsh on macOS or Linux, npm 11 and First Worker 0.62.1.
  Use Node 24.24.0+ on 24.x or 26.15.1+ on 26.x.
- Use one host and a shared private, writable, persistent local disk. Keep
  `first-job/requests.sqlite` and its sidecars together outside public assets.
  Stop on temporary or network storage.
- Already tried to save a First Worker job? Go to **Confirm before pickup**.
  Substitute the original folder, worker path, ID and exact input throughout.
- If the app already uses a queue, keep its producer, worker and recovery
  process. Skip setup here.

## Code style and sample input

Choose a pure exported function that takes one JSON value and returns plain
JSON or a promise for it. It can run again after interruption. Keep writes,
payments and email outside it. Use explicit extensions for local imports.
Node runs the TypeScript directly and ignores bundler aliases.

For your own function, replace `./src/sales.mts#sales` in both CLI commands
and use synthetic input it accepts. Otherwise create `src/sales.mts` for this
small test. Preserve existing files.

```ts
type Line = { units: number; centsEach: number };
export function sales(lines: Line[]) {
  const units = lines.reduce((n, line) => n + line.units, 0);
  const cents = lines.reduce((n, line) => n + line.units * line.centsEach, 0);
  return { units, cents };
}
```

Save `[{"units":2,"centsEach":125},{"units":1,"centsEach":400}]` in a new
`sales-test.json`. Keep the entry, input and result each within 256 KiB.
Keep the original JSON bytes. Even a whitespace change can cause a conflict.

## Review and setup

Get approval to download and run the CLI. Review mode checks the entry and
JSON without importing the app or creating a queue.

```bash
npx --workspaces=false --ignore-scripts --yes @primitivesystemsdev/first-worker@0.62.1 --try-function './src/sales.mts#sales' < sales-test.json
```

Expect `"mode":"review"`. Inspect the entry and imports. With permission,
create `first-job/` once. Stop if it exists. Skip setup's separate demo.

```bash
npx --workspaces=false --ignore-scripts --yes @primitivesystemsdev/first-worker@0.62.1 --init --from './src/sales.mts#sales'
```

Review `first-job/job.json` and the generated worker. Ask before importing
the module. Top-level code runs with your permissions.

```bash
node first-job/worker.mjs check-module
```

Expect `"status":"loaded"`. Record the unused ID `sales-1`. With approval,
save the request once. Expect `pending` on a fresh queue with no worker.

```bash
node first-job/worker.mjs request sales-1 --input-file sales-test.json
```

## Confirm before pickup

Open a fresh shell in the original folder. Resume here after a lost reply or
pickup timeout. Read the JSON status even on exit code zero.

```bash
node first-job/worker.mjs confirm sales-1 --input-file sales-test.json
```

- `succeeded` means the answer is saved. Go straight to **Testing**.
- `conflict`, a missing status or an error means stop. Check the original
  files and job definition. Keep the queue intact and skip resubmission.
- `pending` can include work in progress. If another worker may be running,
  wait for it to stop and confirm again.

With approval to execute the reviewed function, pick up only a confirmed
pending `sales-1` with no active worker. The 120-second limit includes startup.

```bash
node first-job/worker.mjs work-checked sales-1 --timeout-ms 120000 --input-file sales-test.json
```

## Testing

Read the checked result only after `succeeded`. Otherwise confirm again.

```bash
node first-job/worker.mjs result-checked sales-1 --input-file sales-test.json
```

The sample returns `{"units":3,"cents":650}`. Repeat confirmation after
reopening the folder. Expect `succeeded` without another save or pickup.

## Connect the app

For new requests, use the generated client in `submit.mts` beside `first-job/`.
Authenticate and validate first. Map each owner and request key to a stable,
unique ID on the server. Recheck ownership on every read.

```ts
import { requestJobChecked, readJobStatusChecked } from "./first-job/client.mjs";

export async function submitSales(id: string, input: Uint8Array) {
  const bytes = Uint8Array.from(input);
  const reply = await requestJobChecked(id, bytes);
  if (!reply.ok && reply.outcome === "unknown") return readJobStatusChecked(id, bytes);
  return reply;
}
```

Return HTTP 202 only for a confirmed pending receipt. If the caller loses the
reply, use `readJobStatusChecked` with the same ID and original bytes. Stop on
conflict or uncertainty. Run pickup separately from the request handler.

## Git workflow

Review the diff. Keep the database, sidecars and private fixtures out of Git.

## Security / Boundaries

- Always preserve existing workers and saved jobs.
- Ask first before changing the entry, dependencies or deployment.
- Never commit secrets. Do use synthetic fixtures and keep private data out of chat.
