import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { filterReference } from '../packages/cli/src/agents.ts';
import { anthropicModel, buildPrompt, codeSpan, formatReport, normaliseMessage, parseArgs, runEval, summarise, writeReport } from '../scripts/eval-agent.ts';
import type { Model, Result } from '../scripts/eval-agent.ts';

const reference = readFileSync(new URL('../docs/llms.txt', import.meta.url), 'utf8');
const tasks = JSON.parse(readFileSync(new URL('../scripts/eval-agent-tasks.json', import.meta.url), 'utf8')) as Record<string, string[]>;

describe('eval-agent tasks', () => {
  it('has at least 30 distinct tasks for each target', () => {
    expect(Object.keys(tasks).sort()).toEqual(['angular', 'astro', 'html', 'react', 'svelte', 'vue']);
    for (const list of Object.values(tasks)) {
      expect(list.length).toBeGreaterThanOrEqual(30);
      expect(new Set(list).size).toBe(list.length);
    }
  });
});

describe('buildPrompt', () => {
  it('has the reference of the target and the task, and nothing else', () => {
    const { system, user } = buildPrompt(reference, 'vue', 'a login form');
    expect(system).toContain('## In a .vue file');
    expect(system).not.toContain('## In a .svelte file');
    expect(user).toContain('a login form');
    expect(user).toContain('No code fences');
    expect(system.endsWith(filterReference(reference, ['vue']))).toBe(true);
    expect(user.length).toBeLessThan(400);
  });

  it('gives html the server section', () => {
    expect(buildPrompt(reference, 'html', 'x').system).toContain('## On a server');
  });

  it('refuses an unknown target', () => {
    expect(() => buildPrompt(reference, 'nope', 'x')).toThrow(/Unknown target/);
  });
});

describe('normaliseMessage', () => {
  it('groups messages that differ in a quoted name or a position', () => {
    expect(normaliseMessage("Unknown element 'src'. Text must be quoted")).toBe(normaliseMessage("Unknown element 'alt'. Text must be quoted"));
    expect(normaliseMessage("Unknown element 'src'")).toBe('Unknown element X');
    expect(normaliseMessage('Write `items` on line 12')).toBe('Write X on line N');
  });

  it('keeps a quote that is not a name', () => {
    expect(normaliseMessage("A ' inside '…' text ends it")).toContain("A ' inside '…' text");
  });
});

describe('summarise', () => {
  const result = (target: string, answer: string, diagnostics: Result['diagnostics']): Result => ({ target, task: 't', answer, file: 'f', diagnostics });
  it('counts messages, answers and the pass rate of each target', () => {
    const e = { severity: 'error' as const, message: "Unknown element 'a'" };
    const e2 = { severity: 'error' as const, message: "Unknown element 'b'" };
    const w = { severity: 'warning' as const, message: 'Text must be quoted' };
    const { targets, messages } = summarise([
      result('svelte', 'one', [e, e2]),
      result('svelte', 'two', []),
      result('svelte', 'three', [w]),
      result('react', 'four', [e]),
    ]);
    expect(targets).toEqual([
      { target: 'svelte', answers: 3, passed: 2, clean: 1, passRate: 2 / 3 },
      { target: 'react', answers: 1, passed: 0, clean: 0, passRate: 0 },
    ]);
    expect(messages[0]).toMatchObject({ severity: 'error', message: 'Unknown element X', count: 3, answers: 2 });
    expect(messages[0].example.answer).toBe('one');
    expect(messages[1]).toMatchObject({ severity: 'warning', count: 1 });
  });
});

describe('parseArgs', () => {
  it('reads the options', () => {
    expect(parseArgs(['--target', 'vue', '--target', 'html', '--limit', '3', '--model', 'm', '--out', 'o', '--concurrency', '2', '--dry-run'])).toEqual({
      model: 'm',
      targets: ['vue', 'html'],
      limit: 3,
      concurrency: 2,
      out: 'o',
      dryRun: true,
    });
  });

  it('refuses a bad option', () => {
    expect(() => parseArgs(['--target', 'nope'])).toThrow(/Unknown target/);
    expect(() => parseArgs(['--limit', '0'])).toThrow(/positive/);
    expect(() => parseArgs(['--model'])).toThrow(/needs a value/);
    expect(() => parseArgs(['--x'])).toThrow(/Unknown option/);
  });
});

