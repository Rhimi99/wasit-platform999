import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The CI gate is configuration, so it is checked like code: the branch filters,
 * the permissions it grants, and the concurrency key it derives for each event.
 *
 * The concurrency check is a small evaluator over the workflow's `${{ }}`
 * expression rather than a string assertion, because the defect this guards
 * against is behavioural: two events on the same commit must land in two
 * groups. A text match on `github.event_name` would pass for an expression that
 * still let a push cancel a pull request.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKFLOW = resolve(HERE, '../../../.github/workflows/ci.yml');
const source = readFileSync(WORKFLOW, 'utf8');

const CONCURRENCY_GROUP = source.match(/^\s*group:\s*(ci-.*)$/m)?.[1]?.trim() ?? '';

interface Trigger {
  branches: string[];
  paths: string[];
  dispatch: boolean;
}

/** Reads one `on.<event>` block: its branch list, path list and presence. */
function trigger(event: string): Trigger {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => line.trim() === `${event}:`);
  if (start === -1) return { branches: [], paths: [], dispatch: false };

  const body: string[] = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (line.trim() === '' || /^\s*#/.test(line)) continue;
    if (!/^\s{4,}/.test(line)) break;
    body.push(line);
  }

  const list = (key: string): string[] => {
    const joined = body.join('\n');
    const inline = joined.match(new RegExp(`${key}:\\s*\\[([^\\]]*)\\]`));
    if (inline?.[1] !== undefined) {
      return inline[1]
        .split(',')
        .map((value) => value.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    }
    const block = joined.match(new RegExp(`${key}:\\s*\\n((?:\\s*-\\s*.*\\n?)+)`));
    return (block?.[1] ?? '')
      .split('\n')
      .map((line) => line.replace(/^\s*-\s*/, '').trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
  };

  return { branches: list('branches'), paths: list('paths'), dispatch: true };
}

interface EventContext {
  name: string;
  ref: string;
  sha: string;
  pullRequestHeadSha?: string;
}

/** Evaluates the `a || b` fallbacks GitHub allows inside `${{ }}`. */
function evaluate(expression: string, context: Record<string, string | undefined>): string {
  return expression.replace(/\$\{\{([^}]*)\}\}/g, (_match, body: string) => {
    const values = body.split('||').map((part) => context[part.trim()] ?? '');
    return values.find((value) => value !== '') ?? '';
  });
}

function groupFor(expression: string, event: EventContext): string {
  return evaluate(expression, {
    'github.event_name': event.name,
    'github.ref': event.ref,
    'github.sha': event.sha,
    'github.event.pull_request.head.sha': event.pullRequestHeadSha,
  });
}

const PUSH = (ref: string, sha: string): EventContext => ({ name: 'push', ref, sha });
const PR = (number: number, sha: string): EventContext => ({
  name: 'pull_request',
  ref: `refs/pull/${number}/merge`,
  sha,
  pullRequestHeadSha: sha,
});
const DISPATCH = (ref: string, sha: string): EventContext => ({
  name: 'workflow_dispatch',
  ref,
  sha,
});

describe('CI branch filters', () => {
  it('runs on the integration branches and on feat/** and fix/**', () => {
    for (const event of ['push', 'pull_request']) {
      const { branches } = trigger(event);
      expect(branches, event).toEqual(
        expect.arrayContaining(['main', 'master', 'develop', 'feat/**', 'fix/**']),
      );
    }
  });

  it('does not widen the gate to every branch or to path filters', () => {
    for (const event of ['push', 'pull_request']) {
      const { branches, paths } = trigger(event);
      // A bare `**` or `*` would run the full gate on every branch in the repo,
      // including throwaway ones, which is exactly what the filters avoid.
      expect(branches, event).not.toContain('**');
      expect(branches, event).not.toContain('*');
      // No path filter: a change to any file — including these workflow files —
      // must run the gate. Adding `paths:` would silently skip checks.
      expect(paths, event).toEqual([]);
    }
  });

  it('keeps a manual trigger that needs no filters', () => {
    const { branches, paths } = trigger('workflow_dispatch');
    expect(branches).toEqual([]);
    expect(paths).toEqual([]);
    expect(source).toMatch(/^\s*workflow_dispatch:/m);
  });

  it('grants read-only permissions', () => {
    const permissions = source.match(/^permissions:\n((?:[ \t]+[^\n]*\n)+)/m)?.[1] ?? '';
    const entries = permissions
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    expect(entries).toEqual(['contents: read']);
    expect(source).not.toMatch(/^\s*(actions|checks|pull-requests|contents):\s*write/m);
  });
});

describe('CI concurrency key', () => {
  it('is built from the event name and the ref', () => {
    expect(CONCURRENCY_GROUP).not.toBe('');
    expect(CONCURRENCY_GROUP).toContain('github.event_name');
    expect(CONCURRENCY_GROUP).toContain('github.ref');
  });

  it('never puts a push and a pull request for the same commit in one group', () => {
    const sha = 'a1b2c3d';
    const push = groupFor(CONCURRENCY_GROUP, PUSH('refs/heads/fix/wcdc-08', sha));
    const pull = groupFor(CONCURRENCY_GROUP, PR(14, sha));

    expect(push).not.toBe(pull);
    expect(groupFor(CONCURRENCY_GROUP, PUSH('refs/heads/master', sha))).not.toBe(pull);
    expect(groupFor(CONCURRENCY_GROUP, PUSH('refs/heads/feat/x', sha))).not.toBe(pull);
  });

  it('keeps supersede semantics inside one event scope', () => {
    const ref = 'refs/heads/fix/wcdc-08';
    // A newer push to the same branch replaces the older run of that branch.
    expect(groupFor(CONCURRENCY_GROUP, PUSH(ref, 'old'))).toBe(
      groupFor(CONCURRENCY_GROUP, PUSH(ref, 'new')),
    );
    // A new commit on the same PR replaces that PR's previous run.
    expect(groupFor(CONCURRENCY_GROUP, PR(14, 'old'))).toBe(
      groupFor(CONCURRENCY_GROUP, PR(14, 'new')),
    );
  });

  it('keeps separate branches and separate pull requests independent', () => {
    expect(groupFor(CONCURRENCY_GROUP, PUSH('refs/heads/fix/a', 's'))).not.toBe(
      groupFor(CONCURRENCY_GROUP, PUSH('refs/heads/fix/b', 's')),
    );
    expect(groupFor(CONCURRENCY_GROUP, PR(14, 's'))).not.toBe(
      groupFor(CONCURRENCY_GROUP, PR(15, 's')),
    );
  });

  it('does not let a manual run collide with the automatic ones', () => {
    const ref = 'refs/heads/fix/wcdc-08';
    const manual = groupFor(CONCURRENCY_GROUP, DISPATCH(ref, 's'));

    expect(manual).not.toBe(groupFor(CONCURRENCY_GROUP, PUSH(ref, 's')));
    expect(manual).not.toBe(groupFor(CONCURRENCY_GROUP, PR(14, 's')));
  });

  it('detects the defect the previous key had', () => {
    // Negative control: the commit-only key put both events in one group, which
    // is why the push run at 7d52203 was cancelled by the pull_request run.
    const previous = 'ci-${{ github.event.pull_request.head.sha || github.sha }}';
    const sha = 'a1b2c3d';

    expect(groupFor(previous, PUSH('refs/heads/fix/x', sha))).toBe(groupFor(previous, PR(14, sha)));
  });
});
