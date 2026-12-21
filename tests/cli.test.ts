import { spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { describe, expect, it } from 'vitest';
import { groupReasons, setupSteps, unifiedDiff } from '../packages/cli/src/migrate.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (...args: string[]) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', ...args], {
    cwd: root,
    encoding: 'utf8',
    // pnpm sets NODE_PATH for its scripts, which would find packages from any folder
    env: { ...process.env, NODE_PATH: '' },
  });

describe('braceml CLI with a missing input file', () => {
  it.each([
    [['missing.braceml'], 'missing.braceml'],
    [['fmt', 'missing.braceml'], 'missing.braceml'],
    [['convert', 'missing.html'], 'missing.html'],
  ])('braceml %j prints one line and exits 1', (args, file) => {
    const { status, stderr } = run(...args);
    expect(status).toBe(1);
    expect(stderr.trim()).toBe(`Can't read '${file}': file not found.`);
  });

  it('still surfaces other read errors', () => {
    const { status, stderr } = run('packages');
    expect(status).not.toBe(0);
    expect(stderr).toContain('EISDIR');
    expect(stderr).not.toContain("Can't read");
  });
});

describe('braceml and a template that compiles into something else than it says', () => {
  const file = (text: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-lint-'));
    const path = join(dir, 'a.braceml');
    writeFileSync(path, text);
    return path;
  };

  it('prints the warning to stderr with the file, line, column and a code frame, and exits 0', () => {
    const path = file("div {\n  p Hello world\n}\n");
    const { status, stdout, stderr } = run(path, '-t', 'svelte');
    expect(status).toBe(0);
    expect(stdout).toBe('<div>\n  <p Hello world></p>\n</div>\n');
    expect(stderr).toContain(`Warning: Text must be quoted`);
    expect(stderr).toContain(`(${path}:2:5)`);
    expect(stderr).toContain('> 2 |   p Hello world');
    expect(stderr).toContain('^^^^^');
  });

  it('prints nothing for a valid template', () => {
    const path = file("p 'Hello world'\n");
    const { status, stdout, stderr } = run(path, '-t', 'react');
    expect(status).toBe(0);
    expect(stdout).not.toBe('');
    expect(stderr).toBe('');
  });

  it('warns with the target in mind: a pipe is a filter mistake except in angular', () => {
    const path = file("p '{body | truncate(10)}'\n");
    expect(run(path, '-t', 'svelte').stderr).toContain('A filter is written');
    expect(run(path, '-t', 'angular').stderr).toBe('');
  });

  it('build prints the warnings of each template, and still writes the file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    writeFileSync(join(dir, 'a.component.braceml'), "div className=x\n");
    const { status, stderr } = run('build', dir, '-t', 'angular');
    expect(status).toBe(0);
    expect(stderr).toContain("Warning: 'className' is the React name");
    expect(stderr).toContain(`${join(dir, 'a.component.braceml')}:1:5`);
    expect(existsSync(join(dir, 'a.component.html'))).toBe(true);
  });
});

describe('braceml and a file with several errors', () => {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-errors-'));
  const two = join(dir, 'two.braceml');
  writeFileSync(two, 'div {\n  p {foo}\n  img {src}\n}\n');
  const many = join(dir, 'many.braceml');
  writeFileSync(many, Array.from({ length: 23 }, () => 'p {foo}').join('\n') + '\n');

  it.each([['html'], ['svelte'], ['react'], ['angular'], ['vue'], ['astro']])('prints every error, each with a frame, for -t %s', (target) => {
    const { status, stdout, stderr } = run(two, '-t', target);
    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain(`${two}:2:`);
    expect(stderr).toContain(`${two}:3:`);
    expect(stderr).toContain('> 2 |');
    expect(stderr).toContain('> 3 |');
  });

  it('prints every error with --module', () => {
    const { status, stderr } = run(two, '--module');
    expect(status).toBe(1);
    expect(stderr).toContain(`${two}:2:`);
    expect(stderr).toContain(`${two}:3:`);
  });

  it('prints 20 errors at most, and counts the rest', () => {
    const { status, stderr } = run(many, '-t', 'html');
    expect(status).toBe(1);
    expect(stderr).toContain(`${many}:20:`);
    expect(stderr).not.toContain(`${many}:21:`);
    expect(stderr).toContain('3 more errors');
  });

  // fmt accepts any tag, so its errors are others
  const dup = join(dir, 'dup.braceml');
  writeFileSync(dup, 'div {\n  a#home id=x\n  b#top id=y\n}\n');

  it('fmt prints every error', () => {
    const { status, stderr } = run('fmt', dup);
    expect(status).toBe(1);
    expect(stderr).toContain(`${dup}:2:`);
    expect(stderr).toContain(`${dup}:3:`);
  });

  it('fmt prints every error of a template in a .svelte file', () => {
    const svelte = join(dir, 'a.svelte');
    writeFileSync(svelte, '<script>let a;</script>\n\n<template lang="braceml">\n  a#home id=x\n  b#top id=y\n</template>\n');
    const { status, stderr } = run('fmt', svelte);
    expect(status).toBe(1);
    expect(stderr).toContain(`${svelte}:4:`);
    expect(stderr).toContain(`${svelte}:5:`);
  });

  it('build prints every error of a template', () => {
    const b = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    writeFileSync(join(b, 'a.component.braceml'), 'p {foo}\nimg {src}\n');
    const { status, stderr } = run('build', b, '-t', 'angular');
    expect(status).toBe(1);
    expect(stderr).toContain('a.component.braceml:1:');
    expect(stderr).toContain('a.component.braceml:2:');
  });

  it('prints one error as before, with the hint for an unknown element', () => {
    const one = join(dir, 'one.braceml');
    writeFileSync(one, 'foo-bar\nwidget\n');
    const { status, stderr } = run(one, '-t', 'html');
    expect(status).toBe(1);
    expect(stderr).not.toContain('more error');
    expect(stderr.match(/Unknown element/g)).toHaveLength(1);
  });
});

