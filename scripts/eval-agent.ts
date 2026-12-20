/**
 * Measures how well a model writes BraceML from docs/llms.txt alone (roadmap 30 step 8). Optional: it is not part of
 * `pnpm test` or CI, and it spends tokens of the Anthropic API.
 *
 *   ANTHROPIC_API_KEY=... pnpm eval:agent [--model <id>] [--target <name>]... [--limit <n>] [--concurrency <n>] [--out <dir>]
 *   pnpm eval:agent --dry-run     prints the prompts and calls nothing
 *
 * For each task (scripts/eval-agent-tasks.json) and target the model gets the reference of that target and the task, and
 * nothing else. Its answer goes through `braceml lint --json` (the built CLI), and the report counts each message.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AGENT_TARGETS, filterReference } from '../packages/cli/src/agents.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const EVAL_TARGETS = ['svelte', 'react', 'vue', 'angular', 'html', 'astro'];
export const DEFAULT_MODEL = 'claude-sonnet-5-5';
export const TOP = 20;

/** what the answer is: the same text the reference shows for the target */
const WHERE: Record<string, string> = {
  svelte: 'the BraceML inside the `<template lang="braceml">` block of a .svelte file',
  react: 'the BraceML between the backticks of braceml`…` in a .jsx or .tsx file',
  vue: 'the BraceML inside the `<template lang="braceml">` block of a .vue file',
  angular: 'the BraceML of an x.component.braceml file',
  html: 'the BraceML of a server view or component file (a .braceml file rendered to HTML)',
  astro: 'the BraceML inside the `<template lang="braceml">` block of an .astro file',
};

export interface Prompt {
  system: string;
  user: string;
}