describe('runEval with a fake model', () => {
  const out = mkdtempSync(join(tmpdir(), 'braceml-eval-'));
  const prompts: string[] = [];
  // the task text says what the fake answers: the first two tasks of a target get a bad template, the third a good one
  const model: Model = async ({ system, user }) => {
    prompts.push(system + user);
    const bad = user.includes(`for the svelte target: ${tasks.svelte[0]}.`) || user.includes(`for the svelte target: ${tasks.svelte[1]}.`) || user.includes(`for the react target: ${tasks.react[0]}.`);
    return { text: bad ? 'p {name}' : "p 'ok'", inputTokens: 100, outputTokens: 5 };
  };

  it('writes answers, lints them with the CLI and counts the messages', async () => {
    const run = await runEval(
      { reference, tasks, targets: ['svelte', 'react'], limit: 3, concurrency: 2, out, cli: [process.execPath, '--import', 'tsx', 'packages/cli/src/index.ts'] },
      model,
    );
    expect(run.results).toHaveLength(6);
    expect(run.inputTokens).toBe(600);
    expect(run.outputTokens).toBe(30);
    expect(run.summary.targets).toEqual([
      { target: 'svelte', answers: 3, passed: 1, clean: 1, passRate: 1 / 3 },
      { target: 'react', answers: 3, passed: 2, clean: 2, passRate: 2 / 3 },
    ]);
    expect(run.summary.messages).toHaveLength(1);
    expect(run.summary.messages[0]).toMatchObject({ severity: 'error', count: 3, answers: 3 });
    expect(run.summary.messages[0].example.answer).toBe('p {name}');
    expect(readFileSync(join(out, 'answers', 'svelte-01.braceml'), 'utf8')).toBe('p {name}\n');
    // only the reference and the task go to the model
    expect(prompts).toHaveLength(6);
    expect(prompts.every((p) => !p.includes(out))).toBe(true);
  }, 60_000);

  it('writes report.json and report.md', async () => {
    const run = await runEval({ reference, tasks, targets: ['html'], limit: 1, out, cli: [process.execPath, '--import', 'tsx', 'packages/cli/src/index.ts'] }, async () => ({
      text: "```\np 'ok'\n```",
      inputTokens: 7,
      outputTokens: 3,
    }));
    writeReport(run, 'fake', out);
    const json = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'));
    expect(json).toMatchObject({ model: 'fake', inputTokens: 7, outputTokens: 3, targets: [{ target: 'html', answers: 1, passed: 1, clean: 0 }] });
    expect(json.messages[0].message).toBe('The answer is wrapped in a code fence');
    const md = readFileSync(join(out, 'report.md'), 'utf8');
    expect(md).toBe(formatReport(run, 'fake'));
    expect(md).toContain('| html | 1 | 1 (100%) | 0 |');
    expect(md).toContain('Tokens: 7 in, 3 out (10 in all).');
  }, 60_000);
});

describe('eval-agent robustness (audit 12-20 WP26)', () => {
  const cli = [process.execPath, '--import', 'tsx', 'packages/cli/src/index.ts'];

  it('runs a target given twice once', async () => {
    expect(parseArgs(['--target', 'html', '--target', 'html']).targets).toEqual(['html']);
    const out = mkdtempSync(join(tmpdir(), 'braceml-eval-'));
    let calls = 0;
    const run = await runEval({ reference, tasks, targets: ['html', 'html'], limit: 2, out, cli }, async () => {
      calls++;
      return { text: "p 'ok'", inputTokens: 1, outputTokens: 1 };
    });
    expect(calls).toBe(2);
    expect(run.results).toHaveLength(2);
  }, 60_000);

  it('keeps the answers already paid for when one model call fails', async () => {
    const out = mkdtempSync(join(tmpdir(), 'braceml-eval-'));
    let n = 0;
    const run = await runEval({ reference, tasks, targets: ['html'], limit: 3, concurrency: 1, out, cli }, async () => {
      if (++n === 2) throw new Error('socket hang up');
      return { text: "p 'ok'", inputTokens: 10, outputTokens: 1 };
    });
    expect(run.results).toHaveLength(3);
    expect(run.inputTokens).toBe(20);
    const failed = run.results.filter((r) => r.diagnostics.some((d) => d.message.includes('socket hang up')));
    expect(failed).toHaveLength(1);
    expect(run.summary.targets[0]).toMatchObject({ answers: 3, passed: 2 });
  }, 60_000);

  it('gives every API call a timeout', async () => {
    const seen: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      seen.push(init.signal);
      return new Response(JSON.stringify({ content: [{ type: 'text', text: 'x' }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
    });
    try {
      const reply = await anthropicModel('k', 'm')({ system: 's', user: 'u' });
      expect(reply.text).toBe('x');
      expect(seen[0]).toBeInstanceOf(AbortSignal);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('writes a message with a backtick or a bar as a code span that holds', () => {
    expect(codeSpan('plain')).toBe('`plain`');
    expect(codeSpan('a | b')).toBe('`a | b`');
    expect(codeSpan('use `x` here')).toBe('`` use `x` here ``');
    expect(codeSpan('``')).toBe('``` `` ```');
    const run = { results: [], inputTokens: 0, outputTokens: 0, summary: { targets: [], messages: [{ severity: 'error' as const, message: 'bad `|` here', count: 1, answers: 1, example: { target: 'html', task: 't', answer: 'a' } }] } };
    expect(formatReport(run, 'm')).toContain('1. error: `` bad `|` here `` (1 times in 1 answers)');
  });
});