describe('braceml build', () => {
  it('writes x.component.html next to each x.component.braceml', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    mkdirSync(join(dir, 'app'));
    writeFileSync(join(dir, 'app', 'list.component.braceml'), "ul { each xs as x { li '{x}' } }\n");
    writeFileSync(join(dir, 'app', 'notes.braceml'), "p 'not a component'\n");
    const { status } = run('build', dir, '-t', 'angular');
    expect(status).toBe(0);
    expect(readFileSync(join(dir, 'app', 'list.component.html'), 'utf8')).toBe(
      '<ul>\n  @for (x of xs; track $index) {\n    <li>{{ x }}</li>\n  }\n</ul>\n',
    );
    expect(existsSync(join(dir, 'app', 'notes.html'))).toBe(false);
  });

  it('--watch rebuilds a file once for a burst of changes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    const file = join(dir, 'a.component.braceml');
    writeFileSync(file, "p 'one'\n");
    const child = spawn(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', 'build', dir, '-t', 'angular', '--watch'], { cwd: root, env: { ...process.env, NODE_PATH: '' } });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    const until = async (done: () => boolean) => {
      for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 50));
    };
    try {
      await until(() => out.includes('Watching'));
      const wrote = () => out.split('Wrote ').length - 1;
      expect(wrote()).toBe(1);
      for (const text of ['two', 'three', 'four']) {
        writeFileSync(file, `p '${text}'\n`);
        await new Promise((r) => setTimeout(r, 5));
      }
      await until(() => wrote() > 1);
      await new Promise((r) => setTimeout(r, 600));
      expect(wrote()).toBe(2);
      expect(readFileSync(join(dir, 'a.component.html'), 'utf8')).toBe('<p>four</p>\n');
    } finally {
      child.kill();
    }
  }, 30_000);

  it('writes a source map next to each output with --source-map, and no comment', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    const source = "ul {\n  li title={name} 'x'\n}\n";
    writeFileSync(join(dir, 'list.component.braceml'), source);
    expect(run('build', dir, '-t', 'angular', '--source-map').status).toBe(0);
    const html = readFileSync(join(dir, 'list.component.html'), 'utf8');
    expect(html).toBe('<ul>\n  <li [title]="name">x</li>\n</ul>\n');
    const map = JSON.parse(readFileSync(join(dir, 'list.component.html.map'), 'utf8'));
    expect(map).toMatchObject({ version: 3, file: 'list.component.html', sources: ['list.component.braceml'], sourcesContent: [source] });
    const column = html.split('\n')[1].indexOf('name');
    expect(originalPositionFor(new TraceMap(map), { line: 2, column })).toMatchObject({ line: 2, column: source.split('\n')[1].indexOf('name') });
  });

  it('reads the project\'s components once, not once per template', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    const marker = join(dir, 'marker.ts');
    writeFileSync(marker, "@Component({ selector: 'app-x' })\nexport class X {}\n");
    for (let i = 0; i < 8; i++) writeFileSync(join(dir, `t${i}.component.braceml`), "p 'x'\n");
    // a preload that counts the reads of the marker file; fs.readFileSync is replaced before the CLI loads
    const log = join(dir, 'reads.log');
    const preload = join(dir, 'count-reads.cjs');
    writeFileSync(
      preload,
      `const fs = require('node:fs');
const read = fs.readFileSync;
fs.readFileSync = function (path, ...rest) {
  if (typeof path === 'string' && path.endsWith('marker.ts')) fs.appendFileSync(${JSON.stringify(log)}, 'x');
  return read.call(this, path, ...rest);
};
`,
    );
    const { status } = spawnSync(process.execPath, ['--require', preload, '--import', 'tsx', 'packages/cli/src/index.ts', 'build', dir, '-t', 'angular'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, NODE_PATH: '' },
    });
    expect(status).toBe(0);
    expect(existsSync(join(dir, 't7.component.html'))).toBe(true);
    expect(readFileSync(log, 'utf8')).toBe('x');
  });

  it('writes no source map without the option', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    writeFileSync(join(dir, 'a.component.braceml'), "p 'x'\n");
    expect(run('build', dir, '-t', 'angular').status).toBe(0);
    expect(existsSync(join(dir, 'a.component.html.map'))).toBe(false);
  });

  it('reports an error per file and exits 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-build-'));
    writeFileSync(join(dir, 'bad.component.braceml'), 'Card\n');
    const { status, stderr } = run('build', dir, '-t', 'angular');
    expect(status).toBe(1);
    expect(stderr).toContain('Angular templates use its selector');
  });

  it('needs the angular target', () => {
    const { status, stderr } = run('build', '.');
    expect(status).toBe(1);
    expect(stderr.trim()).toBe('braceml build works only with -t angular.');
  });
});

describe('braceml -t with a name that is an Object.prototype member', () => {
  it.each(['toString', 'valueOf', 'constructor', '__proto__', 'hasOwnProperty'])('says "Unknown target" for -t %s and prints nothing', (name) => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-target-'));
    writeFileSync(join(dir, 'page.braceml'), "p 'x'\n");
    const { status, stdout, stderr } = run(join(dir, 'page.braceml'), '-t', name);
    expect(stderr.trim()).toBe(`Unknown target '${name}'. Use html, svelte, react, angular, vue or astro.`);
    expect(status).toBe(1);
    expect(stdout).toBe('');
  });
});

describe('braceml -t astro', () => {
  it('compiles a file to Astro markup', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-astro-'));
    writeFileSync(join(dir, 'list.braceml'), "ul { each posts as post { li '{post.title}' } }\n");
    const { status, stdout } = run(join(dir, 'list.braceml'), '-t', 'astro');
    expect(status).toBe(0);
    expect(stdout).toBe('<ul>\n  {Array.from(posts ?? [], (post) => (\n    <li>{post.title}</li>\n  ))}\n</ul>\n');
  });
});

