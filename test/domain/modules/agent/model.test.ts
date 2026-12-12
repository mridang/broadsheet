import { describe, expect, it } from '@jest/globals';

import { ASSISTANT_MODEL as ORIGINAL_ASSISTANT_MODEL } from '@/domain/modules/inference';
import { ASSISTANT_MODEL } from '@/domain/modules/agent/model';

describe('ASSISTANT_MODEL', () => {
  it('is the same model id the inference module owns', () => {
    expect(ASSISTANT_MODEL).toBe(ORIGINAL_ASSISTANT_MODEL);
  });
});
