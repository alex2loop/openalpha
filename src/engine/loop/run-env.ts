import type { RunEnv, RunInput, RunOptions } from '@/engine/types/run'

export function optionalEnvFields(
  options: RunOptions
): Pick<
  RunEnv,
  | 'outputContract'
  | 'answerVisibility'
  | 'reasoningVisibility'
  | 'researchInteraction'
  | 'instructions'
  | 'routingKey'
  | 'title'
  | 'subject'
  | 'isPromptGenerated'
> {
  return {
    ...(options.outputContract === undefined ? {} : { outputContract: options.outputContract }),
    ...(options.answerVisibility === undefined
      ? {}
      : { answerVisibility: options.answerVisibility }),
    ...(options.reasoningVisibility === undefined
      ? {}
      : { reasoningVisibility: options.reasoningVisibility }),
    ...(options.researchInteraction === undefined
      ? {}
      : { researchInteraction: options.researchInteraction }),
    ...(options.instructions === undefined ? {} : { instructions: options.instructions }),
    ...(options.routingKey === undefined ? {} : { routingKey: options.routingKey }),
    ...(options.title === undefined ? {} : { title: options.title }),
    ...(options.subject === undefined ? {} : { subject: options.subject }),
    ...(options.isPromptGenerated === undefined ? {} : { isPromptGenerated: true }),
  }
}

// A command's hand-off is the command's text and a workflow step's is the workflow's, so only what
// the operator typed into it (nothing, for a step) can vouch for a URL.
export function generatedPromptOf(
  input: RunInput,
  options: RunOptions
): Pick<RunEnv, 'generatedPrompt'> {
  if (input.typedMessage === undefined && options.isPromptUntyped === undefined) {
    return {}
  }

  return { generatedPrompt: { text: input.userMessage, typedText: input.typedMessage ?? '' } }
}