describe('braceml classes', () => {
  it('writes every class of the templates under a folder, and only when the list changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-classes-'));
    mkdirSync(join(dir, 'src'));
    mkdirSync(join(dir, 'node_modules'));
    writeFileSync(join(dir, 'src', 'a.braceml'), "ul.flex.gap-2 { li.px-4.py-2 class='font-bold' 'x' }\n");
    writeFileSync(join(dir, 'src', 'b.svelte'), '<template lang="braceml">\n  p.text-sm class={on && \'underline\'}\n</template>\n');
    writeFileSync(join(dir, 'node_modules', 'c.braceml'), '.ignored\n');
    const first = run('classes', dir);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Wrote 7 classes');
    const file = join(dir, '.braceml', 'classes.txt');
    expect(readFileSync(file, 'utf8')).toBe('flex\nfont-bold\ngap-2\npx-4\npy-2\ntext-sm\nunderline\n');
    expect(run('classes', dir).stdout).toBe('');
  });
});

/** a file symlink needs a privilege on Windows: the tests that need one run where it can be made */
const canLink = (() => {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-canlink-'));
  try {
    writeFileSync(join(dir, 'a'), 'x');
    symlinkSync(join(dir, 'a'), join(dir, 'b'), 'file');
    return true;
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})();

describe('braceml copy-jsx', () => {
  const component = "import { braceml } from '@braceml/react';\nexport const Hi = ({ t }) => braceml`\n  h1 '{t(\"greeting\")}'\n`;\n";
  function folder(files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-copy-'));
    mkdirSync(join(dir, 'src', 'ui'), { recursive: true });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, 'src', name), text);
    return { src: join(dir, 'src'), out: join(dir, 'out') };
  }

  it('copies a folder with every template compiled to JSX, and again over its own copy', () => {
    const { src, out } = folder({ 'ui/Hi.jsx': component, 'keys.js': "export const key = 'x';\n" });
    const first = run('copy-jsx', src, '-o', out);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('1 template file compiled');
    expect(readFileSync(join(out, 'ui', 'Hi.jsx'), 'utf8')).toContain('<h1>{t("greeting")}</h1>');
    expect(readFileSync(join(out, 'keys.js'), 'utf8')).toBe("export const key = 'x';\n");
    expect(readFileSync(join(src, 'ui', 'Hi.jsx'), 'utf8')).toBe(component);
    expect(run('copy-jsx', src, '-o', out).status).toBe(0);
  });

  it('deletes nothing it did not write', () => {
    const { src, out } = folder({ 'ui/Hi.jsx': component });
    mkdirSync(out);
    writeFileSync(join(out, 'mine.txt'), 'keep');
    const refused = run('copy-jsx', src, '-o', out);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('was not written by braceml copy-jsx');
    expect(readFileSync(join(out, 'mine.txt'), 'utf8')).toBe('keep');
    for (const inside of [src, join(src, 'copy'), join(src, '..')]) {
      expect(run('copy-jsx', src, '-o', inside).status).toBe(1);
    }
    expect(readFileSync(join(src, 'ui', 'Hi.jsx'), 'utf8')).toBe(component);
  });

  it.runIf(process.platform === 'win32')('sees an output folder inside the source whatever the case', () => {
    const { src } = folder({ 'ui/Hi.jsx': component });
    const inside = join(src, '..', 'SRC', 'x');
    const refused = run('copy-jsx', src, '-o', inside);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("can't be inside");
    expect(existsSync(inside)).toBe(false);
  });

  it('skips .git, dist, build and node_modules, but copies a folder that is itself called build', () => {
    const { src, out } = folder({ 'keys.js': 'x' });
    for (const name of ['.git', 'dist', 'build', 'node_modules']) {
      mkdirSync(join(src, name));
      writeFileSync(join(src, name, 'big.js'), 'x');
    }
    expect(run('copy-jsx', src, '-o', out).status).toBe(0);
    expect(existsSync(join(out, 'keys.js'))).toBe(true);
    for (const name of ['.git', 'dist', 'build', 'node_modules']) expect(existsSync(join(out, name))).toBe(false);
    const inner = join(src, 'build');
    expect(run('copy-jsx', inner, '-o', out).status).toBe(0);
    expect(existsSync(join(out, 'big.js'))).toBe(true);
  });

  // a link in the folder is not carried into the copy: the copy holds regular files only, so nothing it writes goes through one
  describe('and a link in the folder', () => {
    function withOutside() {
      const { src, out } = folder({ 'ui/Hi.jsx': component, 'keys.js': "export const key = 'x';\n" });
      const outside = mkdtempSync(join(tmpdir(), 'braceml-outside-'));
      return { src, out, outside };
    }

    it('does not write through a link to a folder, and leaves it out of the copy', () => {
      const { src, out, outside } = withOutside();
      writeFileSync(join(outside, 'Secret.tsx'), component);
      writeFileSync(join(outside, '.gitignore'), 'keep\n');
      symlinkSync(outside, join(src, 'linked'), 'junction');
      const { status } = run('copy-jsx', src, '-o', out);
      expect(status).toBe(0);
      expect(readFileSync(join(outside, 'Secret.tsx'), 'utf8')).toBe(component);
      expect(readFileSync(join(outside, '.gitignore'), 'utf8')).toBe('keep\n');
      expect(existsSync(join(out, 'linked'))).toBe(false);
      expect(readFileSync(join(out, 'ui', 'Hi.jsx'), 'utf8')).toContain('<h1>');
      expect(run('copy-jsx', src, '-o', out).status).toBe(0);
      expect(readFileSync(join(outside, 'Secret.tsx'), 'utf8')).toBe(component);
    });

    it.skipIf(!canLink)('does not overwrite the target of a linked .tsx', () => {
      const { src, out, outside } = withOutside();
      writeFileSync(join(outside, 'Secret.tsx'), component);
      symlinkSync(join(outside, 'Secret.tsx'), join(src, 'Linked.tsx'), 'file');
      expect(run('copy-jsx', src, '-o', out).status).toBe(0);
      expect(readFileSync(join(outside, 'Secret.tsx'), 'utf8')).toBe(component);
      expect(existsSync(join(out, 'Linked.tsx'))).toBe(false);
    });

    it.skipIf(!canLink)('does not overwrite the target of a linked .gitignore, and writes its own marker', () => {
      const { src, out, outside } = withOutside();
      writeFileSync(join(outside, 'ignore'), 'keep\n');
      symlinkSync(join(outside, 'ignore'), join(src, '.gitignore'), 'file');
      expect(run('copy-jsx', src, '-o', out).status).toBe(0);
      expect(readFileSync(join(outside, 'ignore'), 'utf8')).toBe('keep\n');
      expect(lstatSync(join(out, '.gitignore')).isFile()).toBe(true);
      expect(readFileSync(join(out, '.gitignore'), 'utf8')).toContain('written by braceml copy-jsx');
    });
  });

  // a junction needs no privilege on Windows, so this runs everywhere
  describe('and a source folder that is itself a link', () => {
    const snapshot = (dir: string) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .sort()
        .map((name) => (lstatSync(join(dir, name)).isFile() ? `${name}=${readFileSync(join(dir, name), 'utf8')}` : name));

    function linked() {
      const { src: real, out } = folder({ 'ui/Hi.jsx': component, 'keys.js': "export const key = 'x';\n" });
      writeFileSync(join(real, 'App.tsx'), component);
      writeFileSync(join(real, '.gitignore'), 'keep\n');
      const holder = mkdtempSync(join(tmpdir(), 'braceml-link-'));
      const link = join(holder, 'link');
      symlinkSync(real, link, 'junction');
      return { real, link, out };
    }

    it('copies it as a real folder and changes nothing in the real source', () => {
      const { real, link, out } = linked();
      const before = snapshot(real);
      const { status } = run('copy-jsx', link, '-o', out);
      expect(status).toBe(0);
      expect(snapshot(real)).toEqual(before);
      expect(lstatSync(out).isSymbolicLink()).toBe(false);
      expect(readFileSync(join(out, 'App.tsx'), 'utf8')).toContain('<h1>');
      expect(readFileSync(join(out, '.gitignore'), 'utf8')).toContain('written by braceml copy-jsx');
      expect(run('copy-jsx', link, '-o', out).status).toBe(0);
      expect(snapshot(real)).toEqual(before);
    });

    it('refuses an output that is inside the real source through the link', () => {
      const { real, link } = linked();
      const before = snapshot(real);
      const refused = run('copy-jsx', link, '-o', join(real, 'copy'));
      expect(refused.status).toBe(1);
      expect(refused.stderr).toContain("can't be inside");
      expect(snapshot(real)).toEqual(before);
    });

    it('refuses an output that is the link itself', () => {
      const { real, link } = linked();
      const before = snapshot(real);
      expect(run('copy-jsx', real, '-o', link).status).toBe(1);
      expect(snapshot(real)).toEqual(before);
    });
  });

  it('exits 1 on a template that does not compile', () => {
    const { src, out } = folder({ 'ui/Hi.jsx': component.replace("h1 '{t(\"greeting\")}'", 'p {oops}') });
    const { status, stderr } = run('copy-jsx', src, '-o', out);
    expect(status).toBe(1);
    expect(stderr).toContain('Hi.jsx:3');
  });
});

