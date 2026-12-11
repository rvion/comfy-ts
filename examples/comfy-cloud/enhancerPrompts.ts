// the system prompts and turns of the zoo's prompt enhancers, verbatim from the official templates,
// kept as data in enhancerPrompts.json; plain .ts (not .cflow): no driver lists it as a workflow
import prompts from './enhancerPrompts.json' with { type: 'json' }

// fibo2-i2i: the system prompt of the edit enhancer (image_fibo2_edit_dev_pe and _turbo_pe)
export const FIBO2_EDIT_SYSTEM: string = prompts.FIBO2_EDIT_SYSTEM

// fibo2-i2i: the dev template's negative, a JSON caption of what to avoid (the turbo template keeps it empty)
export const FIBO2_EDIT_NEGATIVE: string = prompts.FIBO2_EDIT_NEGATIVE

// ming-t2i: the system prompt of the design enhancer (image_ming_image_01_design_t2i)
export const MING_T2I_SYSTEM: string = prompts.MING_T2I_SYSTEM

// minimax-h3-image: the system prompt of both enhancers, the shape of the answer
export const MINIMAX_H3_IMAGE_ANSWER_RULE: string = prompts.MINIMAX_H3_IMAGE_ANSWER_RULE

// minimax-h3-image-t2i: the enhancer turn, `{input text}` replaced by the prompt (image_minimax_h3_image_t2i)
export const MINIMAX_H3_IMAGE_T2I_TURN: string = prompts.MINIMAX_H3_IMAGE_T2I_TURN

// minimax-h3-image-i2i: the enhancer turn, `{input text}` replaced by the instruction (image_minimax_h3_image_edit)
export const MINIMAX_H3_IMAGE_EDIT_TURN: string = prompts.MINIMAX_H3_IMAGE_EDIT_TURN

// moss-t2i: the system prompt of the enhancer (image_moss_image_t2i)
export const MOSS_T2I_SYSTEM: string = prompts.MOSS_T2I_SYSTEM
