/** a node of the graph is not installed on the host it runs on: ComfyUI would reject the prompt whole */
export class ComfyMissingNodesError extends Error {
   /** name, not instanceof: the cli bundle and dist/index.js each define this class */
   override readonly name = 'ComfyMissingNodesError'
   constructor(
      public hostId: string,
      /** each missing node as the workflow names it: its builder key or its class_type */
      public nodes: string[],
      /** the host's address, for the gen command the message prints */
      hostUrl: string,
   ) {
      super(
         `🔴 host '${hostId}' has no node ${nodes.map((n) => `"${n}"`).join(', ')}. Install the custom node pack(s) on that host, ` +
            `restart ComfyUI, then run \`comfy-ts gen --id ${hostId} --host ${hostUrl}\` again so the types follow. Nothing was sent.`,
      )
   }
}
