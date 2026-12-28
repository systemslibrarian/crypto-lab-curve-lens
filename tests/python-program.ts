/**
 * Plays one of the page's Python programs against the page's own TypeScript game.
 * Python runs as a separate process; every oracle call crosses as one line of JSON.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import type { StudentOutcome } from 'crypto-lab-hidden-bit/experiments';
import { createDlogChallenge, type DlogMode, type DlogPlatform } from '../src/dlog-challenge';

export const kitFile = (name: string): string =>
  readFileSync(new URL(`../python/${name}`, import.meta.url), 'utf8');

const BRIDGE = `
import json, sys

def ask(name, argument):
    print(json.dumps([name, argument]), flush=True)
    return json.loads(sys.stdin.readline())

class Oracle:
    def info(self, argument):
        return ask("info", argument)
    def add(self, argument):
        return ask("add", argument)

program = {}
exec(compile(json.loads(sys.stdin.readline()), "<program>", "exec"), program)
print(json.dumps(["return", program["recover"](Oracle())]), flush=True)
`;

export async function playPython(
  mode: DlogMode,
  file: string,
  platform: DlogPlatform,
): Promise<StudentOutcome> {
  const game = await createDlogChallenge(mode, platform);
  const python = spawn('python3', ['-c', BRIDGE], { stdio: ['pipe', 'pipe', 'inherit'] });
  const send = (value: unknown): void => void python.stdin.write(`${JSON.stringify(value)}\n`);
  try {
    // Without python3 on this machine the test fails here. It is never skipped.
    await new Promise<void>((resolve, reject) => {
      python.once('spawn', resolve);
      python.once('error', reject);
    });
    send(kitFile(file));
    for await (const line of createInterface({ input: python.stdout })) {
      const [name, value] = JSON.parse(line) as ['info' | 'add' | 'return', unknown];
      if (name === 'return') return await game.finish(game.parseResult(value));
      send(await game.oracles[name](value));
    }
    throw new Error(`${file} ended without an answer.`);
  } finally {
    python.kill();
  }
}
