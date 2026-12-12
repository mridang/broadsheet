/**
 * @packageDocumentation
 *
 * Stand-ins for what a workflow is built from, for tests of one workflow at a
 * time. A stand-in is a plain object with the members the workflow calls and
 * nothing else; a test builds only what its workflow reads. The step runner
 * records each step by name, as the Workflows runtime does, and runs its
 * callback once, so the order and names of the steps can be checked.
 */

import type { WorkflowStep } from 'cloudflare:workers';

/**
 * Hand a plain object over as the service type a workflow is built from. The
 * object implements only the members the workflow under test calls.
 *
 * @param members - the members the workflow calls
 * @returns the same object, typed as the service
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the object implements only the members the workflow calls, not the whole service
export const standIn = <Type>(members: unknown): Type => members as Type;

/**
 * A step runner that appends `step:<name>` to `calls` for each step and runs
 * the callback it is given, returning what the callback returned.
 *
 * @param calls - where the step names are recorded
 * @returns a step runner
 */
export function stepRunner(calls: string[]): WorkflowStep {
  return standIn<WorkflowStep>({
    do: async <Result>(name: string, ...rest: unknown[]): Promise<Result> => {
      calls.push(`step:${name}`);
      const callback = rest.at(-1);
      if (typeof callback !== 'function') {
        throw new TypeError('a step needs its callback');
      }
      return standIn<() => Promise<Result>>(callback)();
    },
  });
}