describe('braceml migrate', () => {
  const git = (cwd: string, ...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8' });
  function project(files: Record<string, string>, commit = true): string {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-migrate-'));
    writeFileSync(join(dir, 'package.json'), '{ "devDependencies": { "svelte": "^5" } }\n');
    mkdirSync(join(dir, 'src'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, 'src', name), text);
    git(dir, 'init', '-q');
    if (commit) {
      git(dir, 'add', '-A');
      git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
    }
    return dir;
  }
  const good = '<script>\n  let name = "x";\n</script>\n\n<p class="a">Hello {name}</p>\n';

  it('converts a template in place, lists a file it cannot convert, and prints the setup', () => {
    const dir = project({ 'Good.svelte': good, 'Pre.svelte': '<pre>\n  keeps\n</pre>\n', 'Script.svelte': '<script>let a = 1</script>\n' });
    const { status, stdout } = run('migrate', dir);
    expect(status).toBe(0);
    expect(stdout).toContain('Converted 1 file.');
    expect(stdout).toContain('Pre.svelte:1: Text inside <pre>');
    expect(stdout).toContain("add braceml() to preprocess");
    expect(readFileSync(join(dir, 'src', 'Good.svelte'), 'utf8')).toContain('<template lang="braceml">\n  p class="a" \'Hello {name}\'\n</template>');
    expect(readFileSync(join(dir, 'src', 'Pre.svelte'), 'utf8')).toBe('<pre>\n  keeps\n</pre>\n');
  });

  it('says the line of a node that sits right against the one before it, which BraceML would put a space between (WP19)', () => {
    const dir = project({ 'A.svelte': '<p>x</p>\n\n{#if t}<span>a</span\n>{#if long}<b>b</b>{/if}{/if}\n' });
    const { stdout } = run('migrate', dir);
    expect(stdout).toContain('src/A.svelte:4: A text, element or block sits right against the one before it');
    expect(readFileSync(join(dir, 'src', 'A.svelte'), 'utf8')).toContain('<p>x</p>');
  });

  it('refuses a working tree with changes, and writes nothing with --dry-run', () => {
    const dir = project({ 'Good.svelte': good });
    writeFileSync(join(dir, 'src', 'Other.svelte'), '<p>new</p>\n');
    const refused = run('migrate', dir);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('uncommitted changes');
    const dry = run('migrate', dir, '--dry-run');
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain('Would convert 2 files.');
    expect(readFileSync(join(dir, 'src', 'Good.svelte'), 'utf8')).toBe(good);
  });

  it('prints a diff of each file with --dry-run', () => {
    const dir = project({ 'Good.svelte': good });
    const { stdout } = run('migrate', dir, '--dry-run');
    expect(stdout).toContain('--- a/src/Good.svelte\n+++ b/src/Good.svelte\n@@ -');
    expect(stdout).toContain('\n </script>\n \n-<p class="a">Hello {name}</p>\n+<template lang="braceml">\n+  p class="a" \'Hello {name}\'\n+</template>\n');
  });

  it('needs a Svelte project', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-migrate-'));
    const { status, stderr } = run('migrate', dir);
    expect(status).toBe(1);
    expect(stderr).toContain('No Svelte project');
  });
});

