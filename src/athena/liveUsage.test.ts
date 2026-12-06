import { describe, expect, test } from 'vitest';
import { addUsage, emptyUsage } from './liveUsage';

describe('Live usage', () => {
  test('adds each message by modality', () => {
    const u = emptyUsage();
    addUsage(u, {
      promptTokenCount: 11500, promptTokensDetails: [{ modality: 'TEXT', tokenCount: 11000 }, { modality: 'AUDIO', tokenCount: 500 }],
      responseTokenCount: 300, responseTokensDetails: [{ modality: 'AUDIO', tokenCount: 300 }],
      toolUsePromptTokenCount: 40, thoughtsTokenCount: 10,
    });
    addUsage(u, { promptTokenCount: 12000, promptTokensDetails: [{ modality: 'TEXT', tokenCount: 11200 }, { modality: 'AUDIO', tokenCount: 800 }] });
    expect(u).toMatchObject({ promptText: 22200, promptAudio: 1300, responseAudio: 300, toolUse: 40, thoughts: 10, messages: 2 });
  });

  test('totals without a breakdown still count, junk does not', () => {
    const u = emptyUsage();
    addUsage(u, { promptTokenCount: 900, responseTokenCount: 20 });
    addUsage(u, null);
    addUsage(u, { promptTokenCount: -3, responseTokenCount: 'x' });
    expect(u).toMatchObject({ promptOther: 900, responseText: 20, messages: 2 });
  });
});