export interface ModelReply {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

/** the model, as a function: the real one calls the API, a test passes a fake */
export type Model = (prompt: Prompt) => Promise<ModelReply>;

export interface Diagnostic {
  severity: 'error' | 'warning';
  message: string;
}

export interface Result {
  target: string;
  task: string;
  answer: string;
  file: string;
  diagnostics: Diagnostic[];
}

export interface MessageCount {
  severity: 'error' | 'warning';
  /** the message with quoted names replaced */
  message: string;
  /** how many times it was reported */
  count: number;
  /** in how many answers */
  answers: number;
  example: { target: string; task: string; answer: string };
}

export interface TargetSummary {
  target: string;
  answers: number;
  /** answers with no error (warnings allowed) */
  passed: number;
  /** answers with no error and no warning */
  clean: number;
  passRate: number;
}

export interface Summary {
  targets: TargetSummary[];
  /** every message, most frequent first */
  messages: MessageCount[];
}

/** The model gets the reference of the target and the task, and nothing else. */
export function buildPrompt(reference: string, target: string, task: string): Prompt {
  if (!Object.hasOwn(WHERE, target)) throw new Error(`Unknown target '${target}': use ${EVAL_TARGETS.join(', ')}.`);
  return {
    system: `You write templates in BraceML. This is the whole reference of the language:\n\n${filterReference(reference, [target])}`,
    user:
      `Write a BraceML template for this task, for the ${target} target: ${task}.\n\n` +
      `Answer with only the template, which is ${WHERE[target]}. No code fences, no explanation, no surrounding component code.`,
  };
}

/** Groups equal mistakes: a quoted name (`'src'`, "x", `y`) becomes X, and a line or column number N. */
export function normaliseMessage(message: string): string {
  return message
    .replace(/'[\w$.:@#-]+'|"[\w$.:@#-]+"|`[\w$.:@#-]+`/g, 'X')
    .replace(/\b(line|column) \d+/gi, '$1 N')
    .trim();
}

/** Counts of the messages of all results, and the pass rate of each target. */
export function summarise(results: Result[]): Summary {
  const byTarget = new Map<string, TargetSummary>();
  const byMessage = new Map<string, MessageCount>();
  for (const r of results) {
    const t = byTarget.get(r.target) ?? { target: r.target, answers: 0, passed: 0, clean: 0, passRate: 0 };
    byTarget.set(r.target, t);
    t.answers++;
    if (!r.diagnostics.some((d) => d.severity === 'error')) t.passed++;
    if (!r.diagnostics.length) t.clean++;
    const seen = new Set<string>();
    for (const d of r.diagnostics) {
      const key = `${d.severity}\0${normaliseMessage(d.message)}`;
      let m = byMessage.get(key);
      if (!m) {
        m = { severity: d.severity, message: normaliseMessage(d.message), count: 0, answers: 0, example: { target: r.target, task: r.task, answer: r.answer } };
        byMessage.set(key, m);
      }
      m.count++;
      if (!seen.has(key)) m.answers++;
      seen.add(key);
    }
  }
  const targets = [...byTarget.values()].map((t) => ({ ...t, passRate: t.answers ? t.passed / t.answers : 0 }));
  const messages = [...byMessage.values()].sort((a, b) => b.count - a.count || a.message.localeCompare(b.message));
  return { targets, messages };
}

export interface EvalOptions {
  /** the text of docs/llms.txt */
  reference: string;
  /** target -> task descriptions */
  tasks: Record<string, string[]>;
  /** targets to run; all of the tasks file when empty */
  targets?: string[];
  /** tasks per target; all when absent */
  limit?: number;
  concurrency?: number;
  out: string;
  /** the command that runs the CLI: node and the path of its script */
  cli?: string[];
  onProgress?: (done: number, total: number) => void;
}

export interface EvalRun {
  results: Result[];
  summary: Summary;
  inputTokens: number;
  outputTokens: number;
}

const FENCE = /^```[\w-]*\n([\s\S]*?)\n```\s*$/;

function runLint(cli: string[], file: string, target: string): Promise<Diagnostic[]> {
  return new Promise((done) => {
    // the CLI exits 1 on an error and still prints the JSON
    execFile(cli[0], [...cli.slice(1), 'lint', file, '--json', '-t', target], { encoding: 'utf8', maxBuffer: 16 << 20 }, (_err, stdout, stderr) => {
      try {
        const found = JSON.parse(stdout) as { severity: 'error' | 'warning'; message: string }[];
        done(found.map(({ severity, message }) => ({ severity, message })));
      } catch {
        const why = (stderr || stdout).trim().split('\n')[0] || 'no output';
        done([{ severity: 'error', message: `braceml lint failed: ${why}` }]);
      }
    });
  });
}

/** Asks the model for every task, lints the answers and summarises. Writes each answer to `out/answers`; the report files are written by `writeReport`. */
export async function runEval(options: EvalOptions, model: Model): Promise<EvalRun> {
  const cli = options.cli ?? [process.execPath, join(root, 'packages/cli/dist/index.js')];
  // a target given twice would run twice and two workers would write the same answer files
  const names = [...new Set(options.targets?.length ? options.targets : Object.keys(options.tasks))];
  const jobs: { target: string; task: string; n: number }[] = [];
  for (const target of names) {
    if (!Object.hasOwn(options.tasks, target)) throw new Error(`No tasks for target '${target}'.`);
    options.tasks[target].slice(0, options.limit).forEach((task, i) => jobs.push({ target, task, n: i + 1 }));
  }
  const answers = join(options.out, 'answers');
  mkdirSync(answers, { recursive: true });
  const results: Result[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const { target, task, n } = jobs[next++];
      const file = join(answers, `${target}-${String(n).padStart(2, '0')}.braceml`);
      let reply: ModelReply;
      try {
        reply = await model(buildPrompt(options.reference, target, task));
      } catch (err) {
        // one failed call must not lose the answers already paid for
        const message = `The model call failed: ${err instanceof Error ? err.message : String(err)}`;
        results.push({ target, task, answer: '', file, diagnostics: [{ severity: 'error', message }] });
        options.onProgress?.(++done, jobs.length);
        continue;
      }
      inputTokens += reply.inputTokens;
      outputTokens += reply.outputTokens;
      let answer = reply.text.trim();
      const extra: Diagnostic[] = [];
      const fenced = FENCE.exec(answer);
      if (fenced) {
        answer = fenced[1];
        extra.push({ severity: 'warning', message: 'The answer is wrapped in a code fence' });
      }
      writeFileSync(file, answer + '\n');
      const diagnostics = answer ? await runLint(cli, file, target) : [{ severity: 'error' as const, message: 'The answer is empty' }];
      results.push({ target, task, answer, file, diagnostics: [...extra, ...diagnostics] });
      options.onProgress?.(++done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.concurrency ?? 4) }, worker));
  results.sort((a, b) => names.indexOf(a.target) - names.indexOf(b.target) || a.file.localeCompare(b.file));
  return { results, summary: summarise(results), inputTokens, outputTokens };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** Text as a Markdown code span: the fence is longer than any run of backticks inside, so a backtick can't end it. */
export function codeSpan(s: string): string {
  const text = s.replaceAll('\n', ' ');
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length));
  const fence = '`'.repeat(longest + 1);
  return longest || /^ .* $/.test(text) ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

/** The report as text for a terminal and as report.md. */
export function formatReport(run: EvalRun, model: string): string {
  const { summary } = run;
  const lines = [`# BraceML eval: ${model}`, '', '| Target | Answers | No error | No error or warning |', '|---|---|---|---|'];
  for (const t of summary.targets) lines.push(`| ${t.target} | ${t.answers} | ${t.passed} (${pct(t.passRate)}) | ${t.clean} |`);
  lines.push('', `## Top ${Math.min(TOP, summary.messages.length)} messages`, '');
  if (!summary.messages.length) lines.push('No message.');
  summary.messages.slice(0, TOP).forEach((m, i) => {
    lines.push(`${i + 1}. ${m.severity}: ${codeSpan(m.message)} (${m.count} times in ${m.answers} answers)`);
    lines.push(`   Example, ${m.example.target}, "${m.example.task}":`, '', ...m.example.answer.split('\n').map((l) => `       ${l}`), '');
  });
  lines.push(`Tokens: ${run.inputTokens} in, ${run.outputTokens} out (${run.inputTokens + run.outputTokens} in all).`, '');
  return lines.join('\n');
}