describe('the reasons migrate groups', () => {
  it('counts reasons that differ in a name or a position as one, most frequent first', () => {
    const left = [
      "Unknown element 'tag'. Text and expressions must be quoted, e.g. '{tag}'. (Custom elements need a hyphen.) (src\\b.html:3:5)",
      "Unknown element 'heatmap'. Text and expressions must be quoted. (a.html:1:2)",
      "An expression over several lines with a string or a comment is not supported",
      "An expression over several lines with a string or a comment is not supported (7:91)",
      "An expression over several lines with a string or a comment is not supported",
      "'@for' is not supported (1:1)",
    ].map((reason) => ({ file: 'f', reason }));
    expect(groupReasons(left)).toEqual([
      { count: 3, reason: 'An expression over several lines with a string or a comment is not supported' },
      { count: 2, reason: "Unknown element '\u2026'" },
      { count: 1, reason: "'\u2026' is not supported" },
    ]);
  });
});

describe('what braceml migrate says to do by hand', () => {
  function steps(devDependencies: Record<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-steps-'));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ devDependencies }));
    return setupSteps(dir).join('\n');
  }

  it('replaces svelte-check with braceml check, and adds the Prettier plugin when Prettier is used', () => {
    const text = steps({ svelte: '^5', 'svelte-check': '^4', prettier: '^3' });
    expect(text).toContain('replace svelte-check with braceml check');
    expect(text).toContain('@braceml/prettier-plugin');
  });

  it('says nothing about them in a project without svelte-check or Prettier', () => {
    const text = steps({ svelte: '^5' });
    expect(text).not.toContain('svelte-check');
    expect(text).not.toContain('prettier-plugin');
  });

  it('says to turn off the ESLint rules that read the template, when eslint-plugin-svelte is used', () => {
    expect(steps({ svelte: '^5', 'eslint-plugin-svelte': '^3' })).toContain('svelte/valid-compile');
    expect(steps({ svelte: '^5' })).not.toContain('valid-compile');
  });

  it('adds the Prettier plugin in every kind of project', () => {
    for (const framework of ['react', 'vue']) expect(steps({ [framework]: '*', prettier: '^3' })).toContain('@braceml/prettier-plugin');
  });
});

describe('braceml migrate in a Vue project', () => {
  it('converts .vue files, lists one it cannot convert, and prints the setup', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-migrate-'));
    writeFileSync(join(dir, 'package.json'), '{ "dependencies": { "vue": "^3.5" } }\n');
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'Good.vue'), '<script setup>\nconst name = "x";\n</script>\n\n<template>\n  <p v-if="name" class="a">Hello {{ name }}</p>\n</template>\n');
    writeFileSync(join(dir, 'src', 'Pre.vue'), '<template>\n  <pre>\n  keeps\n</pre>\n</template>\n');
    spawnSync('git', ['init', '-q'], { cwd: dir });
    spawnSync('git', ['add', '-A'], { cwd: dir });
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init'], { cwd: dir });
    const { status, stdout, stderr } = run('migrate', dir);
    expect(stderr).toBe('');
    expect(status).toBe(0);
    expect(stdout).toContain('Converted 1 file.');
    expect(stdout).toContain('Pre.vue:2: Text inside <pre>');
    expect(stdout).toContain("import { braceml } from '@braceml/vue/vite'");
    const code = readFileSync(join(dir, 'src', 'Good.vue'), 'utf8');
    expect(code).toContain('<template lang="braceml">');
    expect(code).toContain("if name {");
    expect(readFileSync(join(dir, 'src', 'Pre.vue'), 'utf8')).toContain('<template>\n  <pre>');
  });
});

describe('braceml migrate in an Angular project', () => {
  it('writes .component.braceml next to .component.html, and lists what it cannot convert', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-migrate-'));
    writeFileSync(join(dir, 'angular.json'), '{}\n');
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'a.component.html'), '@if (ok) {\n  <p class="a">Hello {{ name }}</p>\n}\n');
    writeFileSync(join(dir, 'src', 'b.component.html'), '<Foo />\n');
    writeFileSync(join(dir, 'src', 'done.component.html'), '<p>x</p>\n');
    writeFileSync(join(dir, 'src', 'done.component.braceml'), "p 'x'\n");
    writeFileSync(join(dir, 'src', 'plain.html'), '<p>x</p>\n');
    spawnSync('git', ['init', '-q'], { cwd: dir });
    spawnSync('git', ['add', '-A'], { cwd: dir });
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init'], { cwd: dir });
    const { status, stdout, stderr } = run('migrate', dir);
    expect(stderr).toBe('');
    expect(status).toBe(0);
    expect(stdout).toContain('Converted 1 file.');
    expect(stdout).toContain('b.component.html:1: The component');
    expect(stdout).toContain('braceml build src -t angular');
    expect(readFileSync(join(dir, 'src', 'a.component.braceml'), 'utf8')).toContain('if ok {');
    expect(readFileSync(join(dir, 'src', 'a.component.html'), 'utf8')).toContain('@if (ok)');
    expect(readFileSync(join(dir, 'src', 'done.component.braceml'), 'utf8')).toBe("p 'x'\n");
  });
});

