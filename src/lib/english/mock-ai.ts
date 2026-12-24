/** Local end-to-end runs only (ENGLISH_MOCK_AI=1 outside production). These are not real marks. */
export const mockAi = {
  async run(model: string, input: Record<string, unknown>): Promise<unknown> {
    if (model.includes("whisper")) {
      return { text: "[mock transcript] I think it is a good idea because, um, people has more time to relax with their family and friends at the weekend.", segments: [{ start: 0, end: 8, avg_logprob: -0.25 }] };
    }
    const speaking = String(input.instructions).includes("Parts 2 and 3");
    const c = "[mock comment] Sample feedback used for local testing.";
    const base = { strengths: ["[mock] Clear ideas."], improvements: ["[mock] Use more complex sentences."], corrections: [{ original: speaking ? "people has more time" : "not in the answer", better: "people have more time", why: "“People” is plural." }] };
    const body = speaking
      ? { relevance: 4, grammar: 3, vocabulary: 4, coherence: 4, comments: { relevance: c, grammar: c, vocabulary: c, coherence: c }, ...base }
      : { response: 4, grammar: 3, vocabulary: 4, comments: { response: c, grammar: c, vocabulary: c }, ...base };
    return { output: [{ type: "reasoning", content: [] }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(body) }] }] };
  },
};