export function writeReport(run: EvalRun, model: string, out: string): void {
  mkdirSync(out, { recursive: true });
  const json = { model, date: new Date().toISOString(), inputTokens: run.inputTokens, outputTokens: run.outputTokens, ...run.summary, results: run.results };
  writeFileSync(join(out, 'report.json'), JSON.stringify(json, null, 2) + '\n');
  writeFileSync(join(out, 'report.md'), formatReport(run, model));
}

/** The Anthropic Messages API with plain fetch; the system text (the reference) is marked cacheable. */
export function anthropicModel(apiKey: string, model: string, timeoutMs = 120_000): Model {
  return async ({ system, user }) => {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: user }],
        }),
      });
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      if (!res.ok) throw new Error(`The API answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const body = (await res.json()) as {
        content: { type: string; text?: string }[];
        usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
      };
      const u = body.usage ?? {};
      return {
        text: body.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join(''),
        inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
        outputTokens: u.output_tokens ?? 0,
      };
    }
  };
}

interface Args {
  model: string;
  targets: string[];
  limit?: number;
  concurrency: number;
  out: string;
  dryRun: boolean;
}

export function parseArgs(argv: string[]): Args {
  const args: Args = { model: DEFAULT_MODEL, targets: [], concurrency: 4, out: '.braceml/eval', dryRun: false };
  const value = (i: number) => {
    if (i >= argv.length) throw new Error(`${argv[i - 1]} needs a value.`);
    return argv[i];
  };
  const count = (flag: string, text: string) => {
    if (!/^[1-9]\d*$/.test(text)) throw new Error(`${flag} needs a positive number.`);
    return Number(text);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--model') args.model = value(++i);
    else if (a === '--target') {
      const t = value(++i);
      if (!args.targets.includes(t)) args.targets.push(t);
    }
    else if (a === '--limit') args.limit = count(a, value(++i));
    else if (a === '--concurrency') args.concurrency = count(a, value(++i));
    else if (a === '--out') args.out = value(++i);
    else if (a === '--dry-run') args.dryRun = true;
    else throw new Error(`Unknown option '${a}'.`);
  }
  for (const t of args.targets) if (!EVAL_TARGETS.includes(t)) throw new Error(`Unknown target '${t}': use ${EVAL_TARGETS.join(', ')}.`);
  return args;
}

async function main(): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error((err as Error).message);
    return 2;
  }
  const reference = readFileSync(join(root, 'docs/llms.txt'), 'utf8');
  const tasks = JSON.parse(readFileSync(join(root, 'scripts/eval-agent-tasks.json'), 'utf8')) as Record<string, string[]>;
  const names = args.targets.length ? args.targets : EVAL_TARGETS;
  if (!names.every((t) => AGENT_TARGETS.includes(t))) throw new Error('A target of the eval is not a target of the agents command.');

  if (args.dryRun) {
    console.log(`Dry run: no model is called. Model ${args.model}, targets ${names.join(', ')}, ${args.limit ?? 'all'} tasks per target.`);
    for (const target of names) {
      const list = tasks[target].slice(0, args.limit);
      const first = buildPrompt(reference, target, list[0] ?? '');
      console.log(`\n=== ${target}: system prompt for all ${list.length} tasks (${first.system.length} characters, about ${Math.round(first.system.length / 4)} tokens) ===\n`);
      console.log(first.system);
      list.forEach((task, i) => console.log(`\n--- ${target} task ${i + 1} ---\n${buildPrompt(reference, target, task).user}`));
    }
    return 0;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY is not set. The eval calls the Anthropic API and costs tokens; set the key, or use --dry-run to see the prompts.');
    return 2;
  }
  const script = join(root, 'packages/cli/dist/index.js');
  try {
    readFileSync(script);
  } catch {
    console.error('The CLI is not built. Run `pnpm --filter @braceml/cli build` first.');
    return 2;
  }
  const jobs = names.reduce((n, t) => n + tasks[t].slice(0, args.limit).length, 0);
  console.log(`Asking ${args.model} for ${jobs} templates (${names.join(', ')}), ${args.concurrency} at a time.`);
  const run = await runEval(
    { reference, tasks, targets: names, limit: args.limit, concurrency: args.concurrency, out: resolve(args.out), onProgress: (d, t) => process.stdout.write(`\r${d}/${t}`) },
    anthropicModel(apiKey, args.model),
  );
  console.log('\n');
  writeReport(run, args.model, resolve(args.out));
  console.log(formatReport(run, args.model));
  console.log(`Wrote report.md, report.json and answers/ in ${args.out}.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