describe('braceml migrate in a React project', () => {
  const git = (cwd: string, ...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8' });
  function project(files: Record<string, string>, dependencies = '"react": "^19"'): string {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-migrate-'));
    writeFileSync(join(dir, 'package.json'), `{ "dependencies": { ${dependencies} } }\n`);
    mkdirSync(join(dir, 'src'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, 'src', name), text);
    git(dir, 'init', '-q');
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
    return dir;
  }
  const app = [
    'export function App({ items, count }) {',
    '  return <ul className="list">{count && <li>{count}</li>}</ul>;',
    '}',
    'export const Loop = ({ items }) => <ul>{items.map((x) => { let y = x; return <li key={y}>{x}</li>; })}</ul>;',
    '',
  ].join('\n');

  it('converts .jsx and .tsx in place, names what it leaves, and prints the setup', () => {
    const dir = project({ 'App.tsx': app, 'App.test.tsx': 'export const t = <p>x</p>;\n', 'util.ts': 'export const a = 1;\n' }, '"react": "^19", "i18next": "^25"');
    const { status, stdout, stderr } = run('migrate', dir);
    expect(stderr).toBe('');
    expect(status).toBe(0);
    expect(stdout).toContain('Converted 1 file.');
    expect(stdout).toContain('src/App.tsx:4: A .map whose callback');
    expect(stdout).toContain('1 `&&` condition became `if`');
    expect(stdout).toContain("import { braceml } from '@braceml/react/vite'");
    expect(stdout).toContain('braceml check --unused');
    expect(stdout).toContain('braceml copy-jsx src');
    const code = readFileSync(join(dir, 'src', 'App.tsx'), 'utf8');
    expect(code).toContain("import { braceml } from '@braceml/react';");
    expect(code).toContain('ul class="list" {');
    // the callback with a `let` stays JSX, and the `<li>` in it is a template
    expect(code).toContain('items.map((x) => {');
    expect(code).not.toContain('<li key={y}>');
    expect(code).toContain('li key={y}');
    expect(stdout).toContain('1 piece of JSX inside trees that stay JSX became templates.');
    expect(readFileSync(join(dir, 'src', 'App.test.tsx'), 'utf8')).toBe('export const t = <p>x</p>;\n');
  });

  it('writes nothing with --dry-run, and refuses a working tree with changes', () => {
    const dir = project({ 'App.jsx': app });
    const dry = run('migrate', dir, '--dry-run');
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain('Would convert 1 file.');
    expect(dry.stdout).not.toContain('copy-jsx');
    expect(readFileSync(join(dir, 'src', 'App.jsx'), 'utf8')).toBe(app);
    writeFileSync(join(dir, 'src', 'new.js'), '');
    const refused = run('migrate', dir);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('uncommitted changes');
  });

  it('lists a file that does not parse, and goes on', () => {
    const dir = project({ 'Bad.jsx': 'export const = <p>;\n', 'Good.jsx': 'export const G = () => <p>x</p>;\n' });
    const { status, stdout } = run('migrate', dir);
    expect(status).toBe(0);
    expect(stdout).toContain('Converted 1 file.');
    expect(stdout).toContain('src/Bad.jsx: ');
  });
});

describe("braceml fmt follows the project's Prettier configuration", () => {
  function project(config: object | null): string {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-fmt-'));
    mkdirSync(join(dir, 'node_modules'));
    symlinkSync(join(root, 'node_modules/prettier'), join(dir, 'node_modules/prettier'), 'junction');
    if (config) writeFileSync(join(dir, '.prettierrc'), JSON.stringify(config));
    return dir;
  }
  const text = (indent: string) => `.a {\n${indent}p 'x'\n}\n`;

  it('indents with tabs when useTabs is set', () => {
    const file = join(project({ useTabs: true }), 'a.braceml');
    writeFileSync(file, text('\t'));
    expect(run('fmt', file, '--check').status).toBe(0);
    writeFileSync(file, text('  '));
    expect(run('fmt', file).status).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe(text('\t'));
  });

  it('indents with tabWidth spaces', () => {
    const file = join(project({ tabWidth: 4 }), 'a.braceml');
    writeFileSync(file, text('    '));
    expect(run('fmt', file, '--check').status).toBe(0);
  });

  it('keeps two spaces without a configuration, or without Prettier', () => {
    const file = join(project(null), 'a.braceml');
    writeFileSync(file, text('  '));
    expect(run('fmt', file, '--check').status).toBe(0);
    const bare = join(mkdtempSync(join(tmpdir(), 'braceml-fmt-')), 'a.braceml');
    writeFileSync(bare, text('  '));
    expect(run('fmt', bare, '--check').status).toBe(0);
  });
});

describe('braceml fmt --sort-classes', () => {
  it("sorts with the project's Tailwind plugin", () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-sort-'));
    mkdirSync(join(dir, 'node_modules'));
    // the project's copy is a link to the one the Prettier plugin is tested with
    symlinkSync(join(root, 'packages/prettier-plugin/node_modules/prettier-plugin-tailwindcss'), join(dir, 'node_modules/prettier-plugin-tailwindcss'), 'junction');
    const file = join(dir, 'a.braceml');
    writeFileSync(file, ".p-4.flex class='underline mt-2' 'x'\n");
    expect(run('fmt', file).status).toBe(0);
    expect(readFileSync(file, 'utf8')).toContain('.p-4.flex');
    const { status, stderr } = run('fmt', file, '--sort-classes');
    expect(stderr).toBe('');
    expect(status).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe(".flex.p-4 class='mt-2 underline' 'x'\n");
    expect(run('fmt', file, '--sort-classes', '--check').status).toBe(0);
  }, 30_000);

  it('creates the sorter once for files that share a project', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-sort-'));
    const plugin = join(dir, 'node_modules', 'prettier-plugin-tailwindcss');
    mkdirSync(plugin, { recursive: true });
    const log = join(dir, 'created.log');
    writeFileSync(join(plugin, 'package.json'), JSON.stringify({ name: 'prettier-plugin-tailwindcss', version: '0.7.0', exports: { './sorter': './sorter.mjs' } }));
    writeFileSync(
      join(plugin, 'sorter.mjs'),
      `import { appendFileSync } from 'node:fs';\nexport async function createSorter() {\n  appendFileSync(${JSON.stringify(log)}, 'x');\n  return { sortClassAttributes: (lists) => lists };\n}\n`,
    );
    const files = ['a', 'b', 'c'].map((name) => join(dir, `${name}.braceml`));
    for (const file of files) writeFileSync(file, '.p-4.flex\n');
    expect(run('fmt', ...files, '--sort-classes').status).toBe(0);
    expect(readFileSync(log, 'utf8')).toBe('x');
  });

  it('says what to install', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-sort-'));
    const file = join(dir, 'a.braceml');
    writeFileSync(file, '.p-4.flex\n');
    const without = run('fmt', file, '--sort-classes');
    expect(without.status).toBe(1);
    expect(without.stderr).toContain('prettier-plugin-tailwindcss');
  });
});

