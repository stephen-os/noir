/**
 * One line of a Claude Code transcript or stream-json output. Claude Code's
 * format is open-ended, so only the fields the renderer relies on are typed.
 */
export interface ClaudeStreamMessage {
  type: "system" | "assistant" | "user" | "result";
  subtype?: string;
  message?: {
    content?: any[];
    usage?: {
      input_tokens: number;
      output_tokens: number;
    };
  };
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
  [key: string]: any;
}

/** A `tool_use` block from an assistant message. */
export interface ToolUse {
  id?: string;
  name?: string;
  input?: any;
}

/** A `tool_result` block from a user message: what a tool call returned. */
export interface ToolResultBlock {
  tool_use_id?: string;
  is_error?: boolean;
  content?: unknown;
}
