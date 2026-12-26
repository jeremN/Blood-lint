import { spawn } from 'node:child_process';
import start from './start.cjs';

/** Runs the native program and gives what it printed. */
export function capture(args, { input, cwd } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(start.binary(), args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
		const out = [];
		const err = [];
		child.stdout.on('data', (d) => out.push(d));
		child.stderr.on('data', (d) => err.push(d));
		child.on('error', reject);
		child.on('close', (code, signal) => {
			const why = start.refusal(code, signal);
			if (why) reject(new Error(why));
			else resolve({ code, stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString() });
		});
		child.stdin.on('error', () => {});
		child.stdin.end(input ?? '');
	});
}