describe('braceml flags', () => {
  it('prints one line and exits 2 on an unknown flag or a flag with a wrong value', () => {
    for (const args of [['--bogus'], ['fmt', 'a.braceml', '--check=x']]) {
      const { status, stderr } = run(...args);
      expect(status).toBe(2);
      expect(stderr.trim().split('\n')).toHaveLength(1);
      expect(stderr).not.toContain('node:internal');
    }
    expect(run('--bogus').stderr).toContain("Unknown option '--bogus'");
  });

  it('rejects a flag that belongs to another command', () => {
    const cases: [string[], string][] = [
      [['migrate', '--watch'], "'--watch' doesn't work with 'braceml migrate'"],
      [['build', 'src', '--dry-run'], "'--dry-run' doesn't work with 'braceml build'"],
      [['fmt', 'a.braceml', '--port', '1'], "'--port' doesn't work with 'braceml fmt'"],
      [['classes', '--sort-classes'], "'--sort-classes' doesn't work with 'braceml classes'"],
      [['a.braceml', '--unused'], "'--unused' doesn't work with 'braceml <file>'"],
    ];
    for (const [args, message] of cases) {
      const { status, stderr } = run(...args);
      expect(status).toBe(2);
      expect(stderr.trim()).toBe(message + '.');
    }
  });

  it('prints one line when a directory is missing or is a file', () => {
    for (const command of ['check', 'migrate', 'classes', 'copy-jsx']) {
      const missing = run(command, 'nope-dir');
      expect(missing.status).toBe(1);
      expect(missing.stderr.trim()).toBe("Can't read 'nope-dir': directory not found.");
    }
    for (const command of ['classes', 'copy-jsx', 'build']) {
      const file = run(command, 'package.json', ...(command === 'build' ? ['-t', 'angular'] : []));
      expect(file.status).toBe(1);
      expect(file.stderr.trim()).toBe("Can't read 'package.json': not a directory.");
    }
  });

  it('prints one line when copy-jsx cannot write its folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-copy-'));
    writeFileSync(join(dir, 'a.js'), 'x');
    const other = mkdtempSync(join(tmpdir(), 'braceml-copy-'));
    writeFileSync(join(other, 'file'), 'x');
    const blocked = run('copy-jsx', dir, '-o', join(other, 'file', 'sub'));
    expect(blocked.status).toBe(1);
    expect(blocked.stderr.trim().split('\n')).toHaveLength(1);
  });
});

describe('unifiedDiff', () => {
  it('splits distant changes into hunks with counts and context', () => {
    const before = Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n');
    const after = before.replace('l2\n', 'two\n').replace('l17\n', 'x\ny\n');
    expect(unifiedDiff(before, after, 'f.txt')).toBe(
      ['--- a/f.txt', '+++ b/f.txt', '@@ -1,6 +1,6 @@', ' l0', ' l1', '-l2', '+two', ' l3', ' l4', ' l5', '@@ -15,6 +15,7 @@', ' l14', ' l15', ' l16', '-l17', '+x', '+y', ' l18', ' l19'].join('\n'),
    );
  });
});

describe('braceml lint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-lint-cmd-'));
  const put = (name: string, text: string) => {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), text);
    return join(dir, name);
  };
  const lint = (args: string[], input?: string) =>
    spawnSync(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', 'lint', ...args], {
      cwd: root,
      encoding: 'utf8',
      input,
      env: { ...process.env, NODE_PATH: '' },
    });
  const slash = (path: string) => path.replaceAll('\\', '/');
  const clean = put('clean.braceml', "p 'Hello'\n");
  const warns = put('warn.braceml', 'div {\n  p Hello world\n}\n');
  const fails = put('fail.braceml', "div {\n  p 'a'\n");

  it('prints [] for a clean file and exits 0', () => {
    const { status, stdout } = lint([clean, '--json']);
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual([]);
  });

  it('prints a warning as JSON, exits 0, and 1 with --fail-on-warnings', () => {
    const { status, stdout, stderr } = lint([warns, '--json']);
    expect(status).toBe(0);
    expect(stderr).toBe('');
    const [d] = JSON.parse(stdout);
    expect(Object.keys(d)).toEqual(['file', 'line', 'column', 'endLine', 'endColumn', 'severity', 'message']);
    expect(d).toMatchObject({ file: slash(warns), line: 2, column: 5, endLine: 2, severity: 'warning' });
    expect(d.message).toContain('Text must be quoted');
    expect(lint([warns, '--json', '--fail-on-warnings']).status).toBe(1);
  });

  it('prints an error as JSON and exits 1', () => {
    const { status, stdout } = lint([fails, '--json']);
    expect(status).toBe(1);
    const found = JSON.parse(stdout);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]).toMatchObject({ file: slash(fails), severity: 'error' });
  });

  it('reads the template of a .svelte file, with positions in the file', () => {
    const path = put('a.svelte', "<script>let x = 1;</script>\n\n<template lang=\"braceml\">\n  p Hello world\n</template>\n");
    const [d] = JSON.parse(lint([path, '--json']).stdout);
    expect(d).toMatchObject({ file: slash(path), line: 4, column: 5, severity: 'warning' });
  });

  it('reads stdin with -, as svelte unless -t says otherwise', () => {
    const { status, stdout } = lint(['-', '--json'], 'p Hello world\n');
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toMatchObject([{ file: '<stdin>', line: 1, column: 3, severity: 'warning' }]);
    expect(JSON.parse(lint(['-', '-t', 'angular', '--json'], "p '{a | date}'\n").stdout)).toEqual([]);
    expect(JSON.parse(lint(['-', '-t', 'svelte', '--json'], "p '{a | date}'\n").stdout)).toHaveLength(1);
  });

  it('walks a folder, skipping node_modules and dot directories', () => {
    put('walk/node_modules/x.braceml', "p 'a'\ndiv {\n");
    put('walk/.hidden/x.braceml', "p 'a'\ndiv {\n");
    put('walk/ok/x.braceml', "p 'a'\n");
    const { status, stdout } = lint([join(dir, 'walk'), '--json']);
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual([]);
  });

  it('prints file:line:col and a code frame without --json, and exits 1 on an error', () => {
    const { status, stdout, stderr } = lint([fails]);
    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain(slash(fails));
  });

  it('exits 1 with --fail-on-warnings for a warning, 0 without', () => {
    const path = put('w2.braceml', 'p Hello world\n');
    expect(lint([path]).status).toBe(0);
    expect(lint([path, '--fail-on-warnings']).status).toBe(1);
  });

  it('reports a template block that is never closed', () => {
    const path = put('u.vue', '<template lang="braceml">\n  p {x}\n');
    const { status, stdout } = lint([path, '--json']);
    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toMatchObject([{ severity: 'error', line: 1, column: 1, message: 'The <template lang="braceml"> block is never closed' }]);
  });

  it('accepts a view that starts with @props for -t html', () => {
    const path = put('view.braceml', '@props title\nh1 "{title}"\n');
    expect(lint([path, '-t', 'html']).status).toBe(0);
  });

  it('names a file under the current folder relative to it, with /', () => {
    const { stdout } = lint([join(root, 'docs', 'images', 'example.braceml'), '--json', '-t', 'angular']);
    for (const d of JSON.parse(stdout)) expect(d.file).toBe('docs/images/example.braceml');
  });

  it('exits 2 for a wrong use', () => {
    expect(lint([clean, '-t', 'nope']).status).toBe(2);
    expect(run('fmt', '--json', clean).status).toBe(2);
    expect(lint([join(dir, 'missing.braceml')]).status).toBe(2);
  });

  it('compiles stdin with -', () => {
    const { status, stdout } = spawnSync(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', '-', '-t', 'svelte'], {
      cwd: root,
      encoding: 'utf8',
      input: "p 'Hi'\n",
      env: { ...process.env, NODE_PATH: '' },
    });
    expect(status).toBe(0);
    expect(stdout).toBe('<p>Hi</p>\n');
  });
});

describe('errors of the file system are one line (audit 12-20 WP18)', () => {
  const temp = () => mkdtempSync(join(tmpdir(), 'braceml-wp18-'));

  const oneLine = (r: ReturnType<typeof run>) => {
    expect(r.status).toBe(1);
    expect(r.stderr.trim().split('\n')).toHaveLength(1);
    expect(r.stderr).not.toMatch(/\n\s+at /);
  };

  it('copy-jsx into a path that is a file is one line and exit 1', () => {
    const dir = temp();
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'out'), 'x');
    oneLine(run('copy-jsx', join(dir, 'src'), '-o', join(dir, 'out')));
  });

  it('preview --write-data on a folder is one line and exit 1', () => {
    const dir = temp();
    oneLine(run('preview', dir, '--write-data'));
  });
});

describe('braceml build --watch (audit 12-20 WP18)', () => {
  const watching = async (dir: string, body: (out: () => string) => Promise<void>) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', 'build', dir, '-t', 'angular', '--watch'], { cwd: root, env: { ...process.env, NODE_PATH: '' } });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (out += chunk));
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try {
      for (let i = 0; i < 200 && !out.includes('Watching'); i++) await sleep(50);
      await body(() => out);
    } finally {
      child.kill();
    }
  };
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 100));
  };

  it('does not build a template in a dot folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-watch-'));
    mkdirSync(join(dir, '.cache'));
    writeFileSync(join(dir, 'a.component.braceml'), "p 'a'\n");
    writeFileSync(join(dir, '.cache', 'b.component.braceml'), "p 'b'\n");
    await watching(dir, async () => {
      writeFileSync(join(dir, '.cache', 'b.component.braceml'), "p 'b2'\n");
      writeFileSync(join(dir, 'a.component.braceml'), "p 'a2'\n");
      await until(() => readFileSync(join(dir, 'a.component.html'), 'utf8').includes('a2'));
      await new Promise((r) => setTimeout(r, 400));
      expect(existsSync(join(dir, '.cache', 'b.component.html'))).toBe(false);
    });
  }, 30_000);

  it('reads the selector of a component added while watching', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-watch-'));
    writeFileSync(join(dir, 'a.component.braceml'), "p 'a'\n");
    await watching(dir, async (out) => {
      // the template first: it fails, and builds once the component that declares its tag is there
      writeFileSync(join(dir, 'late.component.braceml'), "collapsible 'x'\n");
      await until(() => out().includes('Unknown element'));
      writeFileSync(join(dir, 'collapsible.component.ts'), "@Component({ selector: 'collapsible', template: '' })\nexport class C {}\n");
      await until(() => existsSync(join(dir, 'late.component.html')));
      expect(readFileSync(join(dir, 'late.component.html'), 'utf8')).toContain('<collapsible>x</collapsible>');
      // the component first
      writeFileSync(join(dir, 'other.component.ts'), "@Component({ selector: 'tabs', template: '' })\nexport class T {}\n");
      await new Promise((r) => setTimeout(r, 400));
      writeFileSync(join(dir, 'b.component.braceml'), "tabs 'y'\n");
      await until(() => existsSync(join(dir, 'b.component.html')));
      expect(readFileSync(join(dir, 'b.component.html'), 'utf8')).toContain('<tabs>y</tabs>');
    });
  }, 40_000);
});
